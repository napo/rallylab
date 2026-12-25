use super::{Detection, iou};
use serde::{Deserialize,Serialize};

#[derive(Clone,Debug,Serialize,Deserialize)]
pub struct Candidate {pub anchor:usize,pub detection:Detection}
#[derive(Clone)]
struct Active {id:u32,bbox:[f32;4],class_id:usize,last_seen:f64,strong:Vec<(f64,[f32;4])>}
impl Active {
 fn observe_strong(&mut self,t:f64,b:[f32;4]){self.bbox=b;self.last_seen=t;self.strong.push((t,b));if self.strong.len()>2{self.strong.remove(0);}}
 fn predicted_foot(&self,t:f64)->(f32,f32){
  let (last_t,b)=self.strong[self.strong.len()-1];let mut foot=((b[0]+b[2])/2.,b[3]);
  if self.strong.len()==2{let (prev_t,p)=self.strong[0];let dt=(last_t-prev_t).max(1e-6);let ahead=((t-last_t)/dt).clamp(0.,2.) as f32;foot.0+=((b[0]+b[2]-p[0]-p[2])/2.)*ahead;foot.1+=(b[3]-p[3])*ahead;}
  foot
 }
}
#[derive(Default)]
pub struct TwoStage {next:u32,active:Vec<Active>}

fn compatible(a:&Active,c:&Candidate,t:f64)->bool{
 if c.detection.class_id!=0||a.class_id!=0||a.strong.len()<2{return false;}
 let (last_t,last)=a.strong[a.strong.len()-1];
 if t-last_t>0.6||t-a.last_seen>0.6{return false;}
 let b=c.detection.bbox;let w=last[2]-last[0];let h=last[3]-last[1];
 let wr=(b[2]-b[0])/w;let hr=(b[3]-b[1])/h;
 let (px,py)=a.predicted_foot(t);let cx=(b[0]+b[2])/2.;
 // Fixed conservative gates, not a local maximum-score search. Prediction
 // includes horizontal uncertainty for short direction changes; feet reject
 // the taller candidate on the person behind the libero.
 (0.5..=2.).contains(&wr)&&(0.5..=2.).contains(&hr)
  &&iou(a.bbox,b)>=0.25&&(cx-px).abs()<=1.25*w&&(b[3]-py).abs()<=0.25*h
}

fn gate_details(a:&Active,c:&Candidate,t:f64)->serde_json::Value{
 let (last_t,b)=a.strong[a.strong.len()-1];let w=b[2]-b[0];let h=b[3]-b[1];let d=c.detection.bbox;let p=a.predicted_foot(t);
 serde_json::json!({"track_id":a.id,"last_bbox":a.bbox,"last_strong_bbox":b,"strong_history_length":a.strong.len(),"seconds_since_strong":t-last_t,"seconds_since_seen":t-a.last_seen,"last_bbox_iou":iou(a.bbox,d),"width_ratio":(d[2]-d[0])/w,"height_ratio":(d[3]-d[1])/h,"predicted_foot":p,"foot_x_error_in_widths":((d[0]+d[2])/2.-p.0).abs()/w,"foot_y_error_in_heights":(d[3]-p.1).abs()/h,"compatible":compatible(a,c,t)})
}

impl TwoStage {
 pub fn update(&mut self,t:f64,high:&[Candidate],low:&[Candidate])->(Vec<Detection>,serde_json::Value){
  assert!(high.iter().all(|c|c.detection.confidence>=0.3));
  assert!(low.iter().all(|c|(0.05..0.3).contains(&c.detection.confidence)));
  self.active.retain(|a|t-a.last_seen<=0.6);
  let initial_count=self.active.len();let mut edges=vec![];
  for (di,d) in high.iter().enumerate(){for (ai,a) in self.active.iter().enumerate(){if d.detection.class_id==a.class_id{let s=iou(d.detection.bbox,a.bbox);if s>=0.25{edges.push((s,di,ai));}}}}
  edges.sort_by(|a,b|b.0.total_cmp(&a.0));
  let mut used_d=vec![false;high.len()];let mut used_a=vec![false;initial_count];
  let mut ds:Vec<Detection>=high.iter().map(|d|d.detection.clone()).collect();
  for (_,di,ai) in edges{if !used_d[di]&&!used_a[ai]{ds[di].track_id=self.active[ai].id;self.active[ai].observe_strong(t,ds[di].bbox);used_d[di]=true;used_a[ai]=true;}}
  let mut births=vec![];
  for (di,d) in ds.iter_mut().enumerate(){if !used_d[di]{
   // Only the unchanged strong threshold can ever allocate an ID.
   assert!(d.confidence>=0.3);self.next+=1;d.track_id=self.next;
   self.active.push(Active{id:d.track_id,bbox:d.bbox,class_id:d.class_id,last_seen:t,strong:vec![(t,d.bbox)]});
   births.push(serde_json::json!({"track_id":d.track_id,"anchor":high[di].anchor,"confidence":d.confidence}));
  }}
  let mut admissible:Vec<Vec<usize>>=vec![vec![];low.len()];let mut audit=vec![];
  for (ci,c) in low.iter().enumerate(){
   let mut reason="no_compatible_active_track";
   if c.detection.class_id!=0{reason="weak_non_person_disallowed";}
   else if high.iter().any(|d|d.detection.class_id==0&&iou(d.detection.bbox,c.detection.bbox)>=0.25){reason="overlap_with_strong_detection";}
   else{for ai in 0..initial_count{if !used_a[ai]&&compatible(&self.active[ai],c,t){admissible[ci].push(ai);}}}
   let checks=(0..initial_count).filter(|&ai|!used_a[ai]).map(|ai|gate_details(&self.active[ai],c,t)).collect::<Vec<_>>();
   audit.push(serde_json::json!({"anchor":c.anchor,"confidence":c.detection.confidence,"bbox":c.detection.bbox,"eligible_track_ids":admissible[ci].iter().map(|&i|self.active[i].id).collect::<Vec<_>>(),"track_checks":checks,"decision":reason}));
  }
  let mut per_track=vec![0usize;initial_count];for candidates in &admissible{for &ai in candidates{per_track[ai]+=1;}}
  let mut accepted=vec![];
  // Strict mutual uniqueness. No arbitrary choice among compatible people,
  // even when one has a larger confidence or a slightly larger IoU.
  for (ci,candidates) in admissible.iter().enumerate(){
   if candidates.len()!=1{if candidates.len()>1{audit[ci]["decision"]="ambiguous_multiple_tracks".into();}continue;}
   let ai=candidates[0];if per_track[ai]!=1{audit[ci]["decision"]="ambiguous_multiple_candidates".into();continue;}
   let c=&low[ci];let a=&mut self.active[ai];let predicted=a.predicted_foot(t);let last_iou=iou(a.bbox,c.detection.bbox);
   let mut d=c.detection.clone();d.track_id=a.id;a.bbox=d.bbox;a.last_seen=t;
   // A weak observation never updates strong history, confidence, or next ID.
   let event=serde_json::json!({"track_id":a.id,"anchor":c.anchor,"confidence":d.confidence,"bbox":d.bbox,"last_bbox_iou":last_iou,"predicted_foot":predicted,"last_strong_t":a.strong.last().unwrap().0,"evidence":"weak_causal_reassociation","identity_confirmed":false});
   audit[ci]["decision"]="accepted_unique_active_track".into();audit[ci]["track_id"]=a.id.into();accepted.push(event);ds.push(d);
  }
  (ds,serde_json::json!({"t":t,"strong_births":births,"accepted_weak":accepted,"weak_candidates":audit,"next_id":self.next}))
 }
}

#[cfg(test)]mod tests{
 use super::*;
 fn c(anchor:usize,b:[f32;4],s:f32)->Candidate{Candidate{anchor,detection:Detection{track_id:0,bbox:b,confidence:s,class_id:0}}}
 const B:[f32;4]=[0.4,0.3,0.5,0.6];
 fn seeded()->TwoStage{let mut tr=TwoStage::default();tr.update(0.,&[c(1,B,0.9)],&[]);tr.update(0.3,&[c(2,B,0.8)],&[]);tr}
 #[test]fn weak_alone_never_creates_id(){let mut t=TwoStage::default();let (ds,a)=t.update(0.,&[],&[c(1,B,0.2)]);assert!(ds.is_empty());assert_eq!(a["next_id"],0);}
 #[test]fn weak_needs_two_strong_observations(){let mut t=TwoStage::default();t.update(0.,&[c(1,B,0.9)],&[]);let (ds,_)=t.update(0.3,&[],&[c(2,B,0.2)]);assert!(ds.is_empty());}
 #[test]fn weak_reuses_id_and_preserves_score(){let mut t=seeded();let (ds,a)=t.update(0.6,&[],&[c(3,B,0.08)]);assert_eq!(ds.len(),1);assert_eq!(ds[0].track_id,1);assert_eq!(ds[0].confidence,0.08);assert_eq!(a["next_id"],1);assert_eq!(a["accepted_weak"][0]["identity_confirmed"],false);}
 #[test]fn expired_track_not_reactivated(){let (ds,_)=seeded().update(0.91,&[],&[c(3,B,0.2)]);assert!(ds.is_empty());}
 #[test]fn weak_cannot_keep_track_alive_without_strong_support(){let mut t=seeded();assert_eq!(t.update(0.6,&[],&[c(3,B,0.2)]).0.len(),1);assert!(t.update(0.94,&[],&[c(4,B,0.2)]).0.is_empty());}
 #[test]fn multiple_candidates_mean_uncertainty(){let (ds,a)=seeded().update(0.6,&[],&[c(3,B,0.1),c(4,B,0.2)]);assert!(ds.is_empty());assert_eq!(a["weak_candidates"][0]["decision"],"ambiguous_multiple_candidates");}
 #[test]fn multiple_active_tracks_mean_uncertainty(){let mut t=TwoStage::default();let h=[c(1,B,0.8),c(2,B,0.9)];t.update(0.,&h,&[]);t.update(0.3,&h,&[]);let (ds,a)=t.update(0.6,&[],&[c(3,B,0.1)]);assert!(ds.is_empty());assert_eq!(a["weak_candidates"][0]["decision"],"ambiguous_multiple_tracks");}
 #[test]fn strong_has_priority_over_weak(){let (ds,a)=seeded().update(0.6,&[c(3,B,0.8)],&[c(4,B,0.2)]);assert_eq!(ds.len(),1);assert!(a["accepted_weak"].as_array().unwrap().is_empty());}
 #[test]fn weak_ball_not_associated(){let mut ball=c(3,B,0.2);ball.detection.class_id=32;assert!(seeded().update(0.6,&[],&[ball]).0.is_empty());}
 #[test]fn rear_person_fails_feet_gate_even_if_higher_score(){let mut t=seeded();let rear=[0.42,0.24,0.52,0.5];let (ds,a)=t.update(0.6,&[],&[c(3,rear,0.17),c(4,B,0.098)]);assert_eq!(ds.len(),1);assert_eq!(a["accepted_weak"][0]["anchor"],4);}
 #[test]fn gap_filled_then_strong_rejoins_same_track(){let mut t=seeded();t.update(0.6,&[],&[c(3,B,0.1)]);assert_eq!(t.update(0.94,&[c(4,B,0.7)],&[]).0[0].track_id,1);}
}
