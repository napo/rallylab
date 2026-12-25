import {validateAnalysis} from './tracking.mjs';
import {validateAthletes} from './athletes.mjs';

const fields=['jersey','starter_jersey','is_libero','role'];
export function previewLineup(current,previous,source={}){
 validateAnalysis(current);validateAnalysis(previous);
 if(!current.athletes||!previous.athletes)throw Error('Il file deve contenere una formazione salvata.');
 if(current.video_name!==previous.video_name||current.video_size!==previous.video_size)throw Error('Il precedente export appartiene a un altro video.');
 const conflicts=[],rows=[],next=structuredClone(current.athletes),w=current.review_wizard?.workflow;
 for(const old of previous.athletes.players.filter(p=>p.identity_basis!=='visible_jersey')){
  const target=next.players.find(p=>p.id===old.id&&p.team===old.team&&p.rotation_slot===old.rotation_slot);
  if(!target)throw Error('Le posizioni della formazione non coincidono.');
  const before=structuredClone(target),local=w?.identities.find(p=>p.id===target.id);
  const blocked=(target.jersey!==null&&fields.some(k=>old[k]!==undefined&&target[k]!==old[k]))||local&&local.jersey!==old.jersey;
  if(blocked)conflicts.push({kind:'lineup_value',athlete_id:old.id,old_jersey:old.jersey,current_jersey:local?.jersey??target.jersey,status:'needs_review'});
  else if(old.jersey!==null)for(const k of fields)if(old[k]!==undefined)target[k]=old[k];
  rows.push({id:old.id,team:old.team,slot:old.rotation_slot,before,after:structuredClone(target),status:blocked?'conflict':JSON.stringify(before)===JSON.stringify(target)?'unchanged':'recover'});
 }
 // Compare historical bindings for warnings only. Never copy them into the new work.
 for(const f of w?.frames??[])for(const p of f.people){
  if(!['human','human_legacy'].includes(p.identity_source)||!p.identity||p.non_player||p.track===null)continue;
  const identity=w.identities.find(q=>q.id===p.identity)??current.athletes.players.find(q=>q.id===p.identity);
  for(const o of previous.athletes.observations){
   if(o.source!=='human'||o.track_id!==p.track||Math.abs((previous.frames[o.frame]?.t??Infinity)-f.t)>.001)continue;
   const old=previous.athletes.players.find(q=>q.id===o.athlete_id);
   if(old&&identity&&(old.jersey!==identity.jersey||old.team!==identity.team))conflicts.push({kind:'historical_binding',t:f.t,person:p.id,athlete_id:old.id,old_jersey:old.jersey,current_jersey:identity.jersey,status:'needs_review'});
  }
 }
 validateAthletes(next,current);
 return {source:structuredClone(source),set:previous.athletes.set,rows,conflicts,ignored_observations:previous.athletes.observations.length};
}
export function recoverLineup(current,previous,source={}){
 const plan=previewLineup(current,previous,source),copy=structuredClone(current);
 // The current set is never silently switched.
 if(copy.athletes.set!==plan.set)throw Error('Il set della formazione precedente non coincide con quello corrente.');
 for(const row of plan.rows)if(row.status==='recover'){
  const p=copy.athletes.players.find(p=>p.id===row.id);for(const k of fields)if(row.after[k]!==undefined)p[k]=row.after[k];
 }
 validateAthletes(copy.athletes,copy);
 copy.lineup_recoveries??=[];copy.lineup_recoveries.push({...plan,time:new Date().toISOString(),policy:'lineup_only_keep_current_confirmations'});
 copy.corrections.push({time:new Date().toISOString(),action:'recover_initial_lineup',before:structuredClone(current.athletes.players),after:structuredClone(copy.athletes.players),source:structuredClone(source)});
 return copy;
}
