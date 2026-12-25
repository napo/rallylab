//! Spike: VballNetGridV3 ball detection through ONNX Runtime (`ort`).
//! Usage: ball-grid VIDEO MODEL.onnx START_SECONDS END_SECONDS OUTPUT.json
//! The model is external (not bundled); its SHA-256 is recorded, not trusted.

use anyhow::{bail, Context, Result};
use ort::session::{builder::GraphOptimizationLevel, Session};
use ort::value::Tensor;
use rallylab_engine::ball_grid::{bridge_segments, decode_output, NetLine, filter_trajectory, BallPoint, FilterParams, HEIGHT, SEQ, WIDTH};
use sha2::{Digest, Sha256};
use std::io::Read;
use std::process::{Command, Stdio};
use std::time::Instant;

fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.len() != 5 {
        bail!("Usage: ball-grid VIDEO MODEL.onnx START_SECONDS END_SECONDS OUTPUT.json");
    }
    let (video, model) = (&args[0], &args[1]);
    let start: f64 = args[2].parse()?;
    let end: f64 = args[3].parse()?;
    if start < 0.0 || end <= start || end - start > 300.0 {
        bail!("Select a clip of 0-300 seconds with valid start/end");
    }
    let fps = 30.0f64;
    rallylab_engine::ort_models::init_runtime_from_env()?;
    let model_bytes = std::fs::read(model).context("Cannot read model")?;
    let model_sha256 = format!("{:x}", Sha256::digest(&model_bytes));
    let mut session = Session::builder()?
        .with_optimization_level(GraphOptimizationLevel::Level3)?
        .with_intra_threads(2)?
        .commit_from_file(model)?;

    let mut child = Command::new("ffmpeg")
        .args(["-nostdin", "-v", "error", "-noautorotate", "-ss", &start.to_string(), "-i"])
        .arg(video)
        .args([
            "-t", &(end - start).to_string(), "-map", "0:v:0", "-an", "-sn",
            "-vf", &format!("fps={fps},scale={WIDTH}:{HEIGHT},format=gray"),
            "-f", "rawvideo", "pipe:1",
        ])
        .stdout(Stdio::piped())
        .spawn()
        .context("Install ffmpeg and add it to PATH")?;
    let mut stdout = child.stdout.take().context("No decoder output")?;
    let frame_bytes = WIDTH * HEIGHT;
    let mut frames: Vec<Vec<u8>> = Vec::new();
    loop {
        let mut buf = vec![0u8; frame_bytes];
        let mut count = 0;
        while count < frame_bytes {
            let n = stdout.read(&mut buf[count..])?;
            if n == 0 { break; }
            count += n;
        }
        if count == 0 { break; }
        if count != frame_bytes { bail!("Decoder returned a truncated frame"); }
        frames.push(buf);
    }
    if !child.wait()?.success() { bail!("ffmpeg decoding failed"); }
    if frames.is_empty() { bail!("No frames decoded"); }

    let t0 = Instant::now();
    let mut detections = Vec::new();
    let mut done = 0usize;
    while done < frames.len() {
        let new = SEQ.min(frames.len() - done);
        let block_start = (done + new).saturating_sub(SEQ);
        let mut input = Vec::with_capacity(SEQ * frame_bytes);
        for i in 0..SEQ {
            let idx = (block_start + i).min(frames.len() - 1);
            input.extend(frames[idx].iter().map(|v| *v as f32 / 255.0));
        }
        let tensor = Tensor::from_array(([1usize, SEQ, HEIGHT, WIDTH], input))?;
        let outputs = session.run(ort::inputs![tensor])?;
        let (_, data) = outputs[0].try_extract_tensor::<f32>()?;
        let points = decode_output(data).context("Unexpected GridV3 output shape")?;
        for p in &points[SEQ - new..] {
            detections.push(serde_json::json!({
                "t": start + detections.len() as f64 / fps,
                "x": p.x, "y": p.y, "score": p.score,
            }));
        }
        done += new;
    }
    let inference_seconds = t0.elapsed().as_secs_f64();
    let raw_points: Vec<BallPoint> = detections.iter().map(|d| BallPoint {
        x: d["x"].as_f64().unwrap_or(0.0) as f32,
        y: d["y"].as_f64().unwrap_or(0.0) as f32,
        score: d["score"].as_f64().unwrap_or(0.0) as f32,
    }).collect();
    let mut filtered = filter_trajectory(&raw_points, fps, FilterParams::default());
    let net = std::env::var("BALL_NET").ok().and_then(|v| {
        let mut it = v.split(',');
        Some(NetLine { x: it.next()?.parse().ok()?, top_y: it.next()?.parse().ok()? })
    });
    let bridged = bridge_segments(&mut filtered, fps, net);
    let filtered_json: Vec<serde_json::Value> = filtered.iter().enumerate().map(|(i, p)| match p {
        Some(p) => serde_json::json!({"t": start + i as f64 / fps, "x": p.x, "y": p.y,
                                      "score": p.score, "estimated": p.estimated, "net_touch": p.net_touch}),
        None => serde_json::Value::Null,
    }).collect();
    let kept = filtered.iter().filter(|p| p.is_some_and(|p| !p.estimated)).count();
    let estimated = filtered.iter().filter(|p| p.is_some_and(|p| p.estimated)).count();
    let above = detections.iter().filter(|d| d["score"].as_f64().unwrap_or(0.0) >= 0.5).count();
    let out = serde_json::json!({
        "schema": "rallylab-ball-grid/1",
        "video": video,
        "model_sha256": model_sha256,
        "runtime": "ort (ONNX Runtime) CPU, 2 intra threads",
        "start": start, "end": end, "fps": fps,
        "frames": detections.len(),
        "frames_above_0_5": above,
        "inference_seconds": inference_seconds,
        "detections": detections,
        "filtered": filtered_json,
        "filtered_kept": kept,
        "filtered_estimated": estimated,
        "bridged_estimated": bridged,
        "warnings": ["Spike: single ball model with continuity trajectory filter; estimated points are interpolated, not observed.",
                     "Scores are model confidence, not validated accuracy on this footage."],
    });
    std::fs::write(&args[4], serde_json::to_string_pretty(&out)?)?;
    eprintln!("{} frames, {} above 0.5, inference {:.1}s", out["frames"], above, inference_seconds);
    Ok(())
}
