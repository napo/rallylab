// Read-only view shared by summaries, evaluation and exports. Historical data stays intact.
export function reviewIdentities(a){
 const players=a.athletes?.players??[],local=a.review_wizard?.workflow?.identities??[];
 return [...players.map(p=>({...p,...local.find(q=>q.id===p.id)})),...local.filter(p=>!players.some(q=>q.id===p.id))].map(p=>({...p,is_libero:p.role?p.role==='libero':p.is_libero}));
}
export function reviewFrameData(a,{index,time=a.frames[index]?.t}={}){
 const f=a.review_wizard?.workflow?.frames.find(f=>Math.abs(f.t-time)<.001);
 if(!f)return null;
 const identities=reviewIdentities(a);
 return {...f,people:f.people.map(p=>{
  const calibration_current=!!f.calibration&&!!p.placement&&JSON.stringify(p.placement.matrix)===JSON.stringify(f.calibration.matrix);
  const excluded=!!p.non_player;
  const confirmed=!excluded&&['human','human_legacy'].includes(p.identity_source)&&p.identity!==null;
  return {...p,player:identities.find(i=>i.id===p.identity)??null,excluded,confirmed,calibration_current,
   // A previous placement is retained, but is never reported as a current confirmed position.
   world:!excluded&&calibration_current?p.placement.world:null};
 })};
}
export function reviewConflicts(a){
 const out=(a.lineup_recoveries??[]).flatMap(r=>r.conflicts.map(c=>({...c,id:`recovery:${r.source.sha256}:${c.person??c.athlete_id}`,workflow:{id:c.person??c.athlete_id},legacy:{jersey:c.old_jersey}}))),w=a.review_wizard?.workflow;
 for(const ref of a.athletes?.references??[])for(const label of ref.labels){
  if(label.source!=='manual_visual_draft'||!label.bbox)continue;
  for(const o of a.athletes.observations){
   if(o.frame!==ref.frame||!o.bbox||o.athlete_id===label.athlete_id||!overlaps(label.bbox,o.bbox))continue;
   const anchor=o.source==='human'?o:a.athletes.observations.find(h=>h.source==='human'&&h.athlete_id===o.athlete_id&&h.track_id===o.track_id&&h.frame<o.frame);
   if(anchor)out.push({id:`draft:${ref.frame}:${label.athlete_id}:${o.athlete_id}:${o.track_id}`,kind:'draft_reference',t:a.frames[ref.frame].t,person:`T${o.track_id}`,workflow:structuredClone(o),legacy:structuredClone(label),status:'needs_review',excluded_from_ground_truth:true});
  }
 }
 if(!w)return out;
 const add=(kind,f,p,legacy)=>out.push({id:`${kind}:${f.t}:${p.id}:${legacy?.athlete_id??legacy?.id??''}`,kind,t:f.t,person:p.id,workflow:structuredClone(p),legacy:legacy?structuredClone(legacy):null,status:'needs_review'});
 for(const f of w.frames)for(const p of f.people){
  if(p.placement&&JSON.stringify(p.placement.matrix)!==JSON.stringify(f.calibration?.matrix))add('stale_calibration',f,p,f.calibration);
  if(p.identity&&f.people.some(q=>q!==p&&!q.non_player&&q.identity===p.identity))add('duplicate_identity',f,p);
  for(const o of a.athletes?.observations??[]){
   if(o.frame!==f.source_frame||o.track_id!==p.track||p.track===null||o.source!=='human')continue;
   if(p.non_player||p.identity!==o.athlete_id)add('human_binding',f,p,o);
  }
  for(const ref of a.athletes?.references??[]){
   if(ref.frame!==f.source_frame||!p.bbox)continue;
   for(const l of ref.labels){
    if(!l.bbox||l.source!=='manual_visual_draft'||!overlaps(p.bbox,l.bbox))continue;
    if(p.non_player||p.identity&&p.identity!==l.athlete_id)add('draft_reference',f,p,l);
   }
  }
 }
 for(const p of w.identities){const old=a.athletes?.players.find(q=>q.id===p.id);if(old&&['team','jersey','role'].some(k=>old[k]!=null&&p[k]!==old[k]))out.push({id:`identity:${p.id}`,kind:'identity',workflow:structuredClone(p),legacy:structuredClone(old),status:'needs_review'});}
 return out;
}
function overlaps(a,b){const area=b=>(b[2]-b[0])*(b[3]-b[1]),i=Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]));return i/(area(a)+area(b)-i)>=.5;}
export function reviewReport(a){
 const w=a.review_wizard?.workflow;
 return {schema:'rallylab-workflow-report/1',team_names:structuredClone(w?.team_names??a.review_wizard?.team_names??{}),
  initial_lineup:structuredClone((a.athletes?.players??[]).filter(p=>p.identity_basis!=='visible_jersey')),
  identities:reviewIdentities(a),frames:(w?.frames??[]).map(f=>reviewFrameData(a,{time:f.t})),conflicts:reviewConflicts(a),
  warning:'Le conferme del workflow non sono riferimenti indipendenti di valutazione.'};
}
export function correctedPeople(a,index){
 const f=reviewFrameData(a,{index}),decisions=a.review_wizard?.decisions??[];
 const detections=a.frames[index].detections.filter(d=>d.class_id===0);
 return detections.filter(d=>{
  const p=f?.people.find(p=>p.track===d.track_id);
  if(p)return !p.excluded;
  return !a.identities?.[d.track_id]?.excluded&&!decisions.some(c=>c.frame===index&&c.track_id===d.track_id&&c.kind==='outside');
 });
}
