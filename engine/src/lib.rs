use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{fs, io::Read, path::PathBuf, process::{Child, Command, Stdio}, sync::atomic::{AtomicBool, Ordering}};
use tract_onnx::prelude::*;
pub mod ball_grid;
pub mod models;
#[cfg(feature="ort-ball")] pub mod ort_models;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Request { pub video: PathBuf, pub model: PathBuf, pub start: f64, pub end: f64, pub fps: f64, pub confidence: f32 }
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Detection { pub track_id: u32, pub bbox: [f32;4], pub confidence: f32, pub class_id: usize }
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Frame { pub t: f64, pub detections: Vec<Detection> }
#[derive(Debug, Serialize, Deserialize)]
pub struct Analysis { pub schema: String, pub video_name: String, pub video_size: u64, pub width: usize, pub height: usize, pub has_audio: bool, pub model_sha256: String, #[serde(default)] pub provenance: serde_json::Value, pub start: f64, pub end: f64, pub fps: f64, pub frames: Vec<Frame>, pub warnings: Vec<String> }
#[derive(Clone, Serialize)]
pub struct Progress { pub job: String, pub stage: String, pub frames: usize, pub total: usize, pub t: f64, pub fraction: f64 }
struct Decoder(Child);
impl Drop for Decoder { fn drop(&mut self) { let _=self.0.kill();let _=self.0.wait(); } }

pub fn iou(a:[f32;4],b:[f32;4])->f32 { let w=(a[2].min(b[2])-a[0].max(b[0])).max(0.);let h=(a[3].min(b[3])-a[1].max(b[1])).max(0.);let inter=w*h;let union=(a[2]-a[0])*(a[3]-a[1])+(b[2]-b[0])*(b[3]-b[1])-inter;if union>0. {inter/union}else{0.} }
pub fn nms(mut ds:Vec<Detection>)->Vec<Detection>{ds.sort_by(|a,b|b.confidence.total_cmp(&a.confidence));let mut out:Vec<Detection>=vec![];for d in ds {if out.iter().all(|x|x.class_id!=d.class_id||iou(x.bbox,d.bbox)<0.45){out.push(d);}}out}
#[derive(Default)]
pub struct Tracker { next:u32, active:Vec<(u32,[f32;4],usize,f64)> }
impl Tracker {pub fn update(&mut self,t:f64,ds:&mut [Detection]) {
 self.active.retain(|a|t-a.3<=0.6);let mut edges=vec![];
 for (di,d) in ds.iter().enumerate(){for (ai,a) in self.active.iter().enumerate(){if d.class_id==a.2 {let score=iou(d.bbox,a.1);if score>=0.25 {edges.push((score,di,ai));}}}}
 edges.sort_by(|a,b|b.0.total_cmp(&a.0));let mut used_d=vec![false;ds.len()];let mut used_a=vec![false;self.active.len()];
 for (_,di,ai) in edges {if !used_d[di]&&!used_a[ai]{ds[di].track_id=self.active[ai].0;self.active[ai]=(ds[di].track_id,ds[di].bbox,ds[di].class_id,t);used_d[di]=true;used_a[ai]=true;}}
 for (di,d) in ds.iter_mut().enumerate(){if !used_d[di]{self.next+=1;d.track_id=self.next;self.active.push((d.track_id,d.bbox,d.class_id,t));}}
}}
const W:usize=640;const H:usize=480;
// Multi-model manifest: each model declares its own tensor contract.
// YOLO fields (class_count/person_class/ball_class) exist only on
// yolo-detect entries; RF-DETR and VballNet entries carry their own
// contract fields and must never be padded with invented YOLO fields.
#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct YoloEntry { file:String, id:String, version:String, sha256:String, license:String, source:String, input:[usize;4], class_count:usize, person_class:usize, ball_class:Option<usize>, #[serde(default)] bundled:Option<bool>, #[serde(default)] model_card:Option<String>, #[serde(default)] upstream:Option<String>, #[serde(default)] opset:Option<u32>, #[serde(default)] output:Option<String>, #[serde(default)] preprocess:Option<String>, #[serde(default)] postprocess:Option<String>, #[serde(default)] validation:Option<String>, #[serde(default)] role:Option<String>, #[serde(default)] parity_fixture_sha256:Option<String>, #[serde(default)] parity_source:Option<String> }
type ModelEntry = YoloEntry;
#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct RfDetrEntry { file:String, id:String, version:String, sha256:String, license:String, source:String, input:[usize;4], outputs:Vec<String>, person_class_index:usize, score:String, threshold:f32, nms_iou:f32, bundled:bool, #[serde(default)] preprocess:Option<String>, #[serde(default)] postprocess:Option<String>, #[serde(default)] role:Option<String>, #[serde(default)] binary:Option<String>, #[serde(default)] validation:Option<String>, #[serde(default)] download_url:Option<String>, #[serde(default)] size_bytes:Option<u64> }
#[derive(Clone, Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct VballNetEntry { file:String, id:String, version:String, sha256:String, license:String, #[serde(default)] source:Option<String>, input:[usize;4], output:[usize;4], sequence_frames:usize, grid:[usize;2], planes:usize, bundled:bool, #[serde(default)] preprocess:Option<String>, #[serde(default)] postprocess:Option<String>, #[serde(default)] role:Option<String>, #[serde(default)] binary:Option<String>, #[serde(default)] validation:Option<String>, #[serde(default)] download_url:Option<String>, #[serde(default)] size_bytes:Option<u64> }
#[derive(Clone, Debug, Deserialize)]
#[serde(tag="contract", rename_all="kebab-case")]
enum ManifestEntry { YoloDetect(YoloEntry), RfDetr(RfDetrEntry), VballnetGrid(VballNetEntry) }
impl ManifestEntry {
 fn file(&self)->&str { match self { Self::YoloDetect(m)=>&m.file, Self::RfDetr(m)=>&m.file, Self::VballnetGrid(m)=>&m.file } }
 fn sha256(&self)->&str { match self { Self::YoloDetect(m)=>&m.sha256, Self::RfDetr(m)=>&m.sha256, Self::VballnetGrid(m)=>&m.sha256 } }
 fn contract_name(&self)->&str { match self { Self::YoloDetect(_)=>"yolo-detect", Self::RfDetr(_)=>"rf-detr", Self::VballnetGrid(_)=>"vballnet-grid" } }
}
#[derive(Deserialize)]struct Manifest { schema:String, models:Vec<ManifestEntry> }
#[derive(Deserialize)]struct LegacyManifest { schema:String, models:Vec<YoloEntry> }
fn parse_manifest(bytes:&[u8])->Result<Manifest> {
 // Legacy single-contract manifests (no `contract` field) are YOLO-only.
 if let Ok(manifest)=serde_json::from_slice::<Manifest>(bytes) { return Ok(manifest); }
 let legacy:LegacyManifest=serde_json::from_slice(bytes).context("Invalid model manifest")?;
 Ok(Manifest{schema:legacy.schema,models:legacy.models.into_iter().map(ManifestEntry::YoloDetect).collect()})
}
fn validate_entry(entry:&ManifestEntry)->Result<()> {
 let sha=entry.sha256();
 if sha.len()!=64||!sha.bytes().all(|b|b.is_ascii_hexdigit()) {bail!("Model checksum in manifest is not a SHA-256 hex digest");}
 match entry {
  ManifestEntry::YoloDetect(m)=>validate_contract(m,&m.sha256),
  ManifestEntry::RfDetr(m)=>{
   if m.id.is_empty()||m.version.is_empty()||m.source.is_empty()||m.license.is_empty() {bail!("RF-DETR provenance incomplete");}
   if m.input[0]!=1||m.input[1]!=3||m.input[2]==0||m.input[3]==0||m.outputs.len()!=2||m.score!="sigmoid"||!(0.<m.threshold&&m.threshold<1.)||!(0.<m.nms_iou&&m.nms_iou<1.) {bail!("Unsupported RF-DETR contract: RGB NCHW input, boxes+logits outputs, sigmoid person score required");}
   Ok(())
  }
  ManifestEntry::VballnetGrid(m)=>{
   if m.id.is_empty()||m.version.is_empty()||m.license.is_empty() {bail!("VballNet provenance incomplete");}
   if m.input[0]!=1||m.input[1]!=m.sequence_frames||m.sequence_frames==0||m.planes==0||m.output[0]!=1||m.output[1]!=m.sequence_frames*m.planes||m.output[2]!=m.grid[0]||m.output[3]!=m.grid[1] {bail!("Unsupported VballNet contract: grayscale sequence in, per-frame grid planes out required");}
   Ok(())
  }
 }
}
fn load_contract(model:&std::path::Path,hash:&str)->Result<(ModelEntry,String)> {
 let path=model.parent().context("Model parent missing")?.join("manifest.json");
 let bytes=fs::read(path).context("Each model directory needs manifest.json with version, provenance and tensor contract")?;
 let manifest=parse_manifest(&bytes)?;
 if manifest.schema!="rallylab-model-manifest/1" {bail!("Unsupported model manifest schema");}
 for entry in &manifest.models { validate_entry(entry)?; }
 let filename=model.file_name().unwrap_or_default().to_string_lossy();
 let entry=manifest.models.into_iter().find(|m|m.file()==filename).context("Model filename absent from manifest")?;
 if entry.sha256()!=hash {bail!("Model checksum differs from manifest");}
 match entry {
  ManifestEntry::YoloDetect(m)=>{validate_contract(&m,hash)?;Ok((m,format!("{:x}",Sha256::digest(&bytes))))}
  other=>bail!("Model contract {} is not yolo-detect; use its dedicated CLI tool instead of the YOLO engine",other.contract_name())
 }
}
fn validate_contract(m:&ModelEntry,hash:&str)->Result<()> {
 if m.sha256!=hash {bail!("Model checksum differs from manifest");}
 if m.id.is_empty()||m.version.is_empty()||m.source.is_empty()||m.license.is_empty() {bail!("Model provenance incomplete");}
 let [n,c,h,w]=m.input;
 if n!=1||c!=3||h<32||w<32||h>1920||w>1920||h%32!=0||w%32!=0||m.class_count==0||m.class_count>80||m.person_class>=m.class_count||m.ball_class.is_some_and(|b|b>=m.class_count||b==m.person_class){bail!("Unsupported model contract: RGB float32 NCHW static dimensions, 1..80 detection classes required");}Ok(())
}
// Static YOLO detect contract, no embedded NMS. Class IDs normalized to COCO 0/32.

pub fn parse_output(data:&[f32],shape:&[usize],confidence:f32,rw:usize,rh:usize)->Result<Vec<Detection>>{
 parse_output_contract(data,shape,confidence,rw,rh,W,H,80,0,Some(32))
}
fn parse_output_contract(data:&[f32],shape:&[usize],confidence:f32,rw:usize,rh:usize,w:usize,h:usize,classes:usize,person:usize,ball:Option<usize>)->Result<Vec<Detection>> {
 if shape.len()!=3||shape[0]!=1||shape[1]!=4+classes||shape[2]==0||data.len()!=(4+classes)*shape[2]{bail!("Unsupported output {shape:?}; expected YOLO detect [1,4+classes,N], no embedded NMS");}
 let n=shape[2];let mut ds=vec![];let ox=((w-rw)/2) as f32;let oy=((h-rh)/2) as f32;
 for i in 0..n {let best=(0..classes).map(|c|(c,data[(c+4)*n+i])).filter(|(_,s)|s.is_finite()).max_by(|a,b|a.1.total_cmp(&b.1));let Some((class_id,score))=best else {continue};if class_id!=person&&Some(class_id)!=ball||score<confidence||score>1. {continue;}
 let cx=data[i];let cy=data[n+i];let bw=data[2*n+i];let bh=data[3*n+i];if ![cx,cy,bw,bh].iter().all(|x|x.is_finite())||bw<=0.||bh<=0. {continue;}
 let b=[((cx-bw/2.-ox)/rw as f32).clamp(0.,1.),((cy-bh/2.-oy)/rh as f32).clamp(0.,1.),((cx+bw/2.-ox)/rw as f32).clamp(0.,1.),((cy+bh/2.-oy)/rh as f32).clamp(0.,1.)];if b[2]>b[0]&&b[3]>b[1]{ds.push(Detection{track_id:0,bbox:b,confidence:score,class_id:if class_id==person {0}else{32}});}
 }Ok(nms(ds))
}
pub fn run(req:&Request,cancel:&AtomicBool,mut progress:impl FnMut(Progress))->Result<Analysis>{
 if !req.start.is_finite()||!req.end.is_finite()||req.start<0.||req.end<=req.start||req.end-req.start>120. {bail!("Select a clip of 0-120 seconds with valid start/end");}
 if !req.fps.is_finite()||req.fps<1.||req.fps>30.||!req.confidence.is_finite()||req.confidence<=0.||req.confidence>=1. {bail!("FPS must be 1-30 and confidence between 0 and 1");}
 if !req.video.is_file()||!req.model.is_file(){bail!("Video or ONNX model missing");}
 let total=((req.end-req.start)*req.fps).ceil().max(1.) as usize;
 progress(Progress{job:"yolo".into(),stage:"preparing".into(),frames:0,total,t:req.start,fraction:0.});
 let probe=Command::new("ffprobe").args(["-v","error","-show_streams","-show_format","-of","json"]).arg(&req.video).output().context("Install ffprobe and add it to PATH")?;
 if !probe.status.success(){bail!("ffprobe failed: {}",String::from_utf8_lossy(&probe.stderr));}
 let meta:serde_json::Value=serde_json::from_slice(&probe.stdout)?;
 let streams=meta["streams"].as_array().context("No video streams")?;
 let v=streams.iter().find(|s|s["codec_type"]=="video").context("No video stream")?;
 let width=v["width"].as_u64().context("Missing width")? as usize;let height=v["height"].as_u64().context("Missing height")? as usize;
 if width==0||height==0 {bail!("Invalid video dimensions");}
 if let Some(duration)=meta["format"]["duration"].as_str().and_then(|v|v.parse::<f64>().ok()){if req.end>duration+0.001 {bail!("End exceeds video duration {duration}");}}
 progress(Progress{job:"yolo".into(),stage:"verifying".into(),frames:0,total,t:req.start,fraction:0.03});
 let bytes=fs::read(&req.model)?;let hash=format!("{:x}",Sha256::digest(&bytes));
 let (contract,manifest_hash)=load_contract(&req.model,&hash)?;let [_,_,h,w]=contract.input;
 let scale=(w as f64/width as f64).min(h as f64/height as f64);let rw=(width as f64*scale).round().clamp(1.,w as f64) as usize;let rh=(height as f64*scale).round().clamp(1.,h as f64) as usize;
 let model=tract_onnx::onnx().model_for_read(&mut std::io::Cursor::new(bytes)).context("Cannot load ONNX")?
  .with_input_fact(0,f32::fact([1,3,h,w]).into())?.into_optimized()?.into_runnable()?;
 if cancel.load(Ordering::Relaxed){bail!("Cancelled");}
 let filter=format!("fps={}:start_time=0,scale={rw}:{rh}",req.fps);
 let child=Command::new("ffmpeg").args(["-nostdin","-v","error","-noautorotate","-ss",&req.start.to_string(),"-i"]).arg(&req.video)
 .args(["-t",&(req.end-req.start).to_string(),"-map","0:v:0","-an","-sn","-vf",&filter,"-pix_fmt","rgb24","-f","rawvideo","pipe:1"]).stdout(Stdio::piped()).stderr(Stdio::inherit()).spawn().context("Install ffmpeg and add it to PATH")?;
 progress(Progress{job:"yolo".into(),stage:"decoding".into(),frames:0,total,t:req.start,fraction:0.07});
 let mut decoder=Decoder(child);let mut stdout=decoder.0.stdout.take().context("No decoder output")?;
 let mut rgb=vec![0u8;rw*rh*3];let mut frames=vec![];let mut tracker=Tracker::default();
 loop {
  if cancel.load(Ordering::Relaxed){bail!("Cancelled");}
  let mut count=0;while count<rgb.len(){let n=stdout.read(&mut rgb[count..])?;if n==0{break;}count+=n;}
  if count==0 {break;}if count!=rgb.len(){bail!("Decoder returned a truncated frame");}
  let t=req.start+frames.len() as f64/req.fps;if t>=req.end {break;}
  let mut input=vec![114f32/255.;3*w*h];let ox=(w-rw)/2;let oy=(h-rh)/2;
  for y in 0..rh {for x in 0..rw {for c in 0..3 {input[c*w*h+(y+oy)*w+x+ox]=rgb[(y*rw+x)*3+c] as f32/255.;}}}
  let tensor=Tensor::from_shape(&[1,3,h,w],&input)?;let result=model.run(tvec!(tensor.into()))?;
  if result.len()!=1{bail!("Model must have one detection output");}
  let view=result[0].to_plain_array_view::<f32>()?;let flat=view.as_slice().context("Non-contiguous ONNX output")?;
  let mut detections=parse_output_contract(flat,view.shape(),req.confidence,rw,rh,w,h,contract.class_count,contract.person_class,contract.ball_class)?;tracker.update(t,&mut detections);frames.push(Frame{t,detections});
  progress(Progress{job:"yolo".into(),stage:"inference".into(),frames:frames.len(),total,t,fraction:(0.1+0.85*((t-req.start)/(req.end-req.start))).clamp(0.,0.95)});
 }
 drop(stdout);if !decoder.0.wait()?.success(){bail!("ffmpeg decoding failed");}if frames.is_empty(){bail!("No frames decoded");}
 progress(Progress{job:"yolo".into(),stage:"done".into(),frames:frames.len(),total:frames.len(),t:req.end,fraction:1.});
 Ok(Analysis{schema:"rallylab-detections/1".into(),video_name:req.video.file_name().unwrap_or_default().to_string_lossy().into(),video_size:fs::metadata(&req.video)?.len(),width,height,has_audio:streams.iter().any(|s|s["codec_type"]=="audio"),provenance:serde_json::json!({"engine_version":env!("CARGO_PKG_VERSION"),"engine_source_sha256":format!("{:x}",Sha256::digest(include_bytes!("lib.rs"))),"engine_revision":option_env!("RALLYLAB_GIT_REVISION").unwrap_or("unrecorded"),"runtime":"tract-onnx 0.23.12 CPU","model_id":contract.id,"model_version":contract.version,"model_sha256":hash,"manifest_sha256":manifest_hash,"model_source":contract.source,"model_license":contract.license,"input":contract.input,"class_count":contract.class_count,"person_class":contract.person_class,"ball_class":contract.ball_class,"parameters":{"confidence":req.confidence,"nms_iou":0.45,"tracker_iou":0.25,"tracker_max_gap_seconds":0.6,"start":req.start,"end":req.end,"fps":req.fps},"preprocess":"RGB float32 NCHW /255; centered letterbox padding 114; integer rounding"}),model_sha256:hash,start:req.start,end:req.end,fps:req.fps,frames,warnings:vec!["COCO detections include spectators/referees; not twelve confirmed players.".into(),"IoU IDs are provisional and can switch after occlusion. No jersey recognition.".into(),"Generic sports-ball class is not a validated volleyball detector. No actions, contacts or 3D inferred.".into(),"Timestamps refer to resampled video frames, not exact contact times. Audio presence is inspected, not analyzed.".into()]})
}
#[cfg(test)]mod tests {
 use super::*;
 fn d(b:[f32;4],s:f32)->Detection{Detection{track_id:0,bbox:b,confidence:s,class_id:0}}
 #[test]fn single_class_contract_at_alternate_resolution(){let v=[320.,320.,320.,320.,0.9];let out=parse_output_contract(&v,&[1,5,1],0.3,640,640,640,640,1,0,None).unwrap();assert_eq!(out[0].bbox,[0.25,0.25,0.75,0.75]);assert_eq!(out[0].class_id,0);assert!(parse_output_contract(&v,&[1,5,1],0.3,640,640,640,640,80,0,Some(32)).is_err());}
 #[test]fn rejects_bad_hash_and_contract(){let m:ModelEntry=serde_json::from_value(serde_json::json!({"file":"test.onnx","id":"test","version":"1","sha256":"abc","license":"AGPL-3.0","source":"local","input":[1,3,640,640],"class_count":1,"person_class":0,"ball_class":null})).unwrap();assert!(validate_contract(&m,"abc").is_ok());assert!(validate_contract(&m,"different").is_err());let mut bad=m.clone();bad.input=[1,3,641,640];assert!(validate_contract(&bad,"abc").is_err());bad=m.clone();bad.ball_class=Some(0);assert!(validate_contract(&bad,"abc").is_err());}
 #[test]fn nms_removes_duplicates_not_distinct_people(){assert_eq!(nms(vec![d([0.,0.,0.4,0.8],0.9),d([0.01,0.,0.4,0.8],0.8),d([0.5,0.,0.9,0.8],0.7)]).len(),2);}
 #[test]fn tracker_preserves_id_only_for_recent_overlap(){let mut tr=Tracker::default();let mut a=vec![d([0.,0.,0.3,0.8],0.9)];tr.update(0.,&mut a);let first=a[0].track_id;tr.update(0.2,&mut a);assert_eq!(a[0].track_id,first);tr.update(2.,&mut a);assert_ne!(a[0].track_id,first);}
 #[test]fn rejects_wrong_model_contract(){assert!(parse_output(&[0.;84],&[1,1,84],0.3,640,360).is_err());}
 #[test]fn letterbox_maps_to_original_coordinates(){let mut v=vec![0.;84];v[0]=320.;v[1]=240.;v[2]=320.;v[3]=180.;v[4]=0.9;let out=parse_output(&v,&[1,84,1],0.3,640,360).unwrap();assert_eq!(out[0].bbox,[0.25,0.25,0.75,0.75]);}
 #[test]fn distributed_manifest_loads_all_contracts_and_bundled_yolo(){
  let root=std::path::Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap();
  let bytes=fs::read(root.join("models/manifest.json")).unwrap();
  let manifest=parse_manifest(&bytes).unwrap();
  assert_eq!(manifest.models.len(),3);
  let names:Vec<&str>=manifest.models.iter().map(|m|m.contract_name()).collect();
  assert_eq!(names,["yolo-detect","rf-detr","vballnet-grid"]);
  for entry in &manifest.models { validate_entry(entry).unwrap(); }
  let model=root.join("models/yolov8n.onnx");
  let hash=format!("{:x}",Sha256::digest(fs::read(&model).unwrap()));
  let (contract,_)=load_contract(&model,&hash).unwrap();
  assert_eq!(contract.class_count,80);
  // Non-YOLO entries are rejected by the YOLO engine by contract, not by
  // missing invented YOLO fields.
  for entry in &manifest.models[1..] {
   let path=root.join("models").join(entry.file());
   let err=load_contract(&path,entry.sha256()).unwrap_err().to_string();
   assert!(err.contains("not yolo-detect"),"{err}");
  }
 }
 #[test]fn legacy_yolo_manifest_without_contract_still_loads(){
  let bytes=br#"{"schema":"rallylab-model-manifest/1","models":[{"file":"m.onnx","id":"m","version":"1","sha256":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","license":"AGPL-3.0","source":"local","input":[1,3,640,640],"class_count":1,"person_class":0,"ball_class":null}]}"#;
  let manifest=parse_manifest(bytes).unwrap();
  assert_eq!(manifest.models[0].contract_name(),"yolo-detect");
 }
 #[test]fn invalid_clip_fails_before_model_access(){let req=Request{video:"missing".into(),model:"missing".into(),start:4.,end:2.,fps:5.,confidence:0.3};assert!(run(&req,&AtomicBool::new(false),|_|{}).unwrap_err().to_string().contains("clip"));}
}

/// Verify a declared reference tensor through the actual Rust runtime.
pub fn verify_model(path:&std::path::Path)->Result<serde_json::Value> {
 let bytes=fs::read(path)?;let hash=format!("{:x}",Sha256::digest(&bytes));let (contract,manifest_hash)=load_contract(path,&hash)?;
 let [_,_,h,w]=contract.input;
 let model=tract_onnx::onnx().model_for_read(&mut std::io::Cursor::new(bytes))?.with_input_fact(0,f32::fact(contract.input).into())?.into_optimized()?.into_runnable()?;
 let values:Vec<f32>=(0..3*h*w).map(|i|(i%251) as f32/250.).collect();
 let input=Tensor::from_shape(&contract.input,&values)?;
 let outputs=model.run(tvec!(input.into()))?;if outputs.len()!=1{bail!("Expected a single detection output");}
 let view=outputs[0].to_plain_array_view::<f32>()?;let flat=view.as_slice().context("Non-contiguous output")?;
 if view.shape().len()!=3||view.shape()[0]!=1||view.shape()[1]!=4+contract.class_count||view.shape()[2]==0{bail!("Wrong exported output shape");}
 let fixture=fs::read(path.parent().context("Model directory missing")?.join("parity-output.f32"))?;
 if contract.parity_fixture_sha256.as_deref()!=Some(&format!("{:x}",Sha256::digest(&fixture)))||contract.parity_source.as_deref().is_none_or(str::is_empty){bail!("Missing or mismatched parity fixture provenance in manifest");}
 if fixture.len()!=flat.len()*4{bail!("Parity fixture has wrong length");}
 let mut max_error=0f32;
 for (actual,chunk) in flat.iter().zip(fixture.chunks_exact(4)) {
  let expected=f32::from_le_bytes(chunk.try_into().unwrap());let error=(actual-expected).abs();
  if !actual.is_finite()||!expected.is_finite()||error>0.001+0.001*expected.abs(){bail!("Rust/reference parity failed: actual={actual}, expected={expected}");}
  max_error=max_error.max(error);
 }
 Ok(serde_json::json!({"verified":true,"reference_runtime":contract.parity_source,"model_id":contract.id,"model_version":contract.version,"model_sha256":hash,"manifest_sha256":manifest_hash,"output_shape":view.shape(),"maximum_absolute_error":max_error,"atol":0.001,"rtol":0.001,"runtime":"tract-onnx 0.23.12 CPU","engine_version":env!("CARGO_PKG_VERSION"),"engine_source_sha256":format!("{:x}",Sha256::digest(include_bytes!("lib.rs")))}))
}
pub mod person_rfdetr;
