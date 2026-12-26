//! RF-DETR nano quantized person proposals through ONNX Runtime (`ort`).
//! Usage: person-rfdetr VIDEO MODEL.onnx START END STEP_SECONDS OUTPUT.json [THRESHOLD]
//! Chosen frames / intervals only: one frame every STEP seconds (CPU-first,
//! ~200 ms/frame on modest CPU measured 2026-12-25), never 30 fps by default.
//! Output people are proposals to confirm in the wizard Persona step; referees
//! and bench may be included and must be excluded by the user. The model is
//! external (not bundled); its SHA-256 is recorded, not trusted.

use anyhow::{bail, Context, Result};
use ort::session::{builder::GraphOptimizationLevel, Session};
use ort::value::Tensor;
use rallylab_engine::person_rfdetr::{decode_people, SIZE};
use sha2::{Digest, Sha256};
use std::io::Read;
use std::process::{Command, Stdio};
use std::time::Instant;

fn main() -> Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.len() != 6 && args.len() != 7 {
        bail!("Usage: person-rfdetr VIDEO MODEL.onnx START END STEP_SECONDS OUTPUT.json [THRESHOLD]");
    }
    let (video, model) = (&args[0], &args[1]);
    let start: f64 = args[2].parse()?;
    let end: f64 = args[3].parse()?;
    let step: f64 = args[4].parse()?;
    let threshold: f32 = if args.len() == 7 { args[6].parse()? } else { 0.3 };
    if start < 0.0 || end < start || end - start > 300.0 || !(0.1..=60.0).contains(&step) {
        bail!("Select an interval of 0-300 seconds and a step of 0.1-60 seconds");
    }
    if !(0.0..1.0).contains(&threshold) {
        bail!("Threshold must be between 0 and 1");
    }
    let expected = ((end - start) / step).floor() as usize + 1;
    if expected > 600 {
        bail!("Too many frames ({expected}): increase STEP_SECONDS (max 600 proposals frames)");
    }
    rallylab_engine::ort_models::init_runtime_from_env()?;
    let model_bytes = std::fs::read(model).context("Cannot read model")?;
    let model_sha256 = format!("{:x}", Sha256::digest(&model_bytes));
    let mut session = Session::builder()?
        .with_optimization_level(GraphOptimizationLevel::Level3)?
        .with_intra_threads(2)?
        .commit_from_file(model)?;

    // Exact PTS selection, never the fps filter: fps rounds to the nearest
    // output tick and shifted boxes by ~0.467 s at step 1 on real footage.
    let mut child = Command::new("ffmpeg")
        .args(["-nostdin", "-v", "error", "-noautorotate", "-ss", &start.to_string(), "-i"])
        .arg(video)
        .args([
            "-t", &(end - start + step).to_string(), "-map", "0:v:0", "-an", "-sn",
            "-vf", &rallylab_engine::ort_models::person_frame_filter(step),
            "-fps_mode", "passthrough",
            "-frames:v", &expected.to_string(),
            "-f", "rawvideo", "pipe:1",
        ])
        .stdout(Stdio::piped())
        .spawn()
        .context("Install ffmpeg and add it to PATH")?;
    let mut stdout = child.stdout.take().context("No decoder output")?;
    let frame_bytes = SIZE * SIZE * 3;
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
        if frames.len() >= expected { break; }
    }
    drop(stdout);
    let _ = child.kill();
    let _ = child.wait();
    if frames.is_empty() { bail!("No frames decoded"); }

    let t0 = Instant::now();
    let mut out_frames = Vec::new();
    for (i, frame) in frames.iter().enumerate() {
        // RGB HWC -> NCHW float /255, same stretch resize as the CPU benchmark.
        let mut input = vec![0f32; 3 * SIZE * SIZE];
        for px in 0..SIZE * SIZE {
            for c in 0..3 {
                input[c * SIZE * SIZE + px] = frame[px * 3 + c] as f32 / 255.0;
            }
        }
        let tensor = Tensor::from_array(([1usize, 3, SIZE, SIZE], input))?;
        let outputs = session.run(ort::inputs![tensor])?;
        if outputs.len() < 2 { bail!("Unexpected RF-DETR output count"); }
        let (box_shape, boxes) = outputs[0].try_extract_tensor::<f32>()?;
        let (logit_shape, logits) = outputs[1].try_extract_tensor::<f32>()?;
        let classes = *logit_shape.last().context("Unexpected RF-DETR logits shape")? as usize;
        let _ = box_shape;
        let people = decode_people(boxes, logits, classes, threshold)
            .context("Unexpected RF-DETR output shape")?;
        out_frames.push(serde_json::json!({
            "t": start + i as f64 * step,
            "people": people.iter().map(|p| serde_json::json!({
                "bbox": p.bbox,
                "point": [(p.bbox[0] + p.bbox[2]) / 2.0, p.bbox[3]],
                "score": p.score,
                "source": "rfdetr_proposal",
            })).collect::<Vec<_>>(),
        }));
    }
    let inference_seconds = t0.elapsed().as_secs_f64();
    let total: usize = out_frames.iter().map(|f| f["people"].as_array().map(|a| a.len()).unwrap_or(0)).sum();
    let out = serde_json::json!({
        "schema": "rallylab-person-proposals/1",
        "model_id": "rfdetr-nano-quantized",
        "model_sha256": model_sha256,
        "runtime": "ort (ONNX Runtime) CPU, 2 intra threads; GPU may accelerate the same model/path",
        "video": video,
        "start": start, "end": end, "step_seconds": step, "threshold": threshold,
        "frames": out_frames,
        "inference_seconds": inference_seconds,
        "warnings": [
            "Proposals only: confirm each person in the wizard; referees and bench may be included and must be excluded as non-players.",
            "Scores are model confidence, not validated accuracy on this footage."
        ],
    });
    std::fs::write(&args[5], serde_json::to_string_pretty(&out)?)?;
    eprintln!("{} frames, {} person proposals, inference {:.1}s", out_frames.len(), total, inference_seconds);
    Ok(())
}
