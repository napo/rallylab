//! In-app RF-DETR / VballNet inference through ONNX Runtime (CPU first;
//! GPU may accelerate the same models/path). Same code backs the CLI bins.
#![cfg(feature = "ort-ball")]
use anyhow::{bail, Context, Result};
use ort::session::{builder::GraphOptimizationLevel, Session};
use ort::value::Tensor;
use serde::Serialize;
use sha2::{Digest, Sha256};
use std::{collections::VecDeque, io::Read, path::{Path, PathBuf}, process::{Child, Command, Stdio}, sync::{atomic::{AtomicBool, Ordering}, OnceLock}, time::Instant};
use crate::ball_grid::{bridge_segments, decode_output, filter_trajectory, BallPoint, FilterParams, NetLine, HEIGHT, SEQ, WIDTH};
use crate::person_rfdetr::{decode_people, SIZE};

#[derive(Clone, Serialize)]
pub struct JobProgress { pub job: String, pub stage: String, pub frames: usize, pub total: usize, pub fraction: f64 }

/// Explicit clock conversion for in-app jobs. Project time is the wizard
/// clock; file time is the selected video file clock. They differ when the
/// selected file is a clip whose first frame is project time `offset`
/// (bundled demo: offset 132 s). Invariant:
/// `project = file + offset`, `file = project - offset`.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TimeReference { pub project_offset_seconds: f64 }
impl TimeReference {
    pub fn new(project_offset_seconds: f64) -> Result<Self> {
        if !project_offset_seconds.is_finite() || project_offset_seconds < 0. {
            bail!("Invalid project time offset");
        }
        Ok(Self { project_offset_seconds })
    }
    pub fn file_time(&self, project_time: f64) -> Result<f64> {
        let t = project_time - self.project_offset_seconds;
        if !t.is_finite() || t < -1e-9 { bail!("Project time {project_time} is before the selected video file (offset {})", self.project_offset_seconds); }
        Ok(t.max(0.))
    }
    pub fn project_time(&self, file_time: f64) -> f64 { file_time + self.project_offset_seconds }
    fn metadata(&self, project_start: f64, project_end: f64) -> Result<serde_json::Value> {
        Ok(serde_json::json!({
            "clock": "project",
            "project_offset_seconds": self.project_offset_seconds,
            "project_start": project_start, "project_end": project_end,
            "file_start": self.file_time(project_start)?,
            "file_end": self.file_time(project_end)?,
            "conversion": "project_time = file_time + project_offset_seconds"
        }))
    }
}

static RUNTIME: OnceLock<std::result::Result<PathBuf, String>> = OnceLock::new();

/// Initialise ONNX Runtime from an explicit native library path. The
/// desktop app passes the library bundled in its resources; CLI tools
/// may pass RALLYLAB_ORT_LIB. Must run before the first session; later
/// calls with the same path are no-ops.
pub fn init_runtime(lib: &Path) -> Result<()> {
    let result = RUNTIME.get_or_init(|| {
        ort::init_from(lib.to_string_lossy().into_owned()).commit()
            .map(|_| lib.to_path_buf())
            .map_err(|e| format!("Cannot load ONNX Runtime library {}: {e}", lib.display()))
    });
    match result { Ok(_) => Ok(()), Err(e) => bail!("{e}") }
}

/// CLI entry point: RALLYLAB_ORT_LIB when set, otherwise the platform
/// library name resolved by the system loader.
pub fn init_runtime_from_env() -> Result<()> {
    if RUNTIME.get().is_some() { return init_runtime(Path::new("")); }
    let lib = std::env::var_os("RALLYLAB_ORT_LIB").map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(if cfg!(windows) { "onnxruntime.dll" }
            else if cfg!(target_os = "macos") { "libonnxruntime.dylib" }
            else { "libonnxruntime.so.1" }));
    init_runtime(&lib)
}

/// Path of the ONNX Runtime library actually loaded, when known.
pub fn runtime_library() -> Option<PathBuf> {
    RUNTIME.get().and_then(|r| r.as_ref().ok().cloned())
}

fn session(model: &Path) -> Result<Session> {
    init_runtime_from_env()?;
    Ok(Session::builder()?.with_optimization_level(GraphOptimizationLevel::Level3)?
        .with_intra_threads(2)?.commit_from_file(model)
        .context("Cannot load ONNX Runtime model (native library/model mismatch?)")?)
}
fn sha(path: &Path) -> Result<String> { Ok(format!("{:x}", Sha256::digest(std::fs::read(path)?))) }
/// Exact person-frame selection by PTS. The `fps` filter rounds to the
/// nearest output tick: at step 1 s it returned the frame at start+0.467 s
/// on part-01/part-02 while labelling it `start`, shifting every box
/// against the still shown in the wizard. `select` + passthrough emits the
/// first frame at/after each requested instant, matching `-ss T -frames:v 1`.
pub fn person_frame_filter(step: f64) -> String {
    format!("select='isnan(prev_selected_t)+gte(t-prev_selected_t\\,{step})',scale={SIZE}:{SIZE},format=rgb24")
}
fn decode(video: &Path, start: f64, dur: f64, vf: String, frame_bytes: usize, max: usize, cancel: &AtomicBool)
    -> Result<Vec<Vec<u8>>> {
    let mut command = Command::new("ffmpeg");
    command.args(["-nostdin","-v","error","-noautorotate","-ss",&start.to_string(),"-i"]).arg(video)
        .args(["-t",&dur.to_string(),"-map","0:v:0","-an","-sn","-vf",&vf]);
    // Selected frames must not be duplicated to a constant output rate.
    if vf.starts_with("select=") { command.args(["-fps_mode","passthrough"]); }
    let mut child = command.args(["-f","rawvideo","pipe:1"])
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

/// Bounded-memory FFmpeg frame stream: at most one frame is materialised
/// by the reader itself; callers keep only their model window.
struct FrameStream { child: Child, stdout: std::process::ChildStdout, frame_bytes: usize }
impl FrameStream {
    fn open(video: &Path, start: f64, dur: f64, vf: String, frame_bytes: usize) -> Result<Self> {
        let mut child = Command::new("ffmpeg")
            .args(["-nostdin","-v","error","-noautorotate","-ss",&start.to_string(),"-i"]).arg(video)
            .args(["-t",&dur.to_string(),"-map","0:v:0","-an","-sn","-vf",&vf,"-f","rawvideo","pipe:1"])
            .stdout(Stdio::piped()).spawn().context("FFmpeg not found: install FFmpeg and add it to PATH")?;
        let stdout = child.stdout.take().context("No decoder output")?;
        Ok(Self { child, stdout, frame_bytes })
    }
    fn next_frame(&mut self, cancel: &AtomicBool) -> Result<Option<Vec<u8>>> {
        if cancel.load(Ordering::Relaxed) { self.stop(); bail!("Cancelled"); }
        let mut buf = vec![0u8; self.frame_bytes]; let mut count = 0;
        while count < self.frame_bytes {
            if cancel.load(Ordering::Relaxed) { self.stop(); bail!("Cancelled"); }
            let n = self.stdout.read(&mut buf[count..])?;
            if n == 0 { break; } count += n;
        }
        if count == 0 { self.stop(); return Ok(None); }
        if count != self.frame_bytes { self.stop(); bail!("Decoder returned a truncated frame"); }
        Ok(Some(buf))
    }
    fn stop(&mut self) { let _ = self.child.kill(); let _ = self.child.wait(); }
}
impl Drop for FrameStream { fn drop(&mut self) { self.stop(); } }

/// Output positions to emit from the final window. A whole video shorter
/// than SEQ is padded at the end (last frame repeated), so its real frames
/// are the FIRST N positions. The tail of a longer sequence reuses the
/// last SEQ frames, so its new frames are the LAST N positions.
fn ball_tail_output_range(total_seen: usize) -> std::ops::Range<usize> {
    if total_seen < SEQ { 0..total_seen }
    else { let tail = total_seen % SEQ; SEQ - tail..SEQ }
}

/// (global frame index, window output position) pairs emitted for a whole
/// sequence, in order: full non-overlapping SEQ windows, then the tail.
fn ball_emitted_indices(total_seen: usize) -> Vec<(usize, usize)> {
    let mut out = vec![]; let mut start = 0;
    while start + SEQ <= total_seen {
        out.extend((0..SEQ).map(|p| (start + p, p))); start += SEQ;
    }
    if start < total_seen {
        out.extend(ball_tail_output_range(total_seen).map(|p| {
            let global = if total_seen < SEQ { p } else { total_seen - (SEQ - p) };
            (global, p)
        }));
    }
    out
}

/// `start`/`end` are project times; decoding uses file times and every
/// returned frame time is remapped back to project time.
pub fn run_person(video: &Path, model: &Path, start: f64, end: f64, step: f64, threshold: f32,
    time_ref: TimeReference,
    cancel: &AtomicBool, mut progress: impl FnMut(JobProgress)) -> Result<serde_json::Value> {
    let file_start = time_ref.file_time(start)?; let _file_end = time_ref.file_time(end)?;
    if start < 0. || end < start || end - start > 300. || !(0.1..=60.).contains(&step) {
        bail!("Select an interval of 0-300 seconds and a step of 0.1-60 seconds");
    }
    let expected = ((end - start) / step).floor() as usize + 1;
    if expected > 600 { bail!("Too many frames ({expected}): increase step (max 600)"); }
    progress(JobProgress{job:"person".into(),stage:"preparing".into(),frames:0,total:expected,fraction:0.});
    let mut sess = session(model)?;
    progress(JobProgress{job:"person".into(),stage:"decoding".into(),frames:0,total:expected,fraction:0.05});
    let frames = decode(video, file_start, end - start + step,
        person_frame_filter(step), SIZE * SIZE * 3, expected, cancel)?;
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
        progress(JobProgress{job:"person".into(),stage:"inference".into(),frames:i+1,total:frames.len(),fraction:0.1+0.85*(i+1) as f64/frames.len() as f64});
    }
    progress(JobProgress{job:"person".into(),stage:"done".into(),frames:out.len(),total:out.len(),fraction:1.});
    Ok(serde_json::json!({"schema":"rallylab-person-proposals/1","model_id":"rfdetr-nano-quantized",
        "model_sha256":sha(model)?,"runtime":"ort (ONNX Runtime) CPU, 2 intra threads; GPU may accelerate the same model/path",
        "video":video.display().to_string(),"start":start,"end":end,"time_reference":time_ref.metadata(start,end)?,"step_seconds":step,"threshold":threshold,
        "frames":out,"inference_seconds":t0.elapsed().as_secs_f64(),
        "warnings":["Proposals only: confirm each person; referees and bench may be included.",
                    "Scores are model confidence, not validated accuracy."]}))
}

/// `start`/`end` are project times; decoding uses file times and every
/// returned detection/filtered time is remapped back to project time.
/// Frames are streamed in SEQ blocks: memory holds one model window
/// (plus the small detection list), never the whole clip.
pub fn run_ball(video: &Path, model: &Path, start: f64, end: f64, net: Option<NetLine>,
    time_ref: TimeReference,
    cancel: &AtomicBool, mut progress: impl FnMut(JobProgress)) -> Result<serde_json::Value> {
    let file_start = time_ref.file_time(start)?; let _file_end = time_ref.file_time(end)?;
    if start < 0. || end <= start || end - start > 300. { bail!("Select a clip of 0-300 seconds"); }
    let fps = 30f64;
    let expected_total = ((end - start) * fps).round().max(1.) as usize;
    progress(JobProgress{job:"ball".into(),stage:"preparing".into(),frames:0,total:expected_total,fraction:0.});
    let mut sess = session(model)?;
    let mut stream = FrameStream::open(video, file_start, end - start,
        format!("fps={fps},scale={WIDTH}:{HEIGHT},format=gray"), WIDTH * HEIGHT)?;
    let t0 = Instant::now(); let mut detections = vec![];
    // Ring of the most recent SEQ frames: full windows are processed as
    // soon as they fill; at end-of-video a short tail reuses this ring
    // exactly like the previous whole-clip implementation.
    let mut window: VecDeque<Vec<u8>> = VecDeque::with_capacity(SEQ);
    let mut seen = 0usize; let mut emitted = 0usize;
    let mut run_window = |sess: &mut Session, frames: &VecDeque<Vec<u8>>, emit: std::ops::Range<usize>,
                          detections: &mut Vec<serde_json::Value>, emitted: &mut usize| -> Result<()> {
        let mut input = Vec::with_capacity(SEQ * WIDTH * HEIGHT);
        for i in 0..SEQ {
            // Shorter-than-SEQ clip: repeat last frame, as before.
            let frame = &frames[i.min(frames.len() - 1)];
            input.extend(frame.iter().map(|v| *v as f32 / 255.));
        }
        let outputs = sess.run(ort::inputs![Tensor::from_array(([1usize,SEQ,HEIGHT,WIDTH], input))?])?;
        let (_, data) = outputs[0].try_extract_tensor::<f32>()?;
        let points = decode_output(data).context("Unexpected GridV3 output shape")?;
        for p in &points[emit] {
            detections.push(serde_json::json!({"t":start + *emitted as f64 / fps,"x":p.x,"y":p.y,"score":p.score}));
            *emitted += 1;
        }
        Ok(())
    };
    loop {
        if cancel.load(Ordering::Relaxed) { bail!("Cancelled"); }
        match stream.next_frame(cancel)? {
            Some(frame) => {
                seen += 1;
                if window.len() == SEQ { window.pop_front(); }
                window.push_back(frame);
                if seen % SEQ == 0 {
                    // Just filled a non-overlapping SEQ block.
                    run_window(&mut sess, &window, 0..SEQ, &mut detections, &mut emitted)?;
                    progress(JobProgress{job:"ball".into(),stage:"inference".into(),frames:emitted,total:expected_total.max(emitted),
                        fraction:(0.05+0.85*emitted as f64/expected_total as f64).min(0.9)});
                }
            }
            None => break,
        }
    }
    if seen == 0 { bail!("No frames decoded"); }
    let tail = seen % SEQ;
    if tail != 0 {
        if cancel.load(Ordering::Relaxed) { bail!("Cancelled"); }
        run_window(&mut sess, &window, ball_tail_output_range(seen), &mut detections, &mut emitted)?;
    }
    debug_assert_eq!(emitted, seen);
    progress(JobProgress{job:"ball".into(),stage:"filtering".into(),frames:emitted,total:emitted,fraction:0.95});
    let raw: Vec<BallPoint> = detections.iter().map(|d| BallPoint{
        x:d["x"].as_f64().unwrap_or(0.) as f32, y:d["y"].as_f64().unwrap_or(0.) as f32,
        score:d["score"].as_f64().unwrap_or(0.) as f32}).collect();
    let mut filtered = filter_trajectory(&raw, fps, FilterParams::default());
    let bridged = bridge_segments(&mut filtered, fps, net);
    let filtered_json: Vec<_> = filtered.iter().enumerate().map(|(i,p)| match p {
        Some(p) => serde_json::json!({"t":start+i as f64/fps,"x":p.x,"y":p.y,"score":p.score,"estimated":p.estimated,"net_touch":p.net_touch}),
        None => serde_json::Value::Null }).collect();
    progress(JobProgress{job:"ball".into(),stage:"done".into(),frames:emitted,total:emitted,fraction:1.});
    Ok(serde_json::json!({"schema":"rallylab-ball-grid/1","video":video.display().to_string(),
        "model_sha256":sha(model)?,"runtime":"ort (ONNX Runtime) CPU, 2 intra threads",
        "start":start,"end":end,"time_reference":time_ref.metadata(start,end)?,"fps":fps,"frames":detections.len(),
        "frames_above_0_5":detections.iter().filter(|d|d["score"].as_f64().unwrap_or(0.)>=0.5).count(),
        "inference_seconds":t0.elapsed().as_secs_f64(),"detections":detections,"filtered":filtered_json,
        "filtered_kept":filtered.iter().filter(|p|p.is_some_and(|p|!p.estimated)).count(),
        "filtered_estimated":filtered.iter().filter(|p|p.is_some_and(|p|p.estimated)).count(),
        "bridged_estimated":bridged,
        "warnings":["Estimated points are interpolated/bridged, not observed.",
                    "Scores are model confidence, not validated accuracy."]}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn project_file_conversion_offsets_0_and_132() {
        for (offset, project) in [(0., 65.), (132., 197.)] {
            let tr = TimeReference::new(offset).unwrap();
            // Same physical instant: file 65 s in both cases.
            assert_eq!(tr.file_time(project).unwrap(), 65.);
            assert_eq!(tr.project_time(65.), project);
            let meta = tr.metadata(project, project + 2.).unwrap();
            assert_eq!(meta["clock"], "project");
            assert_eq!(meta["file_start"], 65.);
            assert_eq!(meta["project_start"], project);
        }
        assert!(TimeReference::new(132.).unwrap().file_time(100.).is_err());
        assert!(TimeReference::new(-1.).is_err());
    }
    #[test]
    fn person_frames_decode_at_requested_pts_not_fps_rounded() {
        assert!(person_frame_filter(1.).starts_with("select="));
        assert!(!person_frame_filter(1.).contains("fps="));
        // Real footage regression: at 6.000 s the old fps=1 decode returned
        // the 6.467 s frame on part-01/part-02. The selected frame must be
        // byte-identical to the exact still decode at 6.000 s, and the next
        // step-0.5 frame to the exact 6.500 s still.
        for name in ["part-01.mp4", "part-02.mp4"] {
            let video = Path::new(env!("CARGO_MANIFEST_DIR")).join("../web/media").join(name);
            if !video.is_file() { continue; }
            let cancel = AtomicBool::new(false);
            let frames = decode(&video, 6., 1.5, person_frame_filter(0.5), SIZE * SIZE * 3, 3, &cancel).unwrap();
            assert_eq!(frames.len(), 3, "{name}");
            for (i, t) in [6., 6.5, 7.].iter().enumerate() {
                let exact = decode(&video, *t, 0.1,
                    format!("select='eq(n\\,0)',scale={SIZE}:{SIZE},format=rgb24"),
                    SIZE * SIZE * 3, 1, &cancel).unwrap();
                assert_eq!(frames[i], exact[0], "{name} frame {i} must be the {t:.3} s still");
            }
        }
    }
    #[test]
    fn ball_emitted_temporal_indices_exact() {
        // (global frame, window output position). Whole video < SEQ:
        // end-padded, so the FIRST N positions are the real frames.
        assert_eq!(ball_emitted_indices(4),
            vec![(0,0),(1,1),(2,2),(3,3)]);
        assert_eq!(ball_emitted_indices(8),
            vec![(0,0),(1,1),(2,2),(3,3),(4,4),(5,5),(6,6),(7,7)]);
        assert_eq!(ball_emitted_indices(9),
            vec![(0,0),(1,1),(2,2),(3,3),(4,4),(5,5),(6,6),(7,7),(8,8)]);
        // Longer sequence tail: ring reuses last SEQ frames, LAST N positions.
        assert_eq!(ball_emitted_indices(10),
            vec![(0,0),(1,1),(2,2),(3,3),(4,4),(5,5),(6,6),(7,7),(8,8),(9,8)]);
        assert_eq!(ball_emitted_indices(20),
            vec![(0,0),(1,1),(2,2),(3,3),(4,4),(5,5),(6,6),(7,7),(8,8),
                 (9,0),(10,1),(11,2),(12,3),(13,4),(14,5),(15,6),(16,7),(17,8),
                 (18,7),(19,8)]);
    }
}
