// Athlete identities, independent reference annotations and fallible tracking proposals.
import {project} from './project.mjs';
import {reviewReport,correctedPeople} from './review-data.mjs';
const teams=['near','far'];
const states=['unreviewed','visible','occluded','out_of_frame'];
const boxOK=b=>Array.isArray(b)&&b.length===4&&b.every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&b[0]<b[2]&&b[1]<b[3];
export function iou(a,b){const area=b=>(b[2]-b[0])*(b[3]-b[1]);const inter=Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]));return inter/(area(a)+area(b)-inter);}
export function createAthletes(){return {schema:'rallylab-athletes/1',set:1,players:teams.flatMap(team=>Array.from({length:6},(_,i)=>({id:`${team}-${i+1}`,team,rotation_slot:i+1,starter_jersey:null,jersey:null,is_libero:false}))),references:[],observations:[],calibration:null};}
export function validateAthletes(r,a){
 if(r?.schema!=='rallylab-athletes/1'||!Number.isInteger(r.set)||r.set<1||r.set>5||!Array.isArray(r.players)||!Array.isArray(r.references)||!Array.isArray(r.observations))throw Error('Registro atlete non valido.');
 const ids=new Set();
 if(r.players.some(p=>!teams.includes(p.team)))throw Error('Squadra atleta non valida.');
 for(const team of teams){
  const ps=r.players.filter(p=>p.team===team),initial=ps.filter(p=>p.identity_basis!=='visible_jersey');
  if(initial.length!==6||new Set(initial.map(p=>p.rotation_slot)).size!==6)throw Error('Servono sei posizioni iniziali distinte per squadra.');
  for(const p of ps){
   const observed=p.identity_basis==='visible_jersey';
   if(typeof p.id!=='string'||!p.id||ids.has(p.id)||typeof p.is_libero!=='boolean'||(observed?p.rotation_slot!==null||p.starter_jersey!==null||p.jersey===null||!['unknown','libero','player'].includes(p.role)||p.is_libero!==(p.role==='libero'):!Number.isInteger(p.rotation_slot)||p.rotation_slot<1||p.rotation_slot>6))throw Error('Identità atleta non valida.');
   ids.add(p.id);
   for(const n of [p.jersey,p.starter_jersey])if(n!==null&&(!Number.isInteger(n)||n<1||n>99))throw Error('Maglia da 1 a 99 oppure sconosciuta.');
   if(!observed&&!p.is_libero&&p.jersey!==p.starter_jersey)throw Error('All’inizio, la maglia in campo deve coincidere con la titolare salvo scambio del libero.');
  }
  for(const field of ['jersey','starter_jersey']){const nums=ps.map(p=>p[field]).filter(n=>n!==null);if(new Set(nums).size!==nums.length)throw Error('Maglia duplicata nella squadra.');}
  if(initial.filter(p=>p.is_libero).length>1)throw Error('Un solo libero nella formazione iniziale per squadra.');
  const libero=initial.find(p=>p.is_libero);if(libero&&libero.jersey!==null&&initial.some(p=>p.starter_jersey===libero.jersey))throw Error('Il libero deve essere distinto dalle titolari.');
 }
 const frameIDs=new Set(a.frames.map((_,i)=>i));const refs=new Set();for(const f of r.references){if(!frameIDs.has(f.frame)||refs.has(f.frame)||typeof f.complete!=='boolean'||!Array.isArray(f.labels)||f.labels.length!==12)throw Error('Fotogramma di riferimento non valido.');refs.add(f.frame);const seen=new Set();for(const l of f.labels){if(!ids.has(l.athlete_id)||seen.has(l.athlete_id)||!states.includes(l.visibility)||(l.visibility==='visible'?!boxOK(l.bbox):l.bbox!==null))throw Error('Annotazione atleta non valida.');seen.add(l.athlete_id);}if(f.complete&&f.labels.some(l=>l.visibility==='unreviewed'))throw Error('Riferimento completo con atlete non revisionate.');}
 const keys=new Set(),bindings=new Set();for(const o of r.observations){const key=`${o.frame}/${o.athlete_id}`,binding=`${o.frame}/${o.track_id}`;if(!ids.has(o.athlete_id)||!frameIDs.has(o.frame)||keys.has(key)||!['human','iou_proposal'].includes(o.source)||o.track_id!==null&&(!Number.isInteger(o.track_id)||o.track_id<1)||o.track_id===null&&o.bbox!==null||o.track_id!==null&&!boxOK(o.bbox))throw Error('Associazione atleta non valida.');if(o.track_id!==null){if(bindings.has(binding))throw Error('Una persona non può rappresentare due atlete.');bindings.add(binding);}keys.add(key);}
 if(r.calibration!==null&&(!Array.isArray(r.calibration)||r.calibration.length!==9||!r.calibration.every(Number.isFinite)))throw Error('Calibrazione non valida.');return r;
}
function record(a,action,before,after,frame){a.corrections.push({time:new Date().toISOString(),frame_t:a.frames[frame]?.t,action,before:structuredClone(before),after:structuredClone(after)});}
export function ensureAthletes(a){a.athletes??=createAthletes();return validateAthletes(a.athletes,a);}
export function referenceFrame(a,index){const r=ensureAthletes(a);if(!a.frames[index])throw Error('Fotogramma mancante.');let f=r.references.find(f=>f.frame===index);if(!f){f={frame:index,complete:false,labels:r.players.filter(p=>p.identity_basis!=='visible_jersey').map(p=>({athlete_id:p.id,visibility:'unreviewed',bbox:null,source:'unreviewed'}))};r.references.push(f);}return f;}
export function annotate(a,index,athleteId,visibility,bbox=null,source='human_drawn'){
 const r=ensureAthletes(a);if(!r.players.some(p=>p.id===athleteId)||!states.includes(visibility)||visibility==='visible'&&!boxOK(bbox))throw Error('Annotazione non valida.');
 if(r.players.find(p=>p.id===athleteId).identity_basis==='visible_jersey')throw Error('Questa maglia osservata non appartiene alle dodici identità del riferimento di valutazione.');
 const f=referenceFrame(a,index),l=f.labels.find(l=>l.athlete_id===athleteId);if(!l)throw Error('Identità non presente nel riferimento di valutazione.');const before=structuredClone(l);Object.assign(l,{visibility,bbox:visibility==='visible'?[...bbox]:null,source});f.complete=false;record(a,'reference_annotation',before,l,index);return l;
}
export function completeReference(a,index){const f=referenceFrame(a,index);if(f.labels.some(l=>l.visibility==='unreviewed'))throw Error('Dichiara visibilità e riquadri di tutte le dodici identità.');if(f.labels.some(l=>l.source==='manual_visual_draft'))throw Error('La bozza manuale non è un riferimento verificato: rivedi esplicitamente le annotazioni prima di completare il riferimento.');record(a,'reference_complete',f.complete,true,index);f.complete=true;}
export function bindAthlete(a,index,athleteId,trackId){
 const r=ensureAthletes(a);if(!r.players.some(p=>p.id===athleteId))throw Error('Atleta sconosciuta.');const d=trackId===null?null:a.frames[index]?.detections.find(d=>d.track_id===trackId&&d.class_id===0);if(trackId!==null&&!d)throw Error('Seleziona un rilevamento persona.');
 if(d&&r.observations.some(o=>o.frame===index&&o.athlete_id!==athleteId&&o.track_id===trackId))throw Error('Persona già associata a un’altra atleta: correggi prima quell’associazione.');
 const old=r.observations.find(o=>o.frame===index&&o.athlete_id===athleteId),next={frame:index,athlete_id:athleteId,track_id:trackId,bbox:d?[...d.bbox]:null,source:'human'};record(a,'athlete_binding',old??null,next,index);r.observations=r.observations.filter(o=>o.frame!==index||o.athlete_id!==athleteId);r.observations.push(next);
}
export function athleteState(a,index,id){const r=ensureAthletes(a),o=r.observations.find(o=>o.frame===index&&o.athlete_id===id);if(!o||o.track_id===null)return {status:'unknown',bbox:null,source:o?.source??'no_observation'};const d=a.frames[index]?.detections.find(d=>d.track_id===o.track_id&&d.class_id===0);if(!d||iou(d.bbox,o.bbox)<.999999)return {status:'unknown',bbox:null,source:'detection_changed'};return {status:o.source==='human'?'observed':'proposed',bbox:[...o.bbox],source:o.source,track_id:o.track_id};}
// Deliberately conservative: recent overlap and unambiguous candidates only. No fixed rotation coordinates.
export function proposeTracking(a,start=0,{minIou=.25,maxGap=.7,maxDistance=3,onCandidates=()=>{}}={}){
 const r=ensureAthletes(a),before=structuredClone(r.observations);r.observations=r.observations.filter(o=>o.source==='human'||o.frame<=start);
 const last=new Map();for(let i=0;i<a.frames.length;i++){
  const f=a.frames[i],used=new Set(r.observations.filter(o=>o.frame===i&&o.track_id!==null).map(o=>o.track_id));
  for(const p of r.players){const o=r.observations.find(o=>o.frame===i&&o.athlete_id===p.id);if(o){const s=athleteState(a,i,p.id);if(s.bbox)last.set(p.id,{t:f.t,bbox:s.bbox});else last.delete(p.id);}}
  if(i<=start)continue;
  const candidates=[];for(const p of r.players){if(r.observations.some(o=>o.frame===i&&o.athlete_id===p.id))continue;const prev=last.get(p.id);if(!prev||f.t-prev.t>maxGap)continue;for(const d of f.detections){if(d.class_id!==0||used.has(d.track_id)||a.identities[d.track_id]?.excluded)continue;const overlap=iou(prev.bbox,d.bbox);if(overlap<minIou)continue;
   if(r.calibration){try{const foot=b=>project(r.calibration,[(b[0]+b[2])/2,b[3]]),x=foot(prev.bbox),y=foot(d.bbox);if(y.some(v=>!Number.isFinite(v))||y[0]<-1||y[0]>10||y[1]<-1||y[1]>19||Math.hypot(x[0]-y[0],x[1]-y[1])>maxDistance)continue;}catch{continue;}}
   candidates.push({athlete_id:p.id,d,overlap});}}
  onCandidates({index:i,candidates:candidates.map(c=>({athlete_id:c.athlete_id,track_id:c.d.track_id,overlap:c.overlap})),recent:[...last].filter(([,p])=>f.t-p.t<=maxGap).map(([id])=>id)});
  for(const c of candidates){if(candidates.filter(x=>x.athlete_id===c.athlete_id).length!==1||candidates.filter(x=>x.d.track_id===c.d.track_id).length!==1)continue;const o={frame:i,athlete_id:c.athlete_id,track_id:c.d.track_id,bbox:[...c.d.bbox],source:'iou_proposal'};r.observations.push(o);last.set(c.athlete_id,{t:f.t,bbox:c.d.bbox});}
 }
 record(a,'tracking_proposals',before,r.observations,start);return r.observations;
}
// Maximum-cardinality bipartite IoU matching; ties visit higher IoU first, not COCO AP.
export function matchBoxes(labels,detections,threshold=.5){const edges=labels.map(l=>detections.map((d,i)=>({i,score:iou(l.bbox,d.bbox)})).filter(e=>e.score>=threshold).sort((a,b)=>b.score-a.score));const owner=new Map();function augment(li,seen){for(const {i} of edges[li]){if(seen.has(i))continue;seen.add(i);if(!owner.has(i)||augment(owner.get(i),seen)){owner.set(i,li);return true;}}return false;}labels.forEach((_,i)=>augment(i,new Set()));return [...owner].map(([di,li])=>({label:labels[li],detection:detections[di]}));}
export function evaluate(a,{threshold=.5,corrected=false}={}){
 const r=ensureAthletes(a),result={schema:'rallylab-evaluation/1',predictions:corrected?'corrected':'raw',iou_threshold:threshold,reviewed_frames:0,skipped_frames:0,visible:0,matched:0,misses:0,false_positives:0,id_switches:0,precision:null,recall:null,frames:[],warning:'Solo riferimenti completi. Cambi ID tra osservazioni abbinate, anche dopo una lacuna; non è IDF1/MOTA. Riquadri copiati dalle proposte non sono annotazioni indipendenti.'},last=new Map();
 for(const ref of [...r.references].sort((a,b)=>a.frame-b.frame)){if(!ref.complete||ref.labels.some(l=>l.source==='manual_visual_draft')){result.skipped_frames++;continue;}const labels=ref.labels.filter(l=>l.visibility==='visible'),ds=corrected?correctedPeople(a,ref.frame):a.raw_frames[ref.frame].detections.filter(d=>d.class_id===0),pairs=matchBoxes(labels,ds,threshold);const row={frame:ref.frame,t:a.frames[ref.frame].t,visible:labels.length,matched:pairs.length,misses:labels.length-pairs.length,false_positives:ds.length-pairs.length,id_switches:0,missed_athletes:labels.filter(l=>!pairs.some(p=>p.label===l)).map(l=>l.athlete_id),unmatched_tracks:ds.filter(d=>!pairs.some(p=>p.detection===d)).map(d=>d.track_id)};for(const {label,detection} of pairs){if(last.has(label.athlete_id)&&last.get(label.athlete_id)!==detection.track_id)row.id_switches++;last.set(label.athlete_id,detection.track_id);}result.reviewed_frames++;for(const k of ['visible','matched','misses','false_positives','id_switches'])result[k]+=row[k];result.frames.push(row);}
 result.workflow=reviewReport(a);
 if(result.matched+result.false_positives)result.precision=result.matched/(result.matched+result.false_positives);if(result.visible)result.recall=result.matched/result.visible;return result;
}
