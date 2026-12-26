// Adapter to the existing conservative IoU tracker; inference and legacy records are untouched.
import {createAthletes,proposeTracking} from './athletes.mjs';
import {workflow,identityList,framePreview,record,personLinkBetween,personRef} from './tracking-workflow.mjs';
import {reviewConflicts} from './review-data.mjs';
const human=p=>['human','human_legacy'].includes(p.identity_source);
export function proposeWorkflowTracking(a){
 const copy=structuredClone(a),w=workflow(copy),before=structuredClone(w),scratch=structuredClone(copy);
 const roster=createAthletes();roster.players.forEach(p=>p.id='reserved-'+p.id);
 roster.players.push(...identityList(copy).map(p=>({id:p.id,team:p.team,jersey:p.jersey,rotation_slot:null,starter_jersey:null,role:'unknown',is_libero:false,identity_basis:'visible_jersey'})));
 scratch.athletes=roster;scratch.corrections=[];
 const issues=[],analyzedFrames=[];
 for(let index=0;index<copy.frames.length;index++){
  const original=copy.frames[index];let f=w.frames.find(f=>f.source_frame===index)??w.frames.find(f=>Math.abs(f.t-original.t)<.001);
  if(!f){f=structuredClone(framePreview(copy,original.t));w.frames.push(f);}
  analyzedFrames[index]=f;
  // Rebuild only this adapter's old proposals. Retain all human work and evidence.
  for(const p of f.people)if(p.identity_source==='proposal'&&p.tracking){p.identity=null;p.identity_source='unknown';}
  scratch.frames[index].detections=scratch.frames[index].detections.filter(d=>!f.people.some(p=>p.track===d.track_id&&(p.non_player||p.unrecognizable)));
  for(const p of f.people){
   if(human(p)&&p.identity&&p.track!==null&&p.bbox&&scratch.frames[index].detections.some(d=>d.track_id===p.track))roster.observations.push({frame:index,athlete_id:p.identity,track_id:p.track,bbox:[...p.bbox],source:'human'});
   if(p.tracking_rejected&&!roster.observations.some(o=>o.frame===index&&o.athlete_id===p.tracking_rejected))roster.observations.push({frame:index,athlete_id:p.tracking_rejected,track_id:null,bbox:null,source:'human'});
  }
  for(const d of w.tracking_decisions??[])if(d.t===f.t&&!roster.observations.some(o=>o.frame===index&&o.athlete_id===d.identity))roster.observations.push({frame:index,athlete_id:d.identity,track_id:null,bbox:null,source:'human'});
 }
 proposeTracking(scratch,-1,{onCandidates:({index,candidates,recent})=>{
  const f=analyzedFrames[index];
  for(const id of recent){
   if(roster.observations.some(o=>o.frame===index&&o.athlete_id===id))continue;
   const cs=candidates.filter(c=>c.athlete_id===id),ambiguous=cs.length>1||cs.some(c=>candidates.filter(q=>q.track_id===c.track_id).length>1);
   if(ambiguous||!cs.length)issues.push({kind:ambiguous?'ambiguous':'lost',t:f.t,identity:id,candidates:cs.map(c=>c.track_id)});
  }
 }});
 for(const o of roster.observations.filter(o=>o.source==='iou_proposal')){
  const f=analyzedFrames[o.frame],p=f.people.find(p=>p.track===o.track_id);
  if(!p||human(p)||p.non_player||p.unrecognizable||p.tracking_rejected)continue;
  // A user-separated association is never re-proposed by the tracker.
  const separated=(w.person_links??[]).some(l=>l.status==='different'&&[l.a,l.b].some(r=>r.t===f.t&&r.person===p.id)&&[l.a,l.b].some(r=>{const fr=w.frames.find(x=>x.t===r.t);return fr?.people.some(q=>q.id===r.person&&q.identity===o.athlete_id);}));
  if(separated)continue;
  p.identity=o.athlete_id;p.identity_source='proposal';p.tracking={method:'existing_iou_tracker',source_frame:o.frame,needs_confirmation:true};
 }
 // All identities with prior anchors but no continuation remain unresolved, even after long gaps.
 for(const [index,f] of analyzedFrames.entries())for(const id of new Set(roster.observations.filter(o=>o.source==='human'&&o.track_id!==null&&o.frame<index).map(o=>o.athlete_id))){
  if(!f.people.some(p=>p.identity===id&&!p.non_player)&&!(w.tracking_decisions??[]).some(d=>d.t===f.t&&d.identity===id)&&!issues.some(i=>i.t===f.t&&i.identity===id))issues.push({kind:'lost',t:f.t,identity:id,candidates:[]});
 }
 w.tracking={version:1,method:'existing_iou_tracker',analyzed_times:copy.frames.map(f=>f.t),issues};
 workflow(copy);a.review_wizard.workflow=w;
 if(JSON.stringify(before)!==JSON.stringify(w))record(a,'workflow_tracking_proposals',before,w);
 return trackingQueue(a);
}
export function trackingQueue(a){
 const w=workflow(a),issues=[];
 for(const c of reviewConflicts(a))if(Number.isFinite(c.t))issues.push({...c,kind:'conflict',detail:c.kind});
 for(const i of w.tracking?.issues??[]){const f=w.frames.find(f=>f.t===i.t);if(f?.people.some(p=>p.identity===i.identity&&human(p))||(w.tracking_decisions??[]).some(d=>d.t===i.t&&d.identity===i.identity))continue;issues.push(i);}
 for(const f of w.frames)for(const p of f.people){
  if(p.non_player||p.unrecognizable||human(p))continue;
  issues.push({kind:p.identity_source==='proposal'?'proposal':'unknown',t:f.t,person:p.id,identity:p.identity});
 }
 const rank={conflict:0,lost:1,ambiguous:2,unknown:3,proposal:4};return issues.sort((a,b)=>rank[a.kind]-rank[b.kind]||a.t-b.t);
}
export function confirmTrackingPerson(a,personId,identityId,allowCorrection=false){
 const w=workflow(a),f=w.frames.find(f=>f.t===w.time),p=f?.people.find(p=>p.id===personId);
 if(!p||!identityList(a).some(i=>i.id===identityId))throw Error('Scegli una persona e una maglia registrata.');
 if((human(p)&&p.identity!==identityId||p.non_player)&&!allowCorrection)throw Error('Autorizza esplicitamente la correzione della conferma o esclusione.');
 if(f.people.some(q=>q!==p&&q.identity===identityId&&human(q)))throw Error('Maglia già confermata su un’altra persona.');
 const before=structuredClone(p);p.identity=identityId;p.identity_source='human';if(p.tracking)p.tracking.needs_confirmation=false;delete p.non_player;delete p.unrecognizable;delete p.tracking_rejected;
 record(a,'workflow_tracking_confirm',before,p);
}
export function rejectTrackingPerson(a,personId){
 const w=workflow(a),p=w.frames.find(f=>f.t===w.time)?.people.find(p=>p.id===personId);
 if(!p||p.identity_source!=='proposal')throw Error('Scegli una proposta da rifiutare.');
 const before=structuredClone(p);p.tracking_rejected=p.identity;p.identity=null;p.identity_source='unknown';if(p.tracking)p.tracking.needs_confirmation=false;
 record(a,'workflow_tracking_reject',before,p);
}
export function markTrackingMissing(a,identity,t){
 const w=workflow(a);if(!identityList(a).some(p=>p.id===identity)||!w.frames.some(f=>f.t===t))throw Error('Caso non valido.');
 if(w.frames.find(f=>f.t===t).people.some(p=>p.identity===identity&&human(p)))throw Error('Questa identità è confermata nel fotogramma.');
 w.tracking_decisions??=[];const after={identity,t,source:'human',reason:'not_located'};w.tracking_decisions=w.tracking_decisions.filter(d=>d.identity!==identity||d.t!==t);w.tracking_decisions.push(after);record(a,'workflow_tracking_missing',null,after);
}
