#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use serde::Serialize;
use std::process::Command;
use std::sync::{Arc,atomic::{AtomicBool, Ordering}};
use tauri::{Emitter, Manager};
#[derive(Serialize)]
struct EngineStatus {
    version: &'static str,
    ffmpeg_available: bool,
    ffprobe_available: bool,
    onnx_inference_implemented: bool,
    trained_models_bundled: bool,
    automatic_analysis_ready: bool,
    explanation: &'static str,
}
fn available(name: &str) -> bool {
    Command::new(name).arg("-version").output().map(|o| o.status.success()).unwrap_or(false)
}
#[tauri::command]
fn engine_status() -> EngineStatus {
    EngineStatus {
        version: env!("CARGO_PKG_VERSION"),
        ffmpeg_available: available("ffmpeg"),
        ffprobe_available: available("ffprobe"),
        onnx_inference_implemented: true,
        trained_models_bundled: true,
        automatic_analysis_ready: false,
        explanation: "YOLO bundled; RF-DETR/VballNet models download on first start (SHA-256 verified, cached). FFmpeg external. ONNX Runtime native library packaging must be verified per platform release build.",
    }
}
#[tauri::command]
async fn save_project(json: String) -> Result<bool, String> {
    let value: serde_json::Value = serde_json::from_str(&json).map_err(|e| e.to_string())?;
    let schema=value.get("schema").and_then(|v| v.as_str());
    if !matches!(schema, Some("rallylab-project/1") | Some("rallylab-detections/1")) {
        return Err("Unsupported project schema".into());
    }
    let name=if schema==Some("rallylab-detections/1"){ "rallylab-detections-reviewed.json" }else{ "rallylab-project.json" };
    tauri::async_runtime::spawn_blocking(move || {
    let destination = rfd::FileDialog::new()
            .add_filter("RallyLab project", &["json"])
            .set_file_name(name)
            .save_file();
        match destination {
            Some(path) => std::fs::write(path, json).map(|_| true).map_err(|e| e.to_string()),
            None => Ok(false),
        }
    }).await.map_err(|e| e.to_string())?
}
#[derive(Default)]
struct JobState { running: Arc<AtomicBool>, cancel: Arc<AtomicBool> }
struct RunningGuard(Arc<AtomicBool>);
impl Drop for RunningGuard {fn drop(&mut self){self.0.store(false,Ordering::SeqCst);}}
#[tauri::command]
fn cancel_analysis(state: tauri::State<JobState>) { state.cancel.store(true,Ordering::SeqCst); }
#[tauri::command]
async fn analyze_clip(start:f64,end:f64,fps:f64,use_custom_model:Option<bool>,app:tauri::AppHandle,state:tauri::State<'_,JobState>) -> Result<Option<rallylab_engine::Analysis>,String> {
 if state.running.compare_exchange(false,true,Ordering::SeqCst,Ordering::SeqCst).is_err(){return Err("Analysis already running".into());}
 let guard=RunningGuard(state.running.clone());let cancel=state.cancel.clone();cancel.store(false,Ordering::SeqCst);
 tauri::async_runtime::spawn_blocking(move || {
  let _guard=guard;
  let Some(video)=rfd::FileDialog::new().add_filter("Video", &["mp4","mkv","mov","webm","avi"]).pick_file() else {return Ok(None)};
  let model=app.path().resolve("models/yolov8n.onnx",tauri::path::BaseDirectory::Resource).map_err(|e|e.to_string())?;
  #[cfg(debug_assertions)]
  let model=if model.is_file(){model}else{std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../models/yolov8n.onnx")};
  let model=if use_custom_model.unwrap_or(false) {
   let Some(selected)=rfd::FileDialog::new().add_filter("ONNX (manifest.json nella stessa cartella)", &["onnx"]).pick_file() else {return Ok(None)};selected
  }else{model};
  let req=rallylab_engine::Request{video,model,start,end,fps,confidence:0.3};
  rallylab_engine::run(&req,&cancel,|p| {let _=app.emit("analysis-progress",p);}).map(Some).map_err(|e|format!("{e:#}"))
 }).await.map_err(|e|e.to_string())?
}

fn manifest_text(app:&tauri::AppHandle)->Result<String,String>{
 let path=app.path().resolve("models/manifest.json",tauri::path::BaseDirectory::Resource).map_err(|e|e.to_string())?;
 #[cfg(debug_assertions)] let path=if path.is_file(){path}else{std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../models/manifest.json")};
 std::fs::read_to_string(path).map_err(|e|e.to_string())
}
fn model_cache(app:&tauri::AppHandle)->Result<std::path::PathBuf,String>{
 Ok(app.path().app_data_dir().map_err(|e|e.to_string())?.join("models"))
}
fn specs(app:&tauri::AppHandle)->Result<Vec<rallylab_engine::models::ModelSpec>,String>{
 rallylab_engine::models::downloadable_models(&manifest_text(app)?).map_err(|e|format!("{e:#}"))
}
#[tauri::command]
fn models_status(app:tauri::AppHandle)->Result<Vec<rallylab_engine::models::ModelStatus>,String>{
 Ok(rallylab_engine::models::status(&model_cache(&app)?,&specs(&app)?))
}
#[tauri::command]
async fn ensure_models(app:tauri::AppHandle,state:tauri::State<'_,JobState>)->Result<Vec<rallylab_engine::models::ModelStatus>,String>{
 let cache=model_cache(&app)?;let list=specs(&app)?;let cancel=state.cancel.clone();cancel.store(false,Ordering::SeqCst);
 tauri::async_runtime::spawn_blocking(move||{
  Ok(rallylab_engine::models::ensure_models(&cache,&list,&cancel,
   |p|{let _=app.emit("model-progress",p);},
   |spec,progress,cancel|rallylab_engine::models::fetch_https(spec,progress,cancel)))
 }).await.map_err(|e|e.to_string())?
}
#[tauri::command]
async fn install_model_file(model_id:String,app:tauri::AppHandle)->Result<Option<rallylab_engine::models::ModelStatus>,String>{
 let cache=model_cache(&app)?;let spec=specs(&app)?.into_iter().find(|s|s.id==model_id).ok_or("Unknown model")?;
 tauri::async_runtime::spawn_blocking(move||{
  let Some(path)=rfd::FileDialog::new().add_filter("ONNX model",&["onnx"]).pick_file() else {return Ok(None)};
  rallylab_engine::models::install_local(&cache,&spec,&path).map_err(|e|format!("{e:#}"))?;
  Ok(Some(rallylab_engine::models::status(&cache,&[spec]).into_iter().next().unwrap()))
 }).await.map_err(|e|e.to_string())?
}
fn ready_model(app:&tauri::AppHandle,id:&str)->Result<std::path::PathBuf,String>{
 let cache=model_cache(app)?;let spec=specs(app)?.into_iter().find(|s|s.id==id).ok_or("Unknown model")?;
 let path=cache.join(&spec.file);
 if rallylab_engine::models::is_valid(&path,&spec){Ok(path)}else{Err(format!("Model {id} not ready: wait for first-start download or install it from a local file."))}
}
#[tauri::command]
async fn run_person_proposals(start:f64,end:f64,step:f64,project_offset_seconds:f64,app:tauri::AppHandle,state:tauri::State<'_,JobState>)->Result<Option<serde_json::Value>,String>{
 if state.running.compare_exchange(false,true,Ordering::SeqCst,Ordering::SeqCst).is_err(){return Err("Job already running".into());}
 let guard=RunningGuard(state.running.clone());let cancel=state.cancel.clone();cancel.store(false,Ordering::SeqCst);
 let model=ready_model(&app,"rfdetr-nano-quantized")?;
 tauri::async_runtime::spawn_blocking(move||{
  let _guard=guard;
  let Some(video)=rfd::FileDialog::new().add_filter("Video (same file as in wizard)",&["mp4","mkv","mov","webm","avi"]).pick_file() else {return Ok(None)};
  rallylab_engine::ort_models::run_person(&video,&model,start,end,step,0.3,rallylab_engine::ort_models::TimeReference::new(project_offset_seconds).map_err(|e|e.to_string())?,&cancel,
   |p|{let _=app.emit("job-progress",p);}).map(Some).map_err(|e|format!("{e:#}"))
 }).await.map_err(|e|e.to_string())?
}
#[tauri::command]
async fn run_ball_trajectory(start:f64,end:f64,project_offset_seconds:f64,net_x:Option<f64>,net_top_y:Option<f64>,app:tauri::AppHandle,state:tauri::State<'_,JobState>)->Result<Option<serde_json::Value>,String>{
 if state.running.compare_exchange(false,true,Ordering::SeqCst,Ordering::SeqCst).is_err(){return Err("Job already running".into());}
 let guard=RunningGuard(state.running.clone());let cancel=state.cancel.clone();cancel.store(false,Ordering::SeqCst);
 let model=ready_model(&app,"vballnet-gridv3")?;
 tauri::async_runtime::spawn_blocking(move||{
  let _guard=guard;
  let Some(video)=rfd::FileDialog::new().add_filter("Video (same file as in wizard)",&["mp4","mkv","mov","webm","avi"]).pick_file() else {return Ok(None)};
  let net=match(net_x,net_top_y){(Some(x),Some(top_y))=>Some(rallylab_engine::ball_grid::NetLine{x:x as f32,top_y:top_y as f32}),_=>None};
  rallylab_engine::ort_models::run_ball(&video,&model,start,end,net,rallylab_engine::ort_models::TimeReference::new(project_offset_seconds).map_err(|e|e.to_string())?,&cancel,
   |p|{let _=app.emit("job-progress",p);}).map(Some).map_err(|e|format!("{e:#}"))
 }).await.map_err(|e|e.to_string())?
}
fn main() {
    tauri::Builder::default()
        .manage(JobState::default())
        .invoke_handler(tauri::generate_handler![engine_status, save_project, analyze_clip, cancel_analysis, models_status, ensure_models, install_model_file, run_person_proposals, run_ball_trajectory])
        .run(tauri::generate_context!())
        .expect("Cannot start RallyLab");
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn no_false_readiness() {
        let s = engine_status();
        assert!(!s.automatic_analysis_ready);
        assert!(s.trained_models_bundled);
        assert!(s.onnx_inference_implemented);
    }
}
