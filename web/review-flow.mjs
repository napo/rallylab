import {ensureAthletes,athleteState,iou,validateAthletes} from './athletes.mjs';
import {metadata} from './review-wizard.mjs';

export const shirt=p=>`${p.team==='near'?'Vicina':'Lontana'} · ${p.jersey===null?'posto '+p.rotation_slot+' (?)':'#'+p.jersey}`;

export function draftConflicts(a){
 const r=ensureAthletes(a),result=[];
 for(const ref of r.references)for(const label of ref.labels){
  if(label.source!=='manual_visual_draft'||!label.bbox)continue;
  for(const o of r.observations.filter(o=>o.frame===ref.frame&&o.bbox&&o.athlete_id!==label.athlete_id)){
   if(iou(label.bbox,o.bbox)<.5)continue;
   const anchor=o.source==='human'?o:r.observations.find(h=>h.source==='human'&&h.athlete_id===o.athlete_id&&h.track_id===o.track_id&&h.frame<o.frame);
   if(!anchor)continue;
   const id=`draft:${ref.frame}:${label.athlete_id}:${o.athlete_id}:${o.track_id}`;
   result.push({id,frame:ref.frame,track_id:o.track_id,draft_athlete_id:label.athlete_id,chosen_athlete_id:o.athlete_id,chosen_source:o.source,
    status:'needs_reference_review',excluded_from_ground_truth:true,draft:structuredClone(label),observation:structuredClone(o),human_anchor:structuredClone(anchor)});
  }
 }
 return result;
}
// Preserve the draft and the human choice, adding a separate, auditable conflict note.
export function prepareReview(a){
 const m=metadata(a);m.reference_reviews??=[];m.libero_review??={};
 for(const conflict of draftConflicts(a))if(!m.reference_reviews.some(c=>c.id===conflict.id))m.reference_reviews.push(conflict);
 return m;
}
export function acknowledgeDraft(a,id){
 const c=prepareReview(a).reference_reviews.find(c=>c.id===id);if(!c)throw Error('Conflitto non trovato.');
 const before=structuredClone(c);c.acknowledged=true;c.decision='keep_human_choice_draft_still_unverified';
 a.corrections.push({time:new Date().toISOString(),frame_t:a.frames[c.frame].t,action:'draft_conflict_acknowledged',before,after:structuredClone(c)});
}
export function pendingLibero(a){
 const m=prepareReview(a),players=a.athletes.players;if(m.input_mode==='court_numbers')return;
 return ['near','far'].find(team=>players.some(p=>p.team===team&&p.jersey!==null)&&!players.some(p=>p.team===team&&p.is_libero)&&!m.libero_review[team]);
}
export function chooseLibero(a,team,id,replaced=null){
 const r=ensureAthletes(a),m=prepareReview(a),next=structuredClone(r),before=structuredClone(r.players);
 if(!['near','far'].includes(team))throw Error('Squadra non valida.');
 if(id!==null&&id!=='unknown'&&!next.players.some(p=>p.id===id&&p.team===team))throw Error('Scegli un’atleta di questa squadra.');
 if(id!=='unknown')for(const p of next.players.filter(p=>p.team===team)){
  p.is_libero=p.id===id;
  // The old equal starter/current number did not identify a replaced starter.
  p.starter_jersey=p.identity_basis==='visible_jersey'?null:p.is_libero?replaced:p.jersey;
  if(p.identity_basis==='visible_jersey'||p.role!==undefined)p.role=p.is_libero?'libero':'player';
 }
 validateAthletes(next,a);a.athletes=next;
 m.libero_review[team]={source:'human',status:id==='unknown'?'deferred':id===null?'none_in_field':'confirmed',athlete_id:id==='unknown'?null:id};
 a.corrections.push({time:new Date().toISOString(),action:'libero_explicit_choice',before,after:structuredClone(next.players),decision:structuredClone(m.libero_review[team])});
}
export function pendingPeople(a,index,{proposalsOnly=false}={}){
 const m=metadata(a),obs=ensureAthletes(a).observations;
 return a.frames[index].detections.filter(d=>d.class_id===0&&!a.identities[d.track_id]?.excluded&&
  !obs.some(o=>o.frame===index&&o.track_id===d.track_id&&o.source==='human')&&
  !m.decisions.some(c=>c.frame===index&&c.track_id===d.track_id&&['outside','unclear'].includes(c.kind))&&
  (!proposalsOnly||obs.some(o=>o.frame===index&&o.track_id===d.track_id&&o.source==='iou_proposal')));
}
export function frameIssues(a,index){
 const m=prepareReview(a),r=ensureAthletes(a),issues=[];
 for(const c of draftConflicts(a).filter(c=>c.frame===index))if(!m.reference_reviews.find(n=>n.id===c.id)?.acknowledged)issues.push({...c,kind:'draft'});
 for(const p of r.players){
  const s=athleteState(a,index,p.id),prior=r.observations.some(o=>o.frame<index&&o.athlete_id===p.id&&o.track_id!==null);
  if(prior&&s.status==='unknown'&&s.source!=='human'&&!m.unlocated.some(u=>u.frame===index&&u.athlete_id===p.id))issues.push({id:`lost:${index}:${p.id}`,kind:'lost',frame:index,athlete_id:p.id});
  const decision=m.decisions.find(d=>d.frame===index&&d.track_id===s.track_id);
  if(s.track_id&&(a.identities[s.track_id]?.excluded||decision&&decision.kind!==p.team))issues.push({id:`team:${index}:${p.id}`,kind:'binding_conflict',frame:index,track_id:s.track_id,athlete_id:p.id});
 }
 return issues;
}
export function resumeCursor(a){
 const cursor=metadata(a).cursor;
 if(cursor?.flow===2&&Number.isInteger(cursor.frame)&&a.frames[cursor.frame])return structuredClone(cursor);
 const last=[...a.corrections].reverse().find(c=>c.frame_t!==undefined&&c.after?.source!=='manual_visual_draft');
 const frame=Math.max(0,last?a.frames.findIndex(f=>Math.abs(f.t-last.frame_t)<.001):0);
 const lastTrack=last?.action==='wizard_person_classification'?last.after?.track_id:null;
 const pending=pendingPeople(a,frame);
 return {flow:2,step:1,mode:a.athletes.players.some(p=>p.jersey!==null)?'person':'lineup',frame,track:pending.some(d=>d.track_id===lastTrack)?lastTrack:pending[0]?.track_id??null,back:[],skipped:[]};
}
