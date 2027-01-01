#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use serde::Serialize;
use std::process::Command;
use std::sync::{Arc,Mutex,atomic::{AtomicBool, Ordering}};
use tauri::{Emitter, Manager};
#[derive(Serialize)]
struct EngineStatus {
    version: &'static str,
    ffmpeg_available: bool,
    ffprobe_available: bool,
    onnx_runtime_library: Option<String>,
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
        onnx_runtime_library: rallylab_engine::ort_models::runtime_library().map(|p| p.display().to_string()),
        onnx_inference_implemented: true,
        trained_models_bundled: true,
        automatic_analysis_ready: false,
        explanation: "YOLO bundled; RF-DETR/VballNet models download on first start (SHA-256 verified, cached). ONNX Runtime native library bundled as app resource (Linux). FFmpeg external: declared as .deb dependency, required in PATH for AppImage/other platforms.",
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
struct JobState { running: Arc<AtomicBool>, cancel: Arc<AtomicBool>, video: Arc<Mutex<Option<std::path::PathBuf>>> }
/// The wizard already chose the video once. Remember its native path
/// (the browser file input hides it) so person/ball jobs never reopen a
/// file dialog that can sit behind the window and look like a hang.
/// A remembered path is reused only for the same name+size the wizard
/// reports; a different video asks once and replaces it.
fn remembered_video(state:&JobState,expected_name:Option<&str>,expected_size:Option<u64>)->Option<std::path::PathBuf>{
 let path=state.video.lock().ok()?.clone()?;
 if !path.is_file(){return None;}
 if let Some(name)=expected_name{
  if path.file_name().map(|n|n.to_string_lossy().into_owned()).as_deref()!=Some(name){return None;}
 }
 if let Some(size)=expected_size{
  if std::fs::metadata(&path).map(|m|m.len()).ok()!=Some(size){return None;}
 }
 Some(path)
}
fn pick_video(state:&JobState,expected_name:Option<String>,expected_size:Option<u64>)->Option<std::path::PathBuf>{
 if let Some(path)=remembered_video(state,expected_name.as_deref(),expected_size){return Some(path);}
 let path=rfd::FileDialog::new().add_filter("Video (same file as in wizard)",&["mp4","mkv","mov","webm","avi","m4v","ts","mts"]).pick_file()?;
 if let Ok(mut slot)=state.video.lock(){*slot=Some(path.clone());}
 Some(path)
}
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

#[derive(Serialize,Clone)]
struct VideoSource { name:String, size:u64, duration:f64, width:u32, height:u32, codec:String, format:String, original_path:String, frame_cache_bytes:u64, frame_cache_files:u64, frame_cache_limit_bytes:u64 }
#[derive(Serialize,Clone)]
struct VideoFrame { time:f64, path:String, data_url:String, bytes:u64, cached:bool, cache_bytes:u64, cache_files:u64, cache_limit_bytes:u64 }
/// JPEG still as a data URL: same-origin for the WebView, so canvas
/// getImageData stays readable. The asset protocol is a different
/// origin and taints the canvas ("The operation is insecure") on
/// Linux WebKitGTK; data URLs need no CORS and no weakened CSP.
fn jpeg_data_url(path:&std::path::Path)->Result<String,String>{
 const B:&[u8]=b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
 let data=std::fs::read(path).map_err(|e|e.to_string())?;
 let mut out=String::with_capacity(data.len()*4/3+32);out.push_str("data:image/jpeg;base64,");
 for chunk in data.chunks(3){
  let b=[chunk[0],*chunk.get(1).unwrap_or(&0),*chunk.get(2).unwrap_or(&0)];
  out.push(B[(b[0]>>2)as usize]as char);out.push(B[(((b[0]&3)<<4)|(b[1]>>4))as usize]as char);
  out.push(if chunk.len()>1{B[(((b[1]&15)<<2)|(b[2]>>6))as usize]as char}else{'='});
  out.push(if chunk.len()>2{B[(b[2]&63)as usize]as char}else{'='});
 }
 Ok(out)
}
#[derive(Serialize,Clone)]
struct FrameCacheStatus { bytes:u64, files:u64, limit_bytes:u64, legacy_proxy_bytes:u64 }
const FRAME_CACHE_LIMIT_BYTES:u64=64*1024*1024;
fn probe_video(video:&std::path::Path)->Result<(String,u32,u32,String,f64,u64,String),String>{
  if !available("ffprobe")||!available("ffmpeg") {return Err("FFmpeg/FFprobe non trovati nel PATH: installali e riprova.".into());}
  let probe=Command::new("ffprobe").args(["-v","error","-select_streams","v:0","-show_entries","stream=codec_name,width,height","-show_entries","format=format_name,duration,size","-of","json"]).arg(video).output().map_err(|e|e.to_string())?;
  if !probe.status.success() {return Err(format!("FFprobe non riesce a leggere il file: {}",String::from_utf8_lossy(&probe.stderr).trim()));}
  let info:serde_json::Value=serde_json::from_slice(&probe.stdout).map_err(|e|e.to_string())?;
  let stream=info["streams"].get(0).ok_or("Nessuna traccia video nel file scelto.")?;
  let codec=stream["codec_name"].as_str().unwrap_or("sconosciuto").to_string();
  let width=stream["width"].as_u64().unwrap_or(0) as u32;
  let height=stream["height"].as_u64().unwrap_or(0) as u32;
  let format=info["format"]["format_name"].as_str().unwrap_or("").to_string();
  let duration=info["format"]["duration"].as_str().and_then(|d|d.parse::<f64>().ok()).unwrap_or(0.);
  let size=std::fs::metadata(video).map(|m|m.len()).unwrap_or(0);
  let name=video.file_name().map(|n|n.to_string_lossy().into_owned()).unwrap_or_else(||"video".into());
  if width==0||height==0||duration<=0. {return Err("Video senza dimensioni o durata leggibili.".into());}
  Ok((codec,width,height,format,duration,size,name))
}
fn dir_stats(dir:&std::path::Path)->(u64,u64){
 let mut bytes=0;let mut files=0;
 if let Ok(entries)=std::fs::read_dir(dir){for entry in entries.flatten(){let path=entry.path();if path.is_dir(){let (b,f)=dir_stats(&path);bytes+=b;files+=f;}else if let Ok(m)=entry.metadata(){bytes+=m.len();files+=1;}}}
 (bytes,files)
}
fn frame_cache_dir(app:&tauri::AppHandle)->Result<std::path::PathBuf,String>{Ok(app.path().app_data_dir().map_err(|e|e.to_string())?.join("frame-cache"))}
fn legacy_proxy_dir(app:&tauri::AppHandle)->Result<std::path::PathBuf,String>{Ok(app.path().app_data_dir().map_err(|e|e.to_string())?.join("video-cache"))}
fn cache_status(app:&tauri::AppHandle)->Result<FrameCacheStatus,String>{
 let (bytes,files)=dir_stats(&frame_cache_dir(app)?);
 let (legacy_proxy_bytes,_)=dir_stats(&legacy_proxy_dir(app)?);
 Ok(FrameCacheStatus{bytes,files,limit_bytes:FRAME_CACHE_LIMIT_BYTES,legacy_proxy_bytes})
}
fn prune_frame_cache(dir:&std::path::Path,keep:&std::path::Path){
 // Small declared cache: JPEG stills only, oldest first, hard cap.
 let mut all=Vec::new();
 fn collect(dir:&std::path::Path,all:&mut Vec<(std::time::SystemTime,u64,std::path::PathBuf)>){
  if let Ok(entries)=std::fs::read_dir(dir){for entry in entries.flatten(){let path=entry.path();if path.is_dir(){collect(&path,all);}else if let Ok(m)=entry.metadata(){all.push((m.modified().unwrap_or(std::time::UNIX_EPOCH),m.len(),path));}}}
 }
 collect(dir,&mut all);all.sort_by_key(|x|x.0);
 let mut total:u64=all.iter().map(|x|x.1).sum();
 for (_,bytes,path) in all{if total<=FRAME_CACHE_LIMIT_BYTES{break;}if path==keep{continue;}if std::fs::remove_file(&path).is_ok(){total=total.saturating_sub(bytes);}}
}
fn video_source(app:&tauri::AppHandle,video:&std::path::Path)->Result<VideoSource,String>{
 let (codec,width,height,format,duration,size,name)=probe_video(video)?;
 // Let the WebView try the original file directly first. No copy is made;
 // if it renders black, the wizard switches to FFmpeg stills on demand.
 let _=app.asset_protocol_scope().allow_file(video);
 let status=cache_status(app)?;
 Ok(VideoSource{name,size,duration,width,height,codec,format,original_path:video.display().to_string(),frame_cache_bytes:status.bytes,frame_cache_files:status.files,frame_cache_limit_bytes:status.limit_bytes})
}
/// The one expected desktop file choice. It only probes the original and
/// remembers its path for models/frames: it never transcodes a full copy.
/// Cancelling changes nothing.
#[tauri::command]
async fn pick_video_source(app:tauri::AppHandle,state:tauri::State<'_,JobState>)->Result<Option<VideoSource>,String>{
 let remembered=state.video.clone();
 tauri::async_runtime::spawn_blocking(move||{
  let Some(video)=rfd::FileDialog::new().add_filter("Video",&["mp4","mkv","mov","webm","avi","m4v","ts","mts"]).pick_file() else {return Ok(None)};
  let out=video_source(&app,&video)?;
  if let Ok(mut slot)=remembered.lock(){*slot=Some(video);}
  Ok(Some(out))
 }).await.map_err(|e|e.to_string())?
}
fn extract_frame(app:&tauri::AppHandle,video:&std::path::Path,time:f64,width:u32)->Result<VideoFrame,String>{
 if !time.is_finite()||time<0. {return Err("Tempo fotogramma non valido.".into());}
 let width=width.clamp(160,1280);
 let size=std::fs::metadata(video).map(|m|m.len()).unwrap_or(0);
 let stem=video.file_stem().map(|s|s.to_string_lossy().into_owned()).unwrap_or_else(||"video".into());
 let safe:String=stem.chars().map(|c|if c.is_alphanumeric()||c=='-'||c=='_'{c}else{'_'}).collect();
 let dir=frame_cache_dir(app)?.join(format!("{safe}-{size}"));
 std::fs::create_dir_all(&dir).map_err(|e|e.to_string())?;
 let millis=(time*1000.).round() as u64;
 let path=dir.join(format!("{millis}-{width}.jpg"));
 let cached=path.is_file()&&std::fs::metadata(&path).map(|m|m.len()>0).unwrap_or(false);
 if !cached{
  let tmp=dir.join(format!("{millis}-{width}.part.jpg"));
  let _=std::fs::remove_file(&tmp);
  let out=Command::new("ffmpeg").args(["-nostdin","-y","-v","error","-ss",&format!("{time:.3}"),"-i"]).arg(video)
   .args(["-map","0:v:0","-frames:v","1","-vf",&format!("scale='min({width},iw)':-2"),"-q:v","3"]).arg(&tmp)
   .output().map_err(|e|e.to_string())?;
  if !out.status.success(){let _=std::fs::remove_file(&tmp);return Err(format!("FFmpeg non riesce a estrarre il fotogramma a {time:.3} s: {}",String::from_utf8_lossy(&out.stderr).trim()));}
  std::fs::rename(&tmp,&path).map_err(|e|e.to_string())?;
 }
 prune_frame_cache(&frame_cache_dir(app)?,&path);
 let status=cache_status(app)?;
 Ok(VideoFrame{time,path:path.display().to_string(),data_url:jpeg_data_url(&path)?,bytes:std::fs::metadata(&path).map(|m|m.len()).unwrap_or(0),cached,cache_bytes:status.bytes,cache_files:status.files,cache_limit_bytes:status.limit_bytes})
}
/// Still frames on demand from the remembered original. This is the
/// no-full-copy preview path when WebKitGTK renders the video black.
#[tauri::command]
async fn extract_video_frames(times:Vec<f64>,width:u32,video_name:Option<String>,video_size:Option<u64>,app:tauri::AppHandle,state:tauri::State<'_,JobState>)->Result<Vec<VideoFrame>,String>{
 if times.is_empty()||times.len()>128 {return Err("Richiesta fotogrammi non valida.".into());}
 let Some(video)=remembered_video(&state,video_name.as_deref(),video_size) else {return Err("NATIVE_PATH_UNKNOWN".into())};
 tauri::async_runtime::spawn_blocking(move||times.iter().map(|t|extract_frame(&app,&video,*t,width)).collect()).await.map_err(|e|e.to_string())?
}
#[tauri::command]
fn still_canvas_smoke_result(result:String)->Result<bool,String>{
 let Ok(out)=std::env::var("RALLYLAB_STILL_SMOKE_OUT") else {return Ok(false)};
 std::fs::write(&out,&result).map_err(|e|e.to_string())?;
 println!("{result}");
 let ok=serde_json::from_str::<serde_json::Value>(&result).map(|v|v["readable"]==v["total"]&&v["total"]==70).unwrap_or(false);
 std::process::exit(if ok{0}else{1});
}
#[tauri::command]
fn wizard_smoke_result(result:String)->Result<bool,String>{
 let Ok(out)=std::env::var("RALLYLAB_WIZARD_SMOKE_OUT") else {return Ok(false)};
 std::fs::write(&out,&result).map_err(|e|e.to_string())?;
 println!("{result}");
 let ok=serde_json::from_str::<serde_json::Value>(&result).map(|v|v["ok"]==true).unwrap_or(false);
 std::process::exit(if ok{0}else{1});
}
#[tauri::command]
fn video_frame_cache_status(app:tauri::AppHandle)->Result<FrameCacheStatus,String>{cache_status(&app)}
#[tauri::command]
fn clear_video_frame_cache(app:tauri::AppHandle)->Result<FrameCacheStatus,String>{
 // Also removes legacy whole-video proxies created by older versions.
 for dir in [frame_cache_dir(&app)?,legacy_proxy_dir(&app)?]{if dir.exists(){std::fs::remove_dir_all(&dir).map_err(|e|e.to_string())?;}}
 cache_status(&app)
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
async fn run_person_proposals(start:f64,end:f64,step:f64,project_offset_seconds:f64,video_name:Option<String>,video_size:Option<u64>,app:tauri::AppHandle,state:tauri::State<'_,JobState>)->Result<Option<serde_json::Value>,String>{
 if state.running.compare_exchange(false,true,Ordering::SeqCst,Ordering::SeqCst).is_err(){return Err("Job already running".into());}
 let guard=RunningGuard(state.running.clone());let cancel=state.cancel.clone();cancel.store(false,Ordering::SeqCst);
 let model=ready_model(&app,"rfdetr-nano-quantized")?;
 let job_state=JobState{running:state.running.clone(),cancel:state.cancel.clone(),video:state.video.clone()};
 tauri::async_runtime::spawn_blocking(move||{
  let _guard=guard;
  let Some(video)=pick_video(&job_state,video_name,video_size) else {return Ok(None)};
  rallylab_engine::ort_models::run_person(&video,&model,start,end,step,0.3,rallylab_engine::ort_models::TimeReference::new(project_offset_seconds).map_err(|e|e.to_string())?,&cancel,
   |p|{let _=app.emit("job-progress",p);}).map(Some).map_err(|e|format!("{e:#}"))
 }).await.map_err(|e|e.to_string())?
}
#[tauri::command]
async fn run_ball_trajectory(start:f64,end:f64,project_offset_seconds:f64,net_x:Option<f64>,net_top_y:Option<f64>,video_name:Option<String>,video_size:Option<u64>,app:tauri::AppHandle,state:tauri::State<'_,JobState>)->Result<Option<serde_json::Value>,String>{
 if state.running.compare_exchange(false,true,Ordering::SeqCst,Ordering::SeqCst).is_err(){return Err("Job already running".into());}
 let guard=RunningGuard(state.running.clone());let cancel=state.cancel.clone();cancel.store(false,Ordering::SeqCst);
 let model=ready_model(&app,"vballnet-gridv3")?;
 let job_state=JobState{running:state.running.clone(),cancel:state.cancel.clone(),video:state.video.clone()};
 tauri::async_runtime::spawn_blocking(move||{
  let _guard=guard;
  let Some(video)=pick_video(&job_state,video_name,video_size) else {return Ok(None)};
  let net=match(net_x,net_top_y){(Some(x),Some(top_y))=>Some(rallylab_engine::ball_grid::NetLine{x:x as f32,top_y:top_y as f32}),_=>None};
  rallylab_engine::ort_models::run_ball(&video,&model,start,end,net,rallylab_engine::ort_models::TimeReference::new(project_offset_seconds).map_err(|e|e.to_string())?,&cancel,
   |p|{let _=app.emit("job-progress",p);}).map(Some).map_err(|e|format!("{e:#}"))
 }).await.map_err(|e|e.to_string())?
}
fn ort_library_name() -> &'static str {
    if cfg!(windows) { "ort/onnxruntime.dll" }
    else if cfg!(target_os = "macos") { "ort/libonnxruntime.dylib" }
    else { "ort/libonnxruntime.so.1" }
}
fn init_bundled_runtime(app:&tauri::AppHandle)->Result<std::path::PathBuf,String>{
    if let Some(lib)=rallylab_engine::ort_models::runtime_library(){return Ok(lib);}
    let path=app.path().resolve(ort_library_name(),tauri::path::BaseDirectory::Resource).map_err(|e|e.to_string())?;
    #[cfg(debug_assertions)]
    let path=if path.is_file(){path}else{std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("resources").join(ort_library_name())};
    rallylab_engine::ort_models::init_runtime(&path).map_err(|e|format!("{e:#}"))?;
    Ok(path)
}
/// Installed-app smoke test: `rallylab --smoke-test VIDEO OUT.json`.
/// Exercises the real installed paths: bundled ONNX Runtime resource,
/// app-data model cache with first-start download + SHA verification,
/// RF-DETR person proposals and VballNet ball trajectory on VIDEO
/// (project time = file time, offset 0; person 65-67 s step 1,
/// ball 60-70 s). Writes a JSON summary and exits 0/1. No file dialogs.
fn smoke_test(app:&tauri::AppHandle,video:&std::path::Path,out:&std::path::Path)->Result<serde_json::Value,String>{
    let started=std::time::Instant::now();
    let ort=init_bundled_runtime(app)?;
    let cache=model_cache(app)?;let list=specs(app)?;
    let cancel=std::sync::atomic::AtomicBool::new(false);
    let statuses=rallylab_engine::models::ensure_models(&cache,&list,&cancel,|_|{},
        |spec,progress,cancel|rallylab_engine::models::fetch_https(spec,progress,cancel));
    for st in &statuses{ if st.state!="ready" { return Err(format!("Model {} not ready: {:?}",st.id,st.error)); } }
    let person_model=ready_model(app,"rfdetr-nano-quantized")?;
    let ball_model=ready_model(app,"vballnet-gridv3")?;
    let reference=rallylab_engine::ort_models::TimeReference::new(0.).map_err(|e|e.to_string())?;
    let person=rallylab_engine::ort_models::run_person(video,&person_model,65.,67.,1.,0.3,reference,&cancel,|_|{}).map_err(|e|format!("{e:#}"))?;
    let ball=rallylab_engine::ort_models::run_ball(video,&ball_model,60.,70.,None,reference,&cancel,|_|{}).map_err(|e|format!("{e:#}"))?;
    let summary=serde_json::json!({
        "schema":"rallylab-smoke-test/1","ok":true,
        "ort_library":ort.display().to_string(),
        "ffmpeg_available":available("ffmpeg"),"ffprobe_available":available("ffprobe"),
        "model_cache":cache.display().to_string(),
        "models":statuses.iter().map(|st|serde_json::json!({"id":st.id,"state":st.state,"path":st.path})).collect::<Vec<_>>(),
        "person_frames":person["frames"].as_array().map(|f|f.iter().map(|fr|fr["people"].as_array().map(|p|p.len()).unwrap_or(0)).collect::<Vec<_>>()),
        "ball_observed":ball["filtered_kept"],"ball_estimated":ball["filtered_estimated"],"ball_bridged":ball["bridged_estimated"],"ball_frames":ball["frames"],
        "elapsed_seconds":started.elapsed().as_secs_f64(),
    });
    std::fs::write(out,serde_json::to_string_pretty(&summary).unwrap()).map_err(|e|e.to_string())?;
    Ok(summary)
}

fn main() {
    let args:Vec<String>=std::env::args().skip(1).collect();
    tauri::Builder::default()
        .setup(move |app| {
            if args.first().map(|a|a.as_str())==Some("--smoke-test") {
                let (Some(video),Some(out))=(args.get(1),args.get(2)) else {
                    eprintln!("Usage: rallylab --smoke-test VIDEO OUT.json"); std::process::exit(2);
                };
                match smoke_test(app.handle(),std::path::Path::new(video),std::path::Path::new(out)) {
                    Ok(summary)=>{ println!("{}",serde_json::to_string_pretty(&summary).unwrap()); std::process::exit(0); }
                    Err(e)=>{ eprintln!("smoke test failed: {e}"); std::process::exit(1); }
                }
            }
            if args.first().map(|a|a.as_str())==Some("--wizard-smoke") {
                // Real wizard proof (Linux WebKitGTK): remember VIDEO,
                // dispatch the same VideoSource the native dialog returns,
                // then drive Fotogramma -> Campo in the actual wizard DOM
                // and report suggestions, court proposal and photo pixels.
                let (Some(video),Some(out))=(args.get(1).cloned(),args.get(2).cloned()) else {
                    eprintln!("Usage: rallylab --wizard-smoke VIDEO OUT.json"); std::process::exit(2);
                };
                // The wizard path runs RF-DETR in the person step, so
                // the bundled ONNX Runtime must be initialised here too:
                // this branch returns before the normal startup init.
                if let Err(e)=init_bundled_runtime(app.handle()) { eprintln!("wizard smoke ONNX Runtime: {e}"); std::process::exit(1); }
                std::env::set_var("RALLYLAB_WIZARD_SMOKE_OUT",&out);
                let handle=app.handle().clone();
                std::thread::spawn(move||{
                    let video=std::path::PathBuf::from(video);
                    let source=match video_source(&handle,&video){Ok(s)=>s,Err(e)=>{eprintln!("wizard smoke probe failed: {e}");std::process::exit(1);}};
                    if let Ok(mut slot)=handle.state::<JobState>().video.lock(){*slot=Some(video);}
                    let source_json=serde_json::to_string(&source).unwrap();
                    std::thread::sleep(std::time::Duration::from_millis(1500));
                    let Some(window)=handle.get_webview_window("main") else { eprintln!("wizard smoke: no main window"); std::process::exit(1); };
                    let js=format!(r#"(async()=>{{
                      if(location.pathname.endsWith('tracking.html')){{location.replace('./');return;}}
                      if(window.__wizardSmokeStarted)return; window.__wizardSmokeStarted=true;
                      const sleep=ms=>new Promise(r=>setTimeout(r,ms));window.__smokeErrors=[];window.addEventListener('error',e=>window.__smokeErrors.push(String(e.message||e.error?.stack||e)));window.addEventListener('unhandledrejection',e=>window.__smokeErrors.push('rejection:'+String(e.reason?.stack||e.reason)));
                      const source={source_json};
                      // Home screen first: three choices, wizard hidden,
                      // no job feedback (no elaboration before choice).
                      const homeScreen={{entry:location.pathname,step:document.getElementById('workflowRoot')?.dataset.step,
                        screenHidden:document.getElementById('wfHomeScreen')?.hidden,
                        sourceHidden:document.getElementById('wfSource')?.hidden,
                        workspaceHidden:document.getElementById('wfWorkspace')?.hidden,
                        feedbackHidden:document.getElementById('wfJobFeedback')?.hidden,
                        choices:['wfHomeNew','wfHomeOpen','wfHomeContinue'].map(id=>document.getElementById(id)?.textContent||'')}};
                      try{{localStorage.clear();}}catch(e){{}}
                      try{{
                      window.dispatchEvent(new CustomEvent('rallylab:open-desktop-video',{{detail:source}}));
                      let suggestions=0,frameStatus='',jobDetail='';
                      for(let i=0;i<240;i++){{await sleep(500);
                        suggestions=document.querySelectorAll('#wfFrameSuggestions .frame-suggestion').length;
                        frameStatus=document.getElementById('wfFrameStatus')?.textContent||'';
                        jobDetail=document.getElementById('wfJobDetail')?.textContent||'';
                        if(suggestions>0)break;
                        if(/non riuscita|insecure/i.test(frameStatus+jobDetail))break;
                        if(i>0&&i%20===0&&!frameStatus)window.dispatchEvent(new CustomEvent('rallylab:open-desktop-video',{{detail:source}}));
                      }}
                      let court='',photoReadable=false,photoNonBlack=0,photoError='',nextDisabled=null,personLayout=null,orientationUi=null;
                      if(suggestions>0){{
                        document.querySelector('#wfFrameSuggestions .frame-suggestion')?.click();
                        for(let i=0;i<240;i++){{await sleep(500);
                          if(!document.getElementById('wfNext')?.disabled)break;
                        }}
                        document.getElementById('wfNext')?.click();
                        for(let i=0;i<240;i++){{await sleep(500);
                          court=document.getElementById('wfCourtProposal')?.textContent||'';
                          if(/Campo rilevato|non avviato|non riuscito/i.test(court))break;
                        }}
                        orientationUi={{cameraView:document.getElementById('wfCameraView')?.value||'',
                          teamAHalf:document.getElementById('wfTeamAHalf')?.value||'',
                          proposal:document.getElementById('wfOrientationProposal')?.textContent||'',message:document.getElementById('wfMessage')?.textContent||'',jobStage:document.getElementById('wfJobStage')?.textContent||'',jobDetail:document.getElementById('wfJobDetail')?.textContent||'',photoTime:document.getElementById('wfPhotoTime')?.textContent||'',errors:window.__smokeErrors||[],
                          phases:[...document.querySelectorAll('.phases li')].map(li=>li.textContent)}};
                        nextDisabled=document.getElementById('wfNext')?.disabled;
                        try{{const photo=document.getElementById('wfPhoto');const ctx=photo.getContext('2d');
                          const d=ctx.getImageData(0,0,photo.width,photo.height).data;photoReadable=true;
                          for(let i=0;i<d.length;i+=16)if(d[i]+d[i+1]+d[i+2]>60)photoNonBlack++;
                        }}catch(e){{photoError=String(e&&e.message||e);}}
                        // Continue into the real person review and measure the
                        // shown window: photo | map | panel, no page scroll,
                        // actions visible, list is the only scroller.
                        if(!nextDisabled){{
                          document.getElementById('wfNext')?.click();
                          for(let i=0;i<120;i++){{await sleep(500);
                            if(document.getElementById('workflowRoot')?.dataset.step==='person')break;
                          }}
                          // Wait for the automatic RF-DETR proposals to
                          // finish: the shown state includes the done
                          // job feedback and the full detections list.
                          for(let i=0;i<240;i++){{await sleep(500);
                            const done=document.getElementById('wfJobFeedback')?.dataset.state==='done';
                            const buttons=document.getElementById('wfPeople')?.children.length??0;
                            if(done&&buttons>0)break;
                          }}
                          await sleep(600);
                          const rect=id=>{{const r=document.getElementById(id)?.getBoundingClientRect();return r?{{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom}}:null;}};
                          const photo=rect('wfPhotoPanel'),map=rect('wfMapPanel'),task=rect('wfTask'),actions=rect('wfSaveNextPerson'),list=document.getElementById('wfPeople');
                          const surface=rect('wfPhotoSurface'),canvasRect=rect('wfPhoto'),mapSurface=rect('wfMapSurface');
                          const canvas=document.getElementById('wfPhoto');
                          const scale=canvasRect&&canvas?Math.min(canvasRect.width/canvas.width,canvasRect.height/canvas.height):0;
                          const displayed=canvas?{{width:canvas.width*scale,height:canvas.height*scale}}:null;
                          const taskEl=document.getElementById('wfTask');
                          const sections=[...taskEl.querySelectorAll(':scope > section:not([hidden])')].map(el=>{{const r=el.getBoundingClientRect();return {{id:el.id,y:r.y,bottom:r.bottom,height:r.height}};}});
                          let overlaps=0;
                          for(let i=0;i<sections.length;i++)for(let j=i+1;j<sections.length;j++)
                            if(sections[i].y<sections[j].bottom-1&&sections[j].y<sections[i].bottom-1)overlaps++;
                          personLayout={{step:document.getElementById('workflowRoot')?.dataset.step,innerWidth,innerHeight,
                            scrollHeight:document.documentElement.scrollHeight,bodyOverflow:getComputedStyle(document.body).overflow,
                            photo,map,task,actions,surface,canvasRect,mapSurface,displayed,sections,overlaps,
                            taskClientHeight:taskEl.clientHeight,taskScrollHeight:taskEl.scrollHeight,
                            peopleButtons:list?.children.length??0,
                            listClientHeight:list?.clientHeight??null,listScrollHeight:list?.scrollHeight??null,
                            listOverflow:list?getComputedStyle(list).overflowY:null,
                            canvasAspect:canvas?canvas.width/canvas.height:null,
                            personInfo:document.getElementById('wfPersonInfo')?.textContent||'',
                            allDetections:document.getElementById('wfAllDetections')?.textContent||'',
                            panels:['wfPanelParticipation','wfPanelIdentity','wfPanelPosition'].map(id=>!!document.getElementById(id)),
                            participationButtons:['wfPartAthlete','wfPartNon','wfPartUndetermined'].map(id=>document.getElementById(id)?.textContent||''),
                            progress:document.getElementById('wfPersonProgress')?.textContent||'',
                            mapNames:document.getElementById('wfMapNames')?.textContent||'',mapRotation:document.getElementById('wfMap')?.dataset.mapRotation||'',mapWidthM:document.getElementById('wfMap')?.dataset.mapWidthM||'',mapHeightM:document.getElementById('wfMap')?.dataset.mapHeightM||'',mapCorners:document.getElementById('wfMap')?.dataset.mapCorners||''}};
                          personLayout.ok=personLayout.step==='person'&&photo&&map&&task&&actions&&surface&&displayed&&
                            photo.right<=map.x+1&&map.right<=task.x+1&&
                            photo.bottom<=innerHeight+1&&map.bottom<=innerHeight+1&&task.bottom<=innerHeight+1&&
                            actions.bottom<=innerHeight+1&&actions.y>=0&&
                            personLayout.scrollHeight<=innerHeight+1&&
                            surface.height>=photo.height-60&&surface.width>=photo.width-2&&
                            displayed.width>=photo.width*0.92&&displayed.height>=surface.height*0.92&&
                            overlaps===0&&(orientationUi?.cameraView!=='side'||(personLayout.mapWidthM==='24'&&personLayout.mapHeightM==='15'&&map.width>map.height))&&personLayout.peopleButtons>0&&/Tutte le rilevazioni \(\d+\)/.test(personLayout.allDetections)&&personLayout.panels.every(Boolean)&&personLayout.participationButtons.join(' ').includes('Non partecipa al gioco');
                        }}
                      }}
                      // Unified person wizard interaction in the real
                      // WebView: select a detection, save only unknown
                      // team + detection note (no jersey/identity),
                      // navigate previous/skip, check crop strip and
                      // link decisions, then Controlla tutto must show
                      // the very same scheda (no second interface).
                      let personWizard=null;
                      if(personLayout?.ok){{ try{{
                        document.getElementById('wfAllDetections')?.click();await sleep(400);
                        const detPanel=document.getElementById('wfDetectionsPanel');
                        const detRect=detPanel?.getBoundingClientRect();
                        const detectionsPanel={{hidden:detPanel?.hidden,width:detRect?.width,height:detRect?.height,
                          buttons:document.querySelectorAll('#wfPeople button').length,
                          firstButtonHeight:document.querySelector('#wfPeople button')?.getBoundingClientRect().height}};
                        const r1=[...document.querySelectorAll('#wfPeople button')].find(b=>b.textContent.startsWith('R1'));
                        (r1||document.querySelector('#wfPeople button'))?.click();await sleep(400);
                        const selectedBefore=document.getElementById('wfSelectedPerson')?.textContent||'';
                        document.getElementById('wfTeamUnknown')?.click();
                        const jersey=document.getElementById('wfJersey');if(jersey){{jersey.value='';jersey.dispatchEvent(new Event('input',{{bubbles:true}}));}}
                        const note=document.getElementById('wfDetectionNote');if(note){{note.value='smoke: nota rilevazione';note.dispatchEvent(new Event('input',{{bubbles:true}}));}}
                        document.getElementById('wfSaveNextPerson')?.click();await sleep(500);
                        const saveMessage=document.getElementById('wfMessage')?.textContent||'';
                        const zoomAfterSave=document.getElementById('wfZoom')?.textContent||'';
                        const selectedAfterSave=document.getElementById('wfSelectedPerson')?.textContent||'';
                        document.getElementById('wfPrevPerson')?.click();await sleep(400);
                        const backTo=document.getElementById('wfSelectedPerson')?.textContent||'';
                        const noteBack=document.getElementById('wfDetectionNote')?.value||'';
                        document.getElementById('wfSkipPerson')?.click();await sleep(400);
                        const crops=document.getElementById('wfPersonCrops');
                        const cropStatus=document.getElementById('wfCropStatus')?.textContent||'';
                        const linkButtons=['wfLinkSame','wfLinkDifferent','wfLinkUndetermined'].map(id=>document.getElementById(id)?.textContent||'');
                        // Manual map rotation in the real WebView:
                        // four quarter turns return to the initial
                        // view, legend follows, reset restores the
                        // camera proposal. Footer must not cover the
                        // participation answers.
                        const mapEl=document.getElementById('wfMap');
                        const rotationStart=mapEl?.dataset.mapRotation||'';
                        const rotations=[rotationStart];
                        for(let i=0;i<4;i++){{document.getElementById('wfMapRotateCcw')?.click();await sleep(250);rotations.push(mapEl?.dataset.mapRotation||'');}}
                        const legendRotated=document.getElementById('wfMapNames')?.textContent||'';
                        document.getElementById('wfMapRotateCw')?.click();await sleep(250);
                        const rotationCw=mapEl?.dataset.mapRotation||'';
                        document.getElementById('wfMapRotateReset')?.click();await sleep(250);
                        const rotationReset=mapEl?.dataset.mapRotation||'';
                        const legendReset=document.getElementById('wfMapNames')?.textContent||'';
                        const photoLegend=document.getElementById('wfPhotoNames')?.textContent||'';
                        const scrollEl=document.querySelector('.person-scroll');
                        if(scrollEl)scrollEl.scrollTop=0;
                        await sleep(200);
                        const footerRect=document.querySelector('.person-footer')?.getBoundingClientRect();
                        const scrollRect=scrollEl?.getBoundingClientRect();
                        const answerRects=['wfPartAthlete','wfPartNon','wfPartUndetermined'].map(id=>document.getElementById(id)?.getBoundingClientRect());
                        const footerCoversAnswers=!!footerRect&&answerRects.some(r=>r&&r.bottom>footerRect.top+1&&r.y<footerRect.bottom-1);
                        const mapRotateRect=document.getElementById('wfMapRotate')?.getBoundingClientRect();
                        const mapSurfaceRect=document.getElementById('wfMapSurface')?.getBoundingClientRect();
                        const rotateOutsideCourt=!!mapRotateRect&&!!mapSurfaceRect&&mapRotateRect.bottom<=mapSurfaceRect.y+1;
                        const actionsRect=document.getElementById('wfSaveNextPerson')?.getBoundingClientRect();
                        // Distinct screens: finish every person in
                        // the chosen frame, completion summary, rally
                        // choice on the whole video, interval-only
                        // analysis, one touch at a time, summary.
                        for(let i=0;i<40;i++){{
                          if(document.getElementById('workflowRoot')?.dataset.step==='people_done')break;
                          const saveBtn=document.getElementById('wfSaveNextPerson');
                          if(saveBtn&&!saveBtn.disabled)saveBtn.click();
                          else document.getElementById('wfSkipPerson')?.click();
                          await sleep(350);
                        }}
                        const peopleDoneStep=document.getElementById('workflowRoot')?.dataset.step;
                        const peopleDoneSummary=document.getElementById('wfPeopleDoneSummary')?.textContent||'';
                        document.getElementById('wfPeopleDoneContinue')?.click();await sleep(700);
                        const rallyStep=document.getElementById('workflowRoot')?.dataset.step;
                        const rallyZoom=document.getElementById('wfZoom')?.textContent||'';
                        const rallyMapHidden=document.getElementById('wfMapPanel')?.hidden;
                        const startInput=document.getElementById('wfRallyStart'),endInput=document.getElementById('wfRallyEnd');
                        if(startInput){{startInput.value='60';startInput.dispatchEvent(new Event('input',{{bubbles:true}}));}}
                        if(endInput){{endInput.value='75';endInput.dispatchEvent(new Event('input',{{bubbles:true}}));}}
                        await sleep(300);
                        const rallyReadiness=(document.getElementById('wfRallyReadiness')?.textContent||'')+' | '+(document.getElementById('wfMessage')?.textContent||'');
                        document.getElementById('wfAnalyzeRally')?.click();
                        let touchesStep='';
                        for(let i=0;i<360;i++){{await sleep(500);
                          touchesStep=document.getElementById('workflowRoot')?.dataset.step||'';
                          if(touchesStep==='touches')break;
                        }}
                        await sleep(800);
                        const touchTitle=(document.getElementById('wfTouchTitle')?.textContent||'')+' | contact='+(document.getElementById('wfContactStatus')?.textContent||'')+' | job='+(document.getElementById('wfJobStage')?.textContent||'')+' '+(document.getElementById('wfJobDetail')?.textContent||'')+' | msg='+(document.getElementById('wfMessage')?.textContent||'');
                        const touchQuestion=document.getElementById('wfTouchQuestion')?.textContent||'';
                        const touchEvidence=document.getElementById('wfTouchEvidence')?.textContent||'';
                        const touchPhotoTime=document.getElementById('wfPhotoTime')?.textContent||'';
                        const touchRect=document.getElementById('wfTouchTask')?.getBoundingClientRect();
                        const touchPhotoRect=document.getElementById('wfPhotoPanel')?.getBoundingClientRect();
                        const decisions=[];
                        for(const id of ['wfTouchYes','wfTouchNo','wfTouchUndetermined']){{
                          if(document.getElementById('workflowRoot')?.dataset.step!=='touches')break;
                          document.getElementById(id)?.click();await sleep(250);
                          document.getElementById('wfTouchSaveNext')?.click();await sleep(700);
                          decisions.push(document.getElementById('workflowRoot')?.dataset.step||'');
                        }}
                        if(document.getElementById('workflowRoot')?.dataset.step==='touches'){{
                          document.getElementById('wfTouchOpenSummary')?.click();await sleep(700);
                        }}
                        const summaryStep=document.getElementById('workflowRoot')?.dataset.step;
                        const summaryRows=document.querySelectorAll('#wfContactRows tr').length;
                        const summaryStatus=document.getElementById('wfSummaryStatus')?.textContent||'';
                        const exportStatus=document.getElementById('wfExportStatus')?.textContent||'';
                        let savedContacts=0,savedDecisions=[];
                        try{{const saved=JSON.parse(localStorage.getItem('rallylab-tracking-workflow-v1')||'{{}}');
                          savedContacts=saved.analysis?.rally_review?.contacts?.length||0;
                          savedDecisions=(saved.analysis?.rally_review?.contacts||[]).slice(0,3).map(r=>r.review_state);
                        }}catch(e){{}}
                        // Home is non-destructive: Continue names the
                        // video, last save and step, and returns here.
                        document.getElementById('wfHome')?.click();await sleep(500);
                        const homeStep=document.getElementById('workflowRoot')?.dataset.step;
                        const homeContinueInfo=document.getElementById('wfHomeContinueInfo')?.textContent||'';
                        document.getElementById('wfHomeContinue')?.click();await sleep(600);
                        const backStep=document.getElementById('workflowRoot')?.dataset.step;
                        // Reopen the exported JSON (same video still
                        // selected), choose the rally again and analyse
                        // to the first touch to review.
                        let reopenStep='',reopenTouchesStep='',reopenTouchTitle='',reopenStatus='';
                        try{{
                          const savedWork=JSON.parse(localStorage.getItem('rallylab-tracking-workflow-v1')||'{{}}');
                          const exported=savedWork.analysis;
                          exported.review_wizard.workflow.phase='rally';
                          const jsonFile=new File([JSON.stringify(exported)],'rallylab-tracking.json',{{type:'application/json'}});
                          const transfer=new DataTransfer();transfer.items.add(jsonFile);
                          const importInput=document.getElementById('wfImport');
                          importInput.files=transfer.files;
                          importInput.dispatchEvent(new Event('change',{{bubbles:true}}));
                          await sleep(1000);
                          reopenStep=document.getElementById('workflowRoot')?.dataset.step||'';
                          document.getElementById('wfAnalyzeRally')?.click();
                          for(let i=0;i<120;i++){{await sleep(500);
                            reopenTouchesStep=document.getElementById('workflowRoot')?.dataset.step||'';
                            if(reopenTouchesStep==='touches')break;
                          }}
                          reopenTouchTitle=document.getElementById('wfTouchTitle')?.textContent||'';
                          reopenStatus=(document.getElementById('wfRallyJobStatus')?.dataset.state||'')+' '+(document.getElementById('wfRallyJobStatus')?.textContent||'');
                        }}catch(e){{reopenStatus='error '+String(e&&e.stack||e);}}
                        const rallyFlow={{peopleDoneStep,peopleDoneSummary,rallyStep,rallyZoom,rallyMapHidden,rallyReadiness,touchesStep,touchTitle,touchQuestion,touchEvidence,touchPhotoTime,homeStep,homeContinueInfo,backStep,reopenStep,reopenTouchesStep,reopenTouchTitle,reopenStatus,
                          touchTaskBottom:touchRect?.bottom,touchPhotoBottom:touchPhotoRect?.bottom,decisions,summaryStep,summaryRows,summaryStatus,exportStatus,savedContacts,savedDecisions,innerHeight}};
                        rallyFlow.ok=homeStep==='home'&&/ultimo salvataggio/.test(homeContinueInfo)&&/Riepilogo/.test(homeContinueInfo)&&backStep==='summary'&&reopenStep==='rally'&&reopenTouchesStep==='touches'&&/momenti da verificare/.test(reopenTouchTitle)&&/done/.test(reopenStatus)&&peopleDoneStep==='people_done'&&/Completato/.test(peopleDoneSummary)&&rallyStep==='rally'&&rallyMapHidden===true&&touchesStep==='touches'&&/momenti da verificare/.test(touchTitle)&&/che cosa è osservabile/i.test(touchQuestion)&&/Osservato/.test(touchEvidence)&&summaryStep==='summary'&&summaryRows>0&&savedContacts===summaryRows&&savedDecisions.join(',')==='confirmed,excluded,undetermined'&&touchRect.bottom<=innerHeight+1&&touchPhotoRect.bottom<=innerHeight+1;
                        const oldTrackInterface=!!document.getElementById('wfTrackConfirm');
                        personWizard={{zoomAfterSave,selectedAfterSave,rotations,rotationCw,rotationReset,legendRotated,legendReset,photoLegend,footerCoversAnswers,rotateOutsideCourt,footerTop:footerRect?.top,scrollBottom:scrollRect?.bottom,detectionsPanel,selectedBefore,saveMessage,backTo,noteBack,cropChildren:crops?.children.length??0,cropStatus,linkButtons,
                          actionsVisible:!!actionsRect&&actionsRect.bottom<=innerHeight+1&&actionsRect.y>=0,
                          scrollHeight:document.documentElement.scrollHeight,innerHeight,rallyFlow,oldTrackInterface,
                          photoTime:document.getElementById('wfPhotoTime')?.textContent||''}};
                        personWizard.ok=detectionsPanel.hidden===false&&detectionsPanel.width>=420&&detectionsPanel.firstButtonHeight>=36&&/Scheda salvata/.test(saveMessage)&&noteBack==='smoke: nota rilevazione'&&
                          linkButtons.join(' ').includes('Stessa persona')&&linkButtons.join(' ').includes('Persona diversa')&&
                          personWizard.actionsVisible&&rallyFlow.ok&&!oldTrackInterface&&rotations.length===5&&rotations[0]===rotations[4]&&new Set(rotations.slice(0,4)).size===4&&rotationReset===rotations[0]&&/proposta telecamera/.test(legendReset)&&/A ·/.test(photoLegend)&&!footerCoversAnswers&&rotateOutsideCourt&&parseFloat(zoomAfterSave)>1&&selectedAfterSave!==selectedBefore;
                      }}catch(e){{personWizard={{ok:false,error:String(e&&e.stack||e)}};}} }}
                      const ok=homeScreen.step==='home'&&homeScreen.screenHidden===false&&homeScreen.sourceHidden===true&&homeScreen.workspaceHidden===true&&homeScreen.feedbackHidden===true&&homeScreen.choices.join(' ').includes('Nuova analisi da video')&&homeScreen.choices.join(' ').includes('Apri lavoro JSON')&&homeScreen.choices.join(' ').includes('Continua')&&suggestions>0&&/Campo rilevato/.test(court)&&photoReadable&&photoNonBlack>100&&personLayout?.ok===true&&personWizard?.ok===true&&orientationUi?.phases?.length===8&&!orientationUi.phases.join(' ').includes('Identità')&&!!orientationUi.cameraView&&!!orientationUi.teamAHalf;
                      await window.__TAURI__.core.invoke('wizard_smoke_result',{{result:JSON.stringify({{ok,homeScreen,video:source.name,suggestions,frameStatus,jobDetail,court,nextDisabled,photoReadable,photoNonBlack,photoError,orientationUi,personLayout,personWizard}})}});
                      }}catch(e){{await window.__TAURI__.core.invoke('wizard_smoke_result',{{result:JSON.stringify({{ok:false,error:String(e&&e.stack||e),step:document.getElementById('workflowRoot')?.dataset.step,message:document.getElementById('wfMessage')?.textContent||''}})}});}}
                    }})()"#);
                    for attempt in 0..900 {
                        if attempt%10==0 { let _=window.eval(&js); }
                        std::thread::sleep(std::time::Duration::from_millis(500));
                        if std::path::Path::new(&out).exists() { return; }
                    }
                    eprintln!("wizard smoke timed out");std::process::exit(1);
                });
                return Ok(());
            }

            if args.first().map(|a|a.as_str())==Some("--json-rally-smoke") {
                // Saved-work proof: reopen a work JSON, reselect the
                // same video, choose a rally and analyse to the first
                // touch to review, checking annotations are preserved.
                // Usage: --json-rally-smoke VIDEO WORK.json OUT.json [START END]
                let (Some(video),Some(work),Some(out))=(args.get(1).cloned(),args.get(2).cloned(),args.get(3).cloned()) else {
                    eprintln!("Usage: rallylab --json-rally-smoke VIDEO WORK.json OUT.json [START END]"); std::process::exit(2);
                };
                let start=args.get(4).cloned().unwrap_or_else(||"60".into());
                let end=args.get(5).cloned().unwrap_or_else(||"75".into());
                if let Err(e)=init_bundled_runtime(app.handle()) { eprintln!("json rally smoke ONNX Runtime: {e}"); std::process::exit(1); }
                std::env::set_var("RALLYLAB_WIZARD_SMOKE_OUT",&out);
                let handle=app.handle().clone();
                std::thread::spawn(move||{
                    let video=std::path::PathBuf::from(video);
                    let source=match video_source(&handle,&video){Ok(s)=>s,Err(e)=>{eprintln!("json rally smoke probe failed: {e}");std::process::exit(1);}};
                    if let Ok(mut slot)=handle.state::<JobState>().video.lock(){*slot=Some(video);}
                    let work_text=match std::fs::read_to_string(&work){Ok(t)=>t,Err(e)=>{eprintln!("json rally smoke work read failed: {e}");std::process::exit(1);}};
                    let source_json=serde_json::to_string(&source).unwrap();
                    let work_json=serde_json::to_string(&work_text).unwrap();
                    std::thread::sleep(std::time::Duration::from_millis(1500));
                    let Some(window)=handle.get_webview_window("main") else { eprintln!("json rally smoke: no main window"); std::process::exit(1); };
                    let js=r##"(async()=>{
                      if(location.pathname.endsWith('tracking.html')){location.replace('./');return;}
                      if(window.__jsonRallySmokeStarted)return; window.__jsonRallySmokeStarted=true;
                      const sleep=ms=>new Promise(r=>setTimeout(r,ms));
                      window.__smokeErrors=[];window.addEventListener('error',e=>window.__smokeErrors.push(String(e.message||e.error?.stack||e)));window.addEventListener('unhandledrejection',e=>window.__smokeErrors.push('rejection:'+String(e.reason?.stack||e.reason)));
                      const source=__SOURCE__, workText=__WORK__, rallyStart=__START__, rallyEnd=__END__;
                      const step=()=>document.getElementById('workflowRoot')?.dataset.step||'';
                      const text=id=>document.getElementById(id)?.textContent||'';
                      const saved=()=>{try{return JSON.parse(localStorage.getItem('rallylab-tracking-workflow-v1')||'{}').analysis||null;}catch(e){return null;}};
                      const snapshot=a=>{if(!a)return null;const w=a.review_wizard?.workflow||{};const f=(w.frames||[]).find(x=>x.t===0)||(w.frames||[])[0];
                        return {phase:w.phase,time:w.time,selected:w.selected,frames:(w.frames||[]).map(x=>({t:x.t,people:x.people.length,nonPlayers:x.people.filter(p=>p.non_player).map(p=>p.id),calibration:!!x.calibration,calibrationPoints:x.calibration?.points||null})),
                        ballPoints:a.ball?.points?.length||0,ballObserved:a.ball?.observed,ballEstimated:a.ball?.estimated,ballComplete:!!a.ball?.complete,
                        corrections:(a.corrections||[]).length,correctionActions:(a.corrections||[]).map(c=>c.action),
                        personProposalFrames:a.person_proposals?.frames?.length||0,
                        contacts:(a.rally_review?.contacts||[]).map(c=>({t:c.t,state:c.review_state,team:c.team||'',jersey:c.jersey??null,action:c.action}))};};
                      const report={ok:false,errors:window.__smokeErrors,transitions:[]};
                      const note=label=>{report.transitions.push({label,step:step(),message:text('wfMessage'),rallyStatus:text('wfRallyJobStatus'),rallyState:document.getElementById('wfRallyJobStatus')?.dataset.state||'',jobStage:text('wfJobStage'),jobDetail:text('wfJobDetail'),nextDisabled:document.getElementById('wfNext')?.disabled,nextText:text('wfNext'),title:text('wfTitle'),photoTime:text('wfPhotoTime'),rallyTaskHidden:document.getElementById('wfRallyTask')?.hidden,ballTaskHidden:document.getElementById('wfBallTask')?.hidden});};
                      try{
                        for(let i=0;i<120;i++){if(typeof document.getElementById('wfImport')?.onchange==='function'&&step()==='home')break;await sleep(250);}
                        report.home={entry:location.pathname,step:step(),choices:['wfHomeNew','wfHomeOpen','wfHomeContinue'].map(id=>text(id))};
                        try{localStorage.clear();}catch(e){}
                        // 1. Open the saved work JSON (no video yet).
                        const file=new File([workText],'rallylab-detections-reviewed.json',{type:'application/json'});
                        const transfer=new DataTransfer();transfer.items.add(file);
                        const input=document.getElementById('wfImport');input.files=transfer.files;
                        input.dispatchEvent(new Event('change',{bubbles:true}));
                        for(let i=0;i<120;i++){await sleep(500);if(step()!=='home'&&saved())break;}
                        note('after-import');
                        report.afterImport={step:step(),message:text('wfMessage'),snapshot:snapshot(saved())};
                        // 2. Reselect the same video (same source the
                        // native dialog returns).
                        window.dispatchEvent(new CustomEvent('rallylab:open-desktop-video',{detail:source}));
                        for(let i=0;i<120;i++){await sleep(500);
                          if(step()==='ball'&&/già complete|Traiettorie già|Fatto/.test(text('wfBallInfo')+text('wfBallStatus')+text('wfJobStage')))break;
                          if(/non aperto|errore/i.test(text('wfMessage')))break;
                        }
                        note('after-video');
                        report.afterVideo={step:step(),message:text('wfMessage'),ballInfo:text('wfBallInfo'),ballStatus:text('wfBallStatus'),snapshot:snapshot(saved())};
                        // 3. Continue to rally choice, set interval.
                        // Continua enables when the still is ready:
                        // wait for it like a user would.
                        for(let i=0;i<120;i++){await sleep(500);if(!document.getElementById('wfNext')?.disabled)break;}
                        note('before-continue');
                        document.getElementById('wfNext')?.click();await sleep(800);note('rally-choice');
                        report.rallyChoice={step:step(),readiness:text('wfRallyReadiness')};
                        const si=document.getElementById('wfRallyStart'),ei=document.getElementById('wfRallyEnd');
                        si.value=String(rallyStart);si.dispatchEvent(new Event('input',{bubbles:true}));
                        ei.value=String(rallyEnd);ei.dispatchEvent(new Event('input',{bubbles:true}));
                        await sleep(400);
                        report.rallyChoice.readinessAfterTimes=text('wfRallyReadiness');
                        report.rallyChoice.start=si.value;report.rallyChoice.end=ei.value;
                        // 4. Analyse this rally only.
                        document.getElementById('wfAnalyzeRally')?.click();
                        let lastStatus='';
                        for(let i=0;i<720;i++){await sleep(500);
                          const st=(document.getElementById('wfRallyJobStatus')?.dataset.state||'')+' '+text('wfRallyJobStatus');
                          if(st!==lastStatus){lastStatus=st;note('analyse-poll');}
                          if(step()==='touches')break;
                          if(['error','cancelled'].includes(document.getElementById('wfRallyJobStatus')?.dataset.state))break;
                        }
                        await sleep(1000);note('after-analyse');
                        const a=saved();
                        report.afterAnalyse={step:step(),rallyStatus:text('wfRallyJobStatus'),rallyState:document.getElementById('wfRallyJobStatus')?.dataset.state||'',
                          touchTitle:text('wfTouchTitle'),touchProgress:text('wfTouchProgress'),touchQuestion:text('wfTouchQuestion'),
                          touchEvidence:text('wfTouchEvidence'),photoTime:text('wfPhotoTime'),message:text('wfMessage'),snapshot:snapshot(a)};
                        // Touch layout + zoom proof at the real window
                        // size: reserved head/scroll/footer, zoom bar
                        // outside the photo, zoom kept across frames and
                        // moments, each answer selectable and saved.
                        const rect=id=>{const r=document.getElementById(id).getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom,width:r.width,height:r.height};};
                        const cam=()=>saved()?.review_wizard?.workflow?.camera||{};
                        const head=document.querySelector('.touch-head').getBoundingClientRect();
                        const scroll=document.querySelector('.touch-scroll').getBoundingClientRect();
                        const footer=document.querySelector('.touch-footer').getBoundingClientRect();
                        const decisions=rect('wfTouchYes'),tools=rect('wfPhotoTools'),surface=rect('wfPhotoSurface');
                        const geometry={viewport:[innerWidth,innerHeight],
                          headAboveScroll:head.bottom<=scroll.top+1,scrollAboveFooter:scroll.bottom<=footer.top+1,
                          footerInViewport:footer.bottom<=innerHeight+1&&footer.top>=0,
                          decisionsVisible:decisions.top>=scroll.top-1&&decisions.bottom<=scroll.bottom+1&&decisions.bottom<=footer.top,
                          zoomBarOutsidePhoto:tools.bottom<=surface.top+1,
                          footerButtonsReachable:['wfTouchPrevious','wfTouchSkip','wfTouchSaveNext'].every(id=>{const r=rect(id);return r.top>=footer.top-1&&r.bottom<=innerHeight+1&&r.left>=0&&r.right<=innerWidth+1;})};
                        document.getElementById('wfZoomIn').click();document.getElementById('wfZoomIn').click();document.getElementById('wfZoomIn').click();
                        await sleep(300);
                        const zoomAfterButtons={...cam(),label:text('wfZoom')};
                        const photo=document.getElementById('wfPhoto'),pr=photo.getBoundingClientRect();
                        photo.dispatchEvent(new WheelEvent('wheel',{clientX:pr.left+pr.width/2,clientY:pr.top+pr.height/2,deltaY:-120,bubbles:true,cancelable:true}));
                        await sleep(400);
                        const zoomAfterWheel={...cam()};
                        const cx0=pr.left+pr.width/2,cy0=pr.top+pr.height/2;
                        for(const [type,x] of [['pointerdown',cx0],['pointermove',cx0-80],['pointerup',cx0-80]])
                          photo.dispatchEvent(new PointerEvent(type,{clientX:x,clientY:cy0,pointerId:7,button:0,bubbles:true,cancelable:true}));
                        await sleep(300);
                        const camAfterDrag={...cam()};
                        const timeBefore=text('wfPhotoTime');
                        document.getElementById('wfTouchNextFrame').click();
                        for(let i=0;i<40;i++){await sleep(250);if(text('wfPhotoTime')!==timeBefore)break;}
                        const timeAfterNext=text('wfPhotoTime'),camAfterNext={...cam()};
                        document.getElementById('wfTouchPrevFrame').click();
                        for(let i=0;i<40;i++){await sleep(250);if(text('wfPhotoTime')===timeBefore)break;}
                        const camAfterPrev={...cam()};
                        document.getElementById('wfToggleTouchPanel').click();await sleep(300);
                        const collapsed={taskDisplay:getComputedStyle(document.getElementById('wfTask')).display,toggleText:text('wfToggleTouchPanel'),photoWidth:rect('wfPhotoPanel').width};
                        document.getElementById('wfToggleTouchPanel').click();await sleep(300);
                        const reopened={taskDisplay:getComputedStyle(document.getElementById('wfTask')).display,toggleText:text('wfToggleTouchPanel')};
                        document.getElementById('wfFit').click();await sleep(200);
                        const zoomAfterFit={...cam()};
                        document.getElementById('wfZoomIn').click();document.getElementById('wfZoomIn').click();await sleep(200);
                        // Editable context before/after, beyond the rally:
                        const beforeInput=document.getElementById('wfTouchBefore'),afterInput=document.getElementById('wfTouchAfter');
                        const contextDefault=[beforeInput.value,afterInput.value];
                        beforeInput.value='5';beforeInput.dispatchEvent(new Event('input',{bubbles:true}));
                        afterInput.value='1';afterInput.dispatchEvent(new Event('input',{bubbles:true}));
                        document.getElementById('wfTouchPlay').click();await sleep(600);
                        const contextStatus=text('wfTouchStatus');
                        const contextSaved=saved()?.rally_review?.context||null;
                        document.getElementById('wfPlayPause').click();await sleep(300);
                        const answers=[];
                        for(const id of ['wfTouchYes','wfTouchNo','wfTouchUndetermined']){
                          const q=text('wfTouchQuestion');
                          document.getElementById(id).click();await sleep(200);
                          answers.push({id,pressed:document.getElementById(id).getAttribute('aria-pressed'),question:q,zoom:cam().zoom});
                          document.getElementById('wfTouchSaveNext').click();await sleep(1200);
                        }
                        const statesAfterAnswers=(saved()?.rally_review?.contacts||[]).map(c=>c.review_state);
                        report.touchLayout={geometry,contextDefault,contextStatus,contextSaved,zoomAfterButtons,zoomAfterWheel,camAfterDrag,timeBefore,timeAfterNext,camAfterNext,camAfterPrev,collapsed,reopened,zoomAfterFit,answers,statesAfterAnswers,
                          questionAfterAnswers:text('wfTouchQuestion'),
                          ok:Object.values(geometry).every(v=>v===true||Array.isArray(v))&&zoomAfterButtons.zoom===2.5&&/250%/.test(zoomAfterButtons.label)&&
                            zoomAfterWheel.zoom===3&&camAfterDrag.zoom===3&&camAfterDrag.cx!==zoomAfterWheel.cx&&
                            timeAfterNext!==timeBefore&&JSON.stringify(camAfterNext)===JSON.stringify(camAfterDrag)&&JSON.stringify(camAfterPrev)===JSON.stringify(camAfterDrag)&&
                            collapsed.taskDisplay==='none'&&reopened.taskDisplay!=='none'&&zoomAfterFit.zoom===1&&
                            answers.every(a=>a.pressed==='true'&&a.zoom===2)&&statesAfterAnswers.slice(0,3).join(',')==='confirmed,excluded,undetermined'&&contextDefault.join(',')==='3,3'&&/5 s prima, 1 s dopo/.test(contextStatus)&&contextSaved?.before===5&&contextSaved?.after===1};
                        note('touch-layout-zoom');
                        const before=JSON.parse(workText);
                        const bf=before.review_wizard.workflow.frames[0];
                        const af=a?.review_wizard?.workflow?.frames?.find(x=>x.t===0);
                        report.annotationsPreserved={
                          calibrationPointsEqual:JSON.stringify(af?.calibration?.points)===JSON.stringify(bf.calibration.points),
                          peopleEqual:JSON.stringify(af?.people)===JSON.stringify(bf.people),
                          ballPointsBefore:before.ball.points.length,ballPointsAfter:a?.ball?.points?.length||0,
                          ballObservedBefore:before.ball.observed,ballObservedAfter:a?.ball?.observed,
                          correctionsBefore:before.corrections.length,correctionsAfter:a?.corrections?.length||0,
                          originalCorrectionsKept:JSON.stringify((a?.corrections||[]).slice(0,before.corrections.length))===JSON.stringify(before.corrections)};
                        report.ok=report.home.step==='home'&&report.afterVideo.step==='ball'&&report.rallyChoice.step==='rally'&&
                          report.afterAnalyse.step==='touches'&&/momenti da verificare/.test(report.afterAnalyse.touchTitle)&&
                          /che cosa è osservabile/i.test(report.afterAnalyse.touchQuestion)&&
                          report.annotationsPreserved.calibrationPointsEqual&&report.annotationsPreserved.peopleEqual&&
                          report.annotationsPreserved.ballPointsAfter===report.annotationsPreserved.ballPointsBefore&&
                          report.annotationsPreserved.originalCorrectionsKept&&report.touchLayout?.ok===true&&report.errors.length===0;
                      }catch(e){report.error=String(e&&e.stack||e);report.step=step();report.message=text('wfMessage');}
                      await window.__TAURI__.core.invoke('wizard_smoke_result',{result:JSON.stringify(report)});
                    })()"##.replace("__SOURCE__",&source_json).replace("__WORK__",&work_json).replace("__START__",&start).replace("__END__",&end);
                    for attempt in 0..1500 {
                        if attempt%10==0 { let _=window.eval(&js); }
                        std::thread::sleep(std::time::Duration::from_millis(500));
                        if std::path::Path::new(&out).exists() { return; }
                    }
                    eprintln!("json rally smoke timed out");std::process::exit(1);
                });
                return Ok(());
            }
            if args.first().map(|a|a.as_str())==Some("--still-canvas-smoke") {
                // Real WebView proof (Linux WebKitGTK): native stills as
                // data URLs must stay readable on canvas. Extracts the
                // 61 frame-scan thumbnails plus 9 court-median stills,
                // draws each in the actual webview and reads pixels.
                let (Some(video),Some(out))=(args.get(1).cloned(),args.get(2).cloned()) else {
                    eprintln!("Usage: rallylab --still-canvas-smoke VIDEO OUT.json"); std::process::exit(2);
                };
                std::env::set_var("RALLYLAB_STILL_SMOKE_OUT",&out);
                let handle=app.handle().clone();
                std::thread::spawn(move||{
                    let video=std::path::PathBuf::from(video);
                    let mut urls=Vec::new();
                    for i in 0..61 { match extract_frame(&handle,&video,i as f64*2.0,320) { Ok(f)=>urls.push(f.data_url), Err(e)=>{ eprintln!("still smoke extract failed: {e}"); std::process::exit(1); } } }
                    for i in 0..9 { match extract_frame(&handle,&video,10.0+i as f64*30.0,320) { Ok(f)=>urls.push(f.data_url), Err(e)=>{ eprintln!("still smoke extract failed: {e}"); std::process::exit(1); } } }
                    std::thread::sleep(std::time::Duration::from_millis(1500));
                    let Some(window)=handle.get_webview_window("main") else { eprintln!("still smoke: no main window"); std::process::exit(1); };
                    let js=format!("document.title='eval-started';(async()=>{{const urls={};let ok=0,err='';for(const u of urls){{try{{const img=new Image();await new Promise((res,rej)=>{{img.onload=res;img.onerror=rej;img.src=u;}});const c=document.createElement('canvas');c.width=160;c.height=90;const x=c.getContext('2d');x.drawImage(img,0,0,160,90);const d=x.getImageData(0,0,160,90);if(d.data.length===160*90*4)ok++;}}catch(e){{err=String(e&&e.message||e);}}}}await window.__TAURI__.core.invoke('still_canvas_smoke_result',{{result:JSON.stringify({{total:urls.length,readable:ok,error:err}})}});}})()",serde_json::to_string(&urls).unwrap());
                    for attempt in 0..120 {
                        if attempt%10==0 { let _=window.eval(&js); }
                        std::thread::sleep(std::time::Duration::from_millis(500));
                        if std::path::Path::new(&out).exists() { return; }
                    }
                    eprintln!("still smoke timed out");std::process::exit(1);
                });
                return Ok(());
            }
            if let Err(e)=init_bundled_runtime(app.handle()) { eprintln!("ONNX Runtime: {e}"); }
            // First start downloads the models (SHA-verified, cached in
            // app-data) in the background; later starts reuse the cache.
            // The wizard ensure_models command remains as retry/status.
            let handle=app.handle().clone();
            std::thread::spawn(move||{
                let (Ok(cache),Ok(list))=(model_cache(&handle),specs(&handle)) else {return;};
                let cancel=std::sync::atomic::AtomicBool::new(false);
                let statuses=rallylab_engine::models::ensure_models(&cache,&list,&cancel,
                    |p|{let _=handle.emit("model-progress",p);},
                    |spec,progress,cancel|rallylab_engine::models::fetch_https(spec,progress,cancel));
                for st in &statuses{ if st.state!="ready" { eprintln!("Model {} not ready: {:?}",st.id,st.error); } }
            });
            Ok(())
        })
        .manage(JobState::default())
        .invoke_handler(tauri::generate_handler![engine_status, save_project, analyze_clip, cancel_analysis, models_status, ensure_models, install_model_file, run_person_proposals, run_ball_trajectory, pick_video_source, extract_video_frames, still_canvas_smoke_result, wizard_smoke_result, video_frame_cache_status, clear_video_frame_cache])
        .run(tauri::generate_context!())
        .expect("Cannot start RallyLab");
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn remembered_video_only_for_same_name_and_size() {
        let dir=std::env::temp_dir().join(format!("rallylab-remembered-{}",std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let video=dir.join("part-02.mp4");std::fs::write(&video,b"12345").unwrap();
        let state=JobState::default();
        *state.video.lock().unwrap()=Some(video.clone());
        assert_eq!(remembered_video(&state,Some("part-02.mp4"),Some(5)),Some(video));
        assert_eq!(remembered_video(&state,Some("other.mp4"),Some(5)),None);
        assert_eq!(remembered_video(&state,Some("part-02.mp4"),Some(6)),None);
        let _=std::fs::remove_dir_all(dir);
    }
    #[test]
    fn jpeg_data_url_is_same_origin_for_canvas() {
        let dir=std::env::temp_dir().join(format!("rallylab-dataurl-{}",std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let f=dir.join("still.jpg");std::fs::write(&f,[0xff,0xd8,0xff,0x00,0x01]).unwrap();
        assert_eq!(jpeg_data_url(&f).unwrap(),"data:image/jpeg;base64,/9j/AAE=");
        let _=std::fs::remove_dir_all(dir);
    }
    #[test]
    fn no_false_readiness() {
        let s = engine_status();
        assert!(!s.automatic_analysis_ready);
        assert!(s.trained_models_bundled);
        assert!(s.onnx_inference_implemented);
    }
}
