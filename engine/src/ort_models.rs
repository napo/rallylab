//! In-app RF-DETR / VballNet inference through ONNX Runtime (CPU first;
//! GPU may accelerate the same models/path). Same code backs the CLI bins.
#![cfg(feature = "ort-ball")]
use anyhow::{bail, Context, Result};
use ort::session::{builder::GraphOptimizationLevel, Session};
use ort::value::Tensor;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{io::Read, path::Path, process::{Command, Stdio}, sync::atomic::{AtomicBool, Ordering}, time::Instant};
use crate::ball_grid::{bridge_segments, decode_output, filter_trajectory, BallPoint, FilterParams, NetLine, HEIGHT, SEQ, WIDTH};
use crate::person_rfdetr::{decode_people, SIZE};

#[derive(Clone, Serialize)]
pub struct JobProgress { pub job: String, pub frames: usize, pub total: usize, pub fraction: f64 }

fn session(model: &Path) -> Result<Session> {
    Ok(Session::builder()?.with_optimization_level(GraphOptimizationLevel::Level3)?
        .with_intra_threads(2)?.commit_from_file(model)
        .context("Cannot load ONNX Runtime model (native library/model mismatch?)")?)
}
fn sha(path: &Path) -> Result<String> { Ok(format!("{:x}", Sha256::digest(std::fs::read(path)?))) }
fn decode(video: &Path, start: f64, dur: f64, vf: String, frame_bytes: usize, max: usize, cancel: &AtomicBool)
    -> Result<Vec<Vec<u8>>> {
    let mut child = Command::new("ffmpeg")
        .args(["-nostdin","-v","error","-noautorotate","-ss",&start.to_string(),"-i"]).arg(video)
        .args(["-t",&dur.to_string(),"-map","0:v:0","-an","-sn","-vf",&vf,"-f","rawvideo","pipe:1"])
        .stdout(Stdio::piped()).spawn().context("FFmpeg not found: install FFmpeg and add it to PATH")?;
    let mut stdout = child.stdout.take().context("No decoder output")?;
    let mut frames = vec![];
    loop {
        if cancel.load(Ordering::Relaxed) { let _ = child.kill(); bail!("Cancelled"); }
        let mut buf = vec![0u8; frame_bytes]; let mut count = 0;
        while count < frame_bytes { let n = stdout.read(&mut buf[count..])?; if n == 0 { break; } count += n; }
        if count == 0 { break; }
        if count != frame_bytes { bail!("Decoder returned a truncated frame"); }
        frames.push(buf); if frames.len() >= max { break; }
    }
    drop(stdout); let _ = child.kill(); let _ = child.wait();
    if frames.is_empty() { bail!("No frames decoded"); }
    Ok(frames)
}

pub fn run_person(video: &Path, model: &Path, start: f64, end: f64, step: f64, threshold: f32,
    cancel: &AtomicBool, mut progress: impl FnMut(JobProgress)) -> Result<serde_json::Value> {
    if start < 0. || end < start || end - start > 300. || !(0.1..=60.).contains(&step) {
        bail!("Select an interval of 0-300 seconds and a step of 0.1-60 seconds");
    }
    let expected = ((end - start) / step).floor() as usize + 1;
    if expected > 600 { bail!("Too many frames ({expected}): increase step (max 600)"); }
    let mut sess = session(model)?;
    let frames = decode(video, start, end - start + step,
        format!("fps={},scale={SIZE}:{SIZE},format=rgb24", 1.0 / step), SIZE * SIZE * 3, expected, cancel)?;
    let t0 = Instant::now(); let mut out = vec![];
    for (i, frame) in frames.iter().enumerate() {
        if cancel.load(Ordering::Relaxed) { bail!("Cancelled"); }
        let mut input = vec![0f32; 3 * SIZE * SIZE];
        for px in 0..SIZE * SIZE { for c in 0..3 { input[c * SIZE * SIZE + px] = frame[px * 3 + c] as f32 / 255.; } }
        let outputs = sess.run(ort::inputs![Tensor::from_array(([1usize,3,SIZE,SIZE], input))?])?;
        if outputs.len() < 2 { bail!("Unexpected RF-DETR output count"); }
        let (_, boxes) = outputs[0].try_extract_tensor::<f32>()?;
        let (shape, logits) = outputs[1].try_extract_tensor::<f32>()?;
        let classes = *shape.last().context("Unexpected RF-DETR logits shape")? as usize;
        let people = decode_people(boxes, logits, classes, threshold).context("Unexpected RF-DETR output shape")?;
        out.push(serde_json::json!({"t": start + i as f64 * step, "people": people.iter().map(|p|
            serde_json::json!({"bbox":p.bbox,"point":[(p.bbox[0]+p.bbox[2])/2.,p.bbox[3]],"score":p.score,"source":"rfdetr_proposal"})).collect::<Vec<_>>()}));
        progress(JobProgress{job:"person".into(),frames:i+1,total:frames.len(),fraction:(i+1) as f64/frames.len() as f64});
    }
    Ok(serde_json::json!({"schema":"rallylab-person-proposals/1","model_id":"rfdetr-nano-quantized",
        "model_sha256":sha(model)?,"runtime":"ort (ONNX Runtime) CPU, 2 intra threads; GPU may accelerate the same model/path",
        "video":video.display().to_string(),"start":start,"end":end,"step_seconds":step,"threshold":threshold,
        "frames":out,"inference_seconds":t0.elapsed().as_secs_f64(),
        "warnings":["Proposals only: confirm each person; referees and bench may be included.",
                    "Scores are model confidence, not validated accuracy."]}))
}

pub fn run_ball(video: &Path, model: &Path, start: f64, end: f64, net: Option<NetLine>,
    cancel: &AtomicBool, mut progress: impl FnMut(JobProgress)) -> Result<serde_json::Value> {
    if start < 0. || end <= start || end - start > 300. { bail!("Select a clip of 0-300 seconds"); }
    let fps = 30f64; let mut sess = session(model)?;
    let frames = decode(video, start, end - start,
        format!("fps={fps},scale={WIDTH}:{HEIGHT},format=gray"), WIDTH * HEIGHT, usize::MAX, cancel)?;
    let t0 = Instant::now(); let mut detections = vec![]; let mut done = 0;
    while done < frames.len() {
        if cancel.load(Ordering::Relaxed) { bail!("Cancelled"); }
        let new = SEQ.min(frames.len() - done); let block = (done + new).saturating_sub(SEQ);
        let mut input = Vec::with_capacity(SEQ * WIDTH * HEIGHT);
        for i in 0..SEQ { let idx = (block + i).min(frames.len() - 1);
            input.extend(frames[idx].iter().map(|v| *v as f32 / 255.)); }
        let outputs = sess.run(ort::inputs![Tensor::from_array(([1usize,SEQ,HEIGHT,WIDTH], input))?])?;
        let (_, data) = outputs[0].try_extract_tensor::<f32>()?;
        let points = decode_output(data).context("Unexpected GridV3 output shape")?;
        for p in &points[SEQ - new..] {
            detections.push(serde_json::json!({"t":start + detections.len() as f64 / fps,"x":p.x,"y":p.y,"score":p.score}));
        }
        done += new;
        progress(JobProgress{job:"ball".into(),frames:done,total:frames.len(),fraction:done as f64/frames.len() as f64});
    }
    let raw: Vec<BallPoint> = detections.iter().map(|d| BallPoint{
        x:d["x"].as_f64().unwrap_or(0.) as f32, y:d["y"].as_f64().unwrap_or(0.) as f32,
        score:d["score"].as_f64().unwrap_or(0.) as f32}).collect();
    let mut filtered = filter_trajectory(&raw, fps, FilterParams::default());
    let bridged = bridge_segments(&mut filtered, fps, net);
    let filtered_json: Vec<_> = filtered.iter().enumerate().map(|(i,p)| match p {
        Some(p) => serde_json::json!({"t":start+i as f64/fps,"x":p.x,"y":p.y,"score":p.score,"estimated":p.estimated,"net_touch":p.net_touch}),
        None => serde_json::Value::Null }).collect();
    Ok(serde_json::json!({"schema":"rallylab-ball-grid/1","video":video.display().to_string(),
        "model_sha256":sha(model)?,"runtime":"ort (ONNX Runtime) CPU, 2 intra threads",
        "start":start,"end":end,"fps":fps,"frames":detections.len(),
        "frames_above_0_5":detections.iter().filter(|d|d["score"].as_f64().unwrap_or(0.)>=0.5).count(),
        "inference_seconds":t0.elapsed().as_secs_f64(),"detections":detections,"filtered":filtered_json,
        "filtered_kept":filtered.iter().filter(|p|p.is_some_and(|p|!p.estimated)).count(),
        "filtered_estimated":filtered.iter().filter(|p|p.is_some_and(|p|p.estimated)).count(),
        "bridged_estimated":bridged,
        "warnings":["Estimated points are interpolated/bridged, not observed.",
                    "Scores are model confidence, not validated accuracy."]}))
}
