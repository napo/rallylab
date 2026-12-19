use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{fs, io::Read, path::PathBuf, process::{Child, Command, Stdio}, sync::atomic::{AtomicBool, Ordering}};
use tract_onnx::prelude::*;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Request { pub video: PathBuf, pub model: PathBuf, pub start: f64, pub end: f64, pub fps: f64, pub confidence: f32 }
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Detection { pub track_id: u32, pub bbox: [f32;4], pub confidence: f32, pub class_id: usize }
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Frame { pub t: f64, pub detections: Vec<Detection> }
#[derive(Debug, Serialize, Deserialize)]
pub struct Analysis { pub schema: String, pub video_name: String, pub video_size: u64, pub width: usize, pub height: usize, pub has_audio: bool, pub model_sha256: String, pub start: f64, pub end: f64, pub fps: f64, pub frames: Vec<Frame>, pub warnings: Vec<String> }
#[derive(Clone, Serialize)]
pub struct Progress { pub frames: usize, pub t: f64, pub fraction: f64 }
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
// Supported contract: YOLOv8 detect, RGB float NCHW [1,3,480,640], output [1,84,N].
pub fn parse_output(data:&[f32],shape:&[usize],confidence:f32,rw:usize,rh:usize)->Result<Vec<Detection>>{
 if shape.len()!=3||shape[0]!=1||shape[1]!=84||shape[2]==0||data.len()!=84*shape[2]{bail!("Unsupported output {shape:?}; expected YOLOv8 COCO [1,84,N], no embedded NMS");}
 let n=shape[2];let mut ds=vec![];let ox=((W-rw)/2) as f32;let oy=((H-rh)/2) as f32;
 for i in 0..n {let best=(0..80).map(|c|(c,data[(c+4)*n+i])).filter(|(_,s)|s.is_finite()).max_by(|a,b|a.1.total_cmp(&b.1));let Some((class_id,score))=best else {continue};if ![0,32].contains(&class_id)||score<confidence||score>1. {continue;}
 let cx=data[i];let cy=data[n+i];let bw=data[2*n+i];let bh=data[3*n+i];if ![cx,cy,bw,bh].iter().all(|x|x.is_finite())||bw<=0.||bh<=0. {continue;}
 let b=[((cx-bw/2.-ox)/rw as f32).clamp(0.,1.),((cy-bh/2.-oy)/rh as f32).clamp(0.,1.),((cx+bw/2.-ox)/rw as f32).clamp(0.,1.),((cy+bh/2.-oy)/rh as f32).clamp(0.,1.)];if b[2]>b[0]&&b[3]>b[1]{ds.push(Detection{track_id:0,bbox:b,confidence:score,class_id});}
 }Ok(nms(ds))
}
pub fn run(req:&Request,cancel:&AtomicBool,mut progress:impl FnMut(Progress))->Result<Analysis>{
 if !req.start.is_finite()||!req.end.is_finite()||req.start<0.||req.end<=req.start||req.end-req.start>120. {bail!("Select a clip of 0-120 seconds with valid start/end");}
 if !req.fps.is_finite()||req.fps<1.||req.fps>30.||!req.confidence.is_finite()||req.confidence<=0.||req.confidence>=1. {bail!("FPS must be 1-30 and confidence between 0 and 1");}
 if !req.video.is_file()||!req.model.is_file(){bail!("Video or ONNX model missing");}
 let probe=Command::new("ffprobe").args(["-v","error","-show_streams","-show_format","-of","json"]).arg(&req.video).output().context("Install ffprobe and add it to PATH")?;
 if !probe.status.success(){bail!("ffprobe failed: {}",String::from_utf8_lossy(&probe.stderr));}
 let meta:serde_json::Value=serde_json::from_slice(&probe.stdout)?;
 let streams=meta["streams"].as_array().context("No video streams")?;
 let v=streams.iter().find(|s|s["codec_type"]=="video").context("No video stream")?;
 let width=v["width"].as_u64().context("Missing width")? as usize;let height=v["height"].as_u64().context("Missing height")? as usize;
 if width==0||height==0 {bail!("Invalid video dimensions");}
 if let Some(duration)=meta["format"]["duration"].as_str().and_then(|v|v.parse::<f64>().ok()){if req.end>duration+0.001 {bail!("End exceeds video duration {duration}");}}
 let scale=(W as f64/width as f64).min(H as f64/height as f64);let rw=(width as f64*scale).round().clamp(1.,W as f64) as usize;let rh=(height as f64*scale).round().clamp(1.,H as f64) as usize;
 let bytes=fs::read(&req.model)?;let hash=format!("{:x}",Sha256::digest(&bytes));
 let model=tract_onnx::onnx().model_for_read(&mut std::io::Cursor::new(bytes)).context("Cannot load ONNX")?
  .with_input_fact(0,f32::fact([1,3,H,W]).into())?.into_optimized()?.into_runnable()?;
 if cancel.load(Ordering::Relaxed){bail!("Cancelled");}
 let filter=format!("fps={}:start_time=0,scale={rw}:{rh}",req.fps);
 let child=Command::new("ffmpeg").args(["-nostdin","-v","error","-noautorotate","-ss",&req.start.to_string(),"-i"]).arg(&req.video)
 .args(["-t",&(req.end-req.start).to_string(),"-map","0:v:0","-an","-sn","-vf",&filter,"-pix_fmt","rgb24","-f","rawvideo","pipe:1"]).stdout(Stdio::piped()).stderr(Stdio::inherit()).spawn().context("Install ffmpeg and add it to PATH")?;
 let mut decoder=Decoder(child);let mut stdout=decoder.0.stdout.take().context("No decoder output")?;
 let mut rgb=vec![0u8;rw*rh*3];let mut frames=vec![];let mut tracker=Tracker::default();
 loop {
  if cancel.load(Ordering::Relaxed){bail!("Cancelled");}
  let mut count=0;while count<rgb.len(){let n=stdout.read(&mut rgb[count..])?;if n==0{break;}count+=n;}
  if count==0 {break;}if count!=rgb.len(){bail!("Decoder returned a truncated frame");}
  let t=req.start+frames.len() as f64/req.fps;if t>=req.end {break;}
  let mut input=vec![114f32/255.;3*W*H];let ox=(W-rw)/2;let oy=(H-rh)/2;
  for y in 0..rh {for x in 0..rw {for c in 0..3 {input[c*W*H+(y+oy)*W+x+ox]=rgb[(y*rw+x)*3+c] as f32/255.;}}}
  let tensor=Tensor::from_shape(&[1,3,H,W],&input)?;let result=model.run(tvec!(tensor.into()))?;
  if result.len()!=1{bail!("Model must have one detection output");}
  let view=result[0].to_plain_array_view::<f32>()?;let flat=view.as_slice().context("Non-contiguous ONNX output")?;
  let mut detections=parse_output(flat,view.shape(),req.confidence,rw,rh)?;tracker.update(t,&mut detections);frames.push(Frame{t,detections});
  progress(Progress{frames:frames.len(),t,fraction:((t-req.start)/(req.end-req.start)).clamp(0.,1.)});
 }
 drop(stdout);if !decoder.0.wait()?.success(){bail!("ffmpeg decoding failed");}if frames.is_empty(){bail!("No frames decoded");}
 Ok(Analysis{schema:"rallylab-detections/1".into(),video_name:req.video.file_name().unwrap_or_default().to_string_lossy().into(),video_size:fs::metadata(&req.video)?.len(),width,height,has_audio:streams.iter().any(|s|s["codec_type"]=="audio"),model_sha256:hash,start:req.start,end:req.end,fps:req.fps,frames,warnings:vec!["COCO detections include spectators/referees; not twelve confirmed players.".into(),"IoU IDs are provisional and can switch after occlusion. No jersey recognition.".into(),"Generic sports-ball class is not a validated volleyball detector. No actions, contacts or 3D inferred.".into(),"Timestamps refer to resampled video frames, not exact contact times. Audio presence is inspected, not analyzed.".into()]})
}
#[cfg(test)]mod tests {
 use super::*;
 fn d(b:[f32;4],s:f32)->Detection{Detection{track_id:0,bbox:b,confidence:s,class_id:0}}
 #[test]fn nms_removes_duplicates_not_distinct_people(){assert_eq!(nms(vec![d([0.,0.,0.4,0.8],0.9),d([0.01,0.,0.4,0.8],0.8),d([0.5,0.,0.9,0.8],0.7)]).len(),2);}
 #[test]fn tracker_preserves_id_only_for_recent_overlap(){let mut tr=Tracker::default();let mut a=vec![d([0.,0.,0.3,0.8],0.9)];tr.update(0.,&mut a);let first=a[0].track_id;tr.update(0.2,&mut a);assert_eq!(a[0].track_id,first);tr.update(2.,&mut a);assert_ne!(a[0].track_id,first);}
 #[test]fn rejects_wrong_model_contract(){assert!(parse_output(&[0.;84],&[1,1,84],0.3,640,360).is_err());}
 #[test]fn letterbox_maps_to_original_coordinates(){let mut v=vec![0.;84];v[0]=320.;v[1]=240.;v[2]=320.;v[3]=180.;v[4]=0.9;let out=parse_output(&v,&[1,84,1],0.3,640,360).unwrap();assert_eq!(out[0].bbox,[0.25,0.25,0.75,0.75]);}
 #[test]fn invalid_clip_fails_before_model_access(){let req=Request{video:"missing".into(),model:"missing".into(),start:4.,end:2.,fps:5.,confidence:0.3};assert!(run(&req,&AtomicBool::new(false),|_|{}).unwrap_err().to_string().contains("clip"));}
}
