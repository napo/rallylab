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

#[derive(Serialize)]
struct VideoProxy { name:String, size:u64, duration:f64, width:u32, height:u32, codec:String, format:String, proxy_path:String, cached:bool }
#[derive(Serialize,Clone)]
struct VideoProxyProgress { stage:String, fraction:Option<f64>, detail:String }
/// FFmpeg fallback for videos the WebView cannot decode. The native path
/// is remembered from the one expected file choice, so preparing the
/// proxy never opens a surprise second dialog. The original is untouched;
/// an existing proxy for the same name+size is reused. Cancelling leaves
/// the caller's current video and frame proposals untouched.
fn make_video_proxy(app:&tauri::AppHandle,cache:&std::path::Path,video:&std::path::Path,cancel:&AtomicBool)->Result<VideoProxy,String>{
  if !available("ffprobe")||!available("ffmpeg") {return Err("FFmpeg/FFprobe non trovati nel PATH: installali e riprova.".into());}
  let _=app.emit("video-proxy-progress",VideoProxyProgress{stage:"Leggo il video scelto…".into(),fraction:Some(0.02),detail:"Controllo codec e durata; il video attuale resta visibile.".into()});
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
  std::fs::create_dir_all(cache).map_err(|e|e.to_string())?;
  let stem=video.file_stem().map(|s|s.to_string_lossy().into_owned()).unwrap_or_else(||"video".into());
  let safe:String=stem.chars().map(|c|if c.is_alphanumeric()||c=='-'||c=='_'{c}else{'_'}).collect();
  let proxy=cache.join(format!("{safe}-{size}-proxy2.mp4"));
  let cached=proxy.is_file();
  if cached {
   let _=app.emit("video-proxy-progress",VideoProxyProgress{stage:"Copia riproducibile già pronta.".into(),fraction:Some(1.),detail:"La riuso dalla cache; nessuna conversione.".into()});
  } else {
   let tmp=cache.join(format!("{safe}-{size}-proxy2.part.mp4"));
   let _=std::fs::remove_file(&tmp);
   let mut child=Command::new("ffmpeg").args(["-nostdin","-y","-v","error","-progress","pipe:1","-i"]).arg(video)
    .args(["-map","0:v:0","-an","-vf","scale='min(1280,iw)':-2","-c:v","libx264","-profile:v","baseline","-level","3.1","-preset","veryfast","-crf","23","-pix_fmt","yuv420p","-movflags","+faststart"]).arg(&tmp)
    .stdout(std::process::Stdio::piped()).stderr(std::process::Stdio::piped()).spawn().map_err(|e|e.to_string())?;
   let mut stdout=child.stdout.take().ok_or("FFmpeg senza uscita di progresso")?;
   let app2=app.clone();
   let reader=std::thread::spawn(move||{
    use std::io::{BufRead,BufReader};
    for line in BufReader::new(&mut stdout).lines().map_while(Result::ok) {
     if let Some(value)=line.strip_prefix("out_time_ms=") {
      if let Ok(us)=value.trim().parse::<f64>() {
       let fraction=if duration>0.{Some((us/1_000_000./duration).clamp(0.,0.99))}else{None};
       let _=app2.emit("video-proxy-progress",VideoProxyProgress{stage:"Creo la copia H.264 riproducibile…".into(),fraction,detail:"Puoi annullare: video e fotogrammi attuali non vengono cancellati.".into()});
      }
     }
    }
   });
   loop {
    if cancel.load(Ordering::SeqCst) {let _=child.kill();let _=child.wait();let _=reader.join();let _=std::fs::remove_file(&tmp);return Err("Conversione annullata.".into());}
    match child.try_wait().map_err(|e|e.to_string())? {
     Some(status)=>{
      let _=reader.join();
      if !status.success() {
       let mut err=String::new();if let Some(mut stderr)=child.stderr.take(){use std::io::Read;let _=stderr.read_to_string(&mut err);}
       let _=std::fs::remove_file(&tmp);return Err(format!("FFmpeg non è riuscito a convertire ({codec}, {format}): {}",err.trim()));
      }
      break;
     }
     None=>std::thread::sleep(std::time::Duration::from_millis(100)),
    }
   }
   std::fs::rename(&tmp,&proxy).map_err(|e|e.to_string())?;
  }
  Ok(VideoProxy{name,size,duration,width,height,codec,format,proxy_path:proxy.display().to_string(),cached})
}
/// The one expected desktop file choice. Cancelling it changes nothing:
/// no proxy work starts and the wizard keeps its current video.
#[tauri::command]
async fn pick_and_prepare_video_proxy(app:tauri::AppHandle,state:tauri::State<'_,JobState>)->Result<Option<VideoProxy>,String>{
 let remembered=state.video.clone();let cancel=state.cancel.clone();cancel.store(false,Ordering::SeqCst);
 let cache=app.path().app_data_dir().map_err(|e|e.to_string())?.join("video-cache");
 tauri::async_runtime::spawn_blocking(move||{
  let Some(video)=rfd::FileDialog::new().add_filter("Video",&["mp4","mkv","mov","webm","avi","m4v","ts","mts"]).pick_file() else {return Ok(None)};
  let out=make_video_proxy(&app,&cache,&video,&cancel)?;
  if let Ok(mut slot)=remembered.lock(){*slot=Some(video);}
  Ok(Some(out))
 }).await.map_err(|e|e.to_string())?
}
/// Proxy from the remembered native path only: never opens a dialog.
/// Err("NATIVE_PATH_UNKNOWN") lets the wizard explain the state and show
/// an explicit retry button instead of surprising the user.
#[tauri::command]
async fn prepare_video_proxy(video_name:Option<String>,video_size:Option<u64>,app:tauri::AppHandle,state:tauri::State<'_,JobState>)->Result<VideoProxy,String>{
 let Some(video)=remembered_video(&state,video_name.as_deref(),video_size) else {return Err("NATIVE_PATH_UNKNOWN".into())};
 let cancel=state.cancel.clone();cancel.store(false,Ordering::SeqCst);
 let cache=app.path().app_data_dir().map_err(|e|e.to_string())?.join("video-cache");
 tauri::async_runtime::spawn_blocking(move||make_video_proxy(&app,&cache,&video,&cancel)).await.map_err(|e|e.to_string())?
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
        .invoke_handler(tauri::generate_handler![engine_status, save_project, analyze_clip, cancel_analysis, models_status, ensure_models, install_model_file, run_person_proposals, run_ball_trajectory, prepare_video_proxy, pick_and_prepare_video_proxy])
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
    fn no_false_readiness() {
        let s = engine_status();
        assert!(!s.automatic_analysis_ready);
        assert!(s.trained_models_bundled);
        assert!(s.onnx_inference_implemented);
    }
}
