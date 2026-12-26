import {initializeReview} from './tracking.mjs';
import {ensureAthletes,athleteState} from './athletes.mjs';
import {metadata} from './review-wizard.mjs';
import {homography,project} from './project.mjs';
import {inverse,initialField} from './court-setup.mjs';
import {reviewConflicts} from './review-data.mjs';

export const WORKFLOW_KEY='rallylab-tracking-workflow-v1';
export const PHASES=['video','frame','calibrate','person','ball','identity','map','review'];
// Seven visible steps: identity and map are one step for the user.
export const VISIBLE_STEPS=['Video','Fotogramma','Campo','Persona','Palla','Identità','Controlla'];
export const visibleStep=phase=>({video:0,frame:1,calibrate:2,person:3,ball:4,identity:5,map:5,review:6}[phase]??0);
export const TITLES=['Scegli il video','Scegli il fotogramma','Controlla il campo che ho rilevato','Rivedi le persone','Genera la traiettoria della palla','Rivedi le persone','Rivedi le persone','Controlla tutto'];
const pointOK=p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1);
export function newManualVideo(file,duration,width,height){
 if(!Number.isFinite(duration)||duration<=0)throw Error('La durata del video non è disponibile.');
 return initializeReview({schema:'rallylab-detections/1',video_name:file.name,video_size:file.size,start:0,end:duration,fps:3,width,height,frames:[],source:'manual_video_review'});
}
export function workflow(a){
 initializeReview(a);ensureAthletes(a);const m=metadata(a);
 m.workflow??={version:1,phase:'frame',time:null,selected:null,frames:[],identities:[],team_names:{near:m.team_names?.near??'Squadra A',far:m.team_names?.far??'Squadra B'},camera:{zoom:1,cx:.5,cy:.5}};
 const w=m.workflow;
 if(w.version!==1||!PHASES.includes(w.phase)||!Array.isArray(w.frames)||!Array.isArray(w.identities)||w.frames.length>4000||!w.team_names||['near','far'].some(t=>typeof w.team_names[t]!=='string'||!w.team_names[t].trim()||w.team_names[t].length>60))throw Error('Percorso di revisione non supportato.');
 const identityIDs=new Set(a.athletes.players.map(p=>p.id)),localIDs=new Set();
 for(const p of w.identities){if(typeof p.id!=='string'||!p.id||localIDs.has(p.id)||!['near','far'].includes(p.team)||!Number.isInteger(p.jersey)||p.jersey<1||p.jersey>99||!['unknown','libero','player'].includes(p.role))throw Error('Identità di lavoro non valida.');localIDs.add(p.id);identityIDs.add(p.id);}
 if(w.show_labels!==undefined&&typeof w.show_labels!=='boolean')throw Error('Visibilità etichette non valida.');
 if(w.tracking&&(w.tracking.version!==1||!Array.isArray(w.tracking.analyzed_times)||!w.tracking.analyzed_times.every(t=>a.frames.some(f=>f.t===t))||!Array.isArray(w.tracking.issues)||w.tracking.issues.some(i=>!['lost','ambiguous'].includes(i.kind)||!Number.isFinite(i.t)||!identityIDs.has(i.identity)||!Array.isArray(i.candidates))))throw Error('Proposte di continuità non valide.');
 if(w.tracking_decisions&&(!Array.isArray(w.tracking_decisions)||w.tracking_decisions.some(d=>!Number.isFinite(d.t)||!identityIDs.has(d.identity)||d.source!=='human'||d.reason!=='not_located')))throw Error('Decisioni di continuità non valide.');
 const times=new Set();for(const f of w.frames){
  if(!Number.isFinite(f.t)||f.t<0||times.has(f.t)||!Array.isArray(f.people)||f.people.length>500)throw Error('Fotogramma di lavoro non valido.');times.add(f.t);
  if(f.source_frame!==null&&(!Number.isInteger(f.source_frame)||!a.frames[f.source_frame]||Math.abs(a.frames[f.source_frame].t-f.t)>=.001))throw Error('Riferimento al fotogramma originale non valido.');
  if(f.calibration){const expected=homography(f.calibration.points);if(!Array.isArray(f.calibration.matrix)||f.calibration.matrix.length!==9||!f.calibration.matrix.every(Number.isFinite)||expected.some((n,i)=>Math.abs(n-f.calibration.matrix[i])>1e-7*Math.max(1,Math.abs(n))))throw Error('Campo di lavoro non valido.');}
  const ids=new Set();for(const p of f.people){if(typeof p.id!=='string'||ids.has(p.id)||!pointOK(p.point)||p.bbox&&(!Array.isArray(p.bbox)||p.bbox.length!==4||!p.bbox.every(n=>Number.isFinite(n)&&n>=0&&n<=1)))throw Error('Persona di lavoro non valida.');ids.add(p.id);
   if(p.non_player!==undefined&&typeof p.non_player!=='boolean'||p.non_player&&(p.identity!==null||p.placement))throw Error('Classificazione della persona non valida.');
   if(p.exclusion!==undefined&&(!p.exclusion||typeof p.exclusion!=='object'||Array.isArray(p.exclusion)))throw Error('Esclusione della persona non valida.');
   if(p.placement&&(p.placement.image!==null&&!pointOK(p.placement.image)||p.placement.world!==null&&(!Array.isArray(p.placement.world)||p.placement.world.length!==2||!p.placement.world.every(Number.isFinite))))throw Error('Posizione di lavoro non valida.');
   if(p.identity!==null&&!identityIDs.has(p.identity)||!['human','human_legacy','proposal','unknown'].includes(p.identity_source))throw Error('Collegamento identità non valido.');
  }
 }
 if(w.time!==null&&(!Number.isFinite(w.time)||!times.has(w.time)))throw Error('Fotogramma corrente non valido.');
 if(['calibrate','person','ball','identity','map','review'].includes(w.phase)&&w.time===null)throw Error('Scegli prima un fotogramma.');
 const active=w.frames.find(f=>f.t===w.time);
 if(['person','ball','identity','map'].includes(w.phase)&&!active?.calibration)throw Error('Conferma prima il campo.');
 if(['identity','map'].includes(w.phase)&&!active?.people.some(p=>p.id===w.selected))throw Error('Persona corrente non valida.');
 return w;
}
export const currentFrame=a=>{const w=workflow(a);return w.frames.find(f=>f.t===w.time)??null;};
export const currentPerson=a=>{const w=workflow(a);return currentFrame(a)?.people.find(p=>p.id===w.selected)??null;};
export const identityList=a=>[...workflow(a).identities,...a.athletes.players.filter(p=>p.jersey!==null).filter(p=>!workflow(a).identities.some(q=>q.id===p.id))];
export const currentIdentity=a=>identityList(a).find(p=>p.id===currentPerson(a)?.identity)??null;
// Export the entire document, including unknown extension fields and all legacy drafts.
export function exportTracking(a){
 const copy=structuredClone(a);workflow(copy);
 const w=copy.review_wizard.workflow,active=reviewConflicts(copy);
 const history=w.conflicts??[];
 w.conflicts=[...history.filter(c=>!active.some(n=>n.id===c.id)).map(c=>({...c,status:'historical'})),...active.map(c=>({...history.find(h=>h.id===c.id),...c}))];
 return copy;
}
export function record(a,action,before,after){a.corrections.push({time:new Date().toISOString(),frame_t:workflow(a).time??undefined,action,before:structuredClone(before),after:structuredClone(after)});}

// Preview only data belonging to this exact frame: never copy people from another time.
export function framePreview(a,time){
 const w=workflow(a),saved=w.frames.find(f=>Math.abs(f.t-time)<.001);if(saved)return saved;
 const index=a.frames.findIndex(f=>Math.abs(f.t-time)<.001),source=a.frames[index];if(!source)return null;
 const people=source.detections.filter(d=>d.class_id===0).map(d=>{
  const bound=a.athletes.players.find(p=>athleteState(a,index,p.id).track_id===d.track_id),status=bound?athleteState(a,index,bound.id).status:'unknown';
  const excluded=a.identities[d.track_id]?.excluded||a.review_wizard?.decisions.some(c=>c.frame===index&&c.track_id===d.track_id&&c.kind==='outside');
  if(excluded)return {id:`T${d.track_id}`,track:d.track_id,bbox:[...d.bbox],point:[(d.bbox[0]+d.bbox[2])/2,d.bbox[3]],identity:null,identity_source:'unknown',non_player:true,source:'existing_exclusion'};
  return {id:`T${d.track_id}`,track:d.track_id,bbox:[...d.bbox],point:[(d.bbox[0]+d.bbox[2])/2,d.bbox[3]],identity:bound?.id??null,identity_source:status==='observed'?'human_legacy':status==='proposed'?'proposal':'unknown',source:'existing_detection'};
 });
 return {t:source.t,source_frame:index,people};
}
export const PERSON_REVIEW_STATES={proposal:'Proposta',confirmed:'Atleta confermata',excluded:'Esclusa',to_verify:'Posizione da verificare'};
const worldInMap=world=>Array.isArray(world)&&world.length===2&&world.every(Number.isFinite)&&world[0]>=-3&&world[0]<=12&&world[1]>=-3&&world[1]<=21;
// One review state per detection in this exact frame. Identity is optional:
// a saved position without a jersey stays to_verify, never becomes a
// confirmed athlete by itself. Exclusions are frame-local decisions.
export function personReview(a,p){
 const f=currentFrame(a);let world=null,projectable=false;
 if(f?.calibration&&!p.non_player&&p.placement?.source!=='human_unknown'){
  try{world=project(f.calibration.matrix,p.placement?.image??p.point);projectable=worldInMap(world);}catch{world=null;}
 }
 const placementConfirmed=!!p.placement&&p.placement.source!=='human_unknown'&&!!f?.calibration&&JSON.stringify(p.placement.matrix)===JSON.stringify(f.calibration.matrix)&&projectable;
 const identityConfirmed=['human','human_legacy'].includes(p.identity_source)&&!!p.identity;
 let state='proposal';
 if(p.non_player)state='excluded';
 else if(placementConfirmed&&(identityConfirmed||p.unrecognizable))state='confirmed';
 else if(p.placement||identityConfirmed||p.unrecognizable||p.identity_source==='proposal'||!projectable)state='to_verify';
 return {person:p,state,label:PERSON_REVIEW_STATES[state],world:projectable?world:null,projectable,placementConfirmed,identityConfirmed};
}
export const framePeopleReview=a=>(currentFrame(a)?.people??[]).map(p=>personReview(a,p));
export const unprojectablePeople=a=>framePeopleReview(a).filter(r=>r.state!=='excluded'&&!r.projectable);
function nextPendingPerson(a,afterId=null){
 const reviews=framePeopleReview(a),start=Math.max(0,reviews.findIndex(r=>r.person.id===afterId));
 const ordered=[...reviews.slice(start+1),...reviews.slice(0,start+1)];
 return ordered.find(r=>r.state==='proposal'||r.state==='to_verify'&&!r.placementConfirmed)?.person??null;
}
export function frameProgress(f){
 const excluded=f.people.filter(p=>p.non_player).length;
 const checked=f.people.filter(p=>!p.non_player&&(['human','human_legacy'].includes(p.identity_source)||p.unrecognizable)&&p.placement&&f.calibration&&JSON.stringify(p.placement.matrix)===JSON.stringify(f.calibration.matrix)).length;
 return {checked,excluded,pending:f.people.length-excluded-checked,total:f.people.length};
}
export function reviewFrame(a,time){
 const w=workflow(a),f=w.frames.find(f=>f.t===time);if(!f)throw Error('Fotogramma non presente nel lavoro.');
 w.time=f.t;w.selected=null;w.phase='review';w.camera={zoom:1,cx:.5,cy:.5};
}
export function chooseFrame(a,time){
 if(!Number.isFinite(time)||time<0)throw Error('Scegli un fotogramma valido.');
 const w=workflow(a);let f=w.frames.find(f=>Math.abs(f.t-time)<.00001);
 if(!f){
  const preview=framePreview(a,time);f=preview?structuredClone({...preview,t:time}):{t:time,source_frame:null,people:[]};
  w.frames.push(f);
 }
 w.time=f.t;w.selected=null;w.phase='calibrate';w.camera={zoom:1,cx:.5,cy:.5};
 return f;
}
export function calibrationDraft(a){
 const w=workflow(a),f=currentFrame(a);if(!f)throw Error('Scegli prima un fotogramma.');
 if(w.fieldDraft?.time===f.t)return w.fieldDraft.points;
 const previous=[...w.frames].reverse().find(p=>p.calibration);
 const points=f.calibration?.points??previous?.calibration.points??initialField(a);
 w.fieldDraft={time:f.t,points:structuredClone(points)};return w.fieldDraft.points;
}
export function confirmCalibration(a){
 const f=currentFrame(a),w=workflow(a),points=calibrationDraft(a),matrix=homography(points).map(n=>n===0?0:n),before=f.calibration??null;
 if(JSON.stringify(before?.points)!==JSON.stringify(points)){f.calibration={points:structuredClone(points),matrix,source:'human_confirmed',proposal_source:w.fieldDraft?.source??'previous',proposal_score_px:w.fieldDraft?.score_px??null,frame_t:f.t,net_enabled:w.net_enabled===true,net_height_m:w.net_enabled===true?(w.net_height_m??null):null,net:w.net_enabled===true&&w.fieldDraft?.net?structuredClone(w.fieldDraft.net):null};record(a,'workflow_calibration',before,f.calibration);}
 delete w.fieldDraft;w.phase='person';w.camera={zoom:1,cx:.5,cy:.5};
}
export function selectPerson(a,point,{radius=.015,phase='identity'}={}){
 if(!pointOK(point))throw Error('Clicca una persona dentro la foto.');
 const w=workflow(a),f=currentFrame(a);if(!f?.calibration)throw Error('Conferma prima il campo.');
 const boxes=f.people.filter(p=>p.bbox&&point[0]>=p.bbox[0]&&point[0]<=p.bbox[2]&&point[1]>=p.bbox[1]&&point[1]<=p.bbox[3]).sort((a,b)=>(a.bbox[2]-a.bbox[0])*(a.bbox[3]-a.bbox[1])-(b.bbox[2]-b.bbox[0])*(b.bbox[3]-b.bbox[1]));
 let p=boxes[0]??f.people.find(p=>Math.hypot(p.point[0]-point[0],p.point[1]-point[1])<radius);
 if(!p){let id=1;while(f.people.some(p=>p.id===`P${id}`))id++;p={id:`P${id}`,track:null,bbox:null,point:[...point],identity:null,identity_source:'unknown',source:'human_point'};f.people.push(p);record(a,'workflow_person',null,p);}
 w.selected=p.id;w.phase=phase;return p;
}
export function identify(a,team,jersey,role='unknown',allowCorrection=false,nextPhase='map'){
 if(!['near','far'].includes(team)||!Number.isInteger(jersey)||jersey<1||jersey>99||!['unknown','libero','player'].includes(role))throw Error('Indica squadra e maglia da 1 a 99.');
 const w=workflow(a),f=currentFrame(a),p=currentPerson(a);if(!p)throw Error('Scegli una persona nella foto.');
 let identity=identityList(a).find(q=>q.team===team&&q.jersey===jersey);
 const inherited=a.athletes.players.find(q=>q.id===p.identity);
 const alias=!identity&&inherited?.jersey===null&&inherited.team===team&&!w.identities.some(q=>q.id===inherited.id)?{id:inherited.id,team,jersey,role}:null;
 if(alias)identity=alias;
 if(['human','human_legacy'].includes(p.identity_source)&&p.identity!==identity?.id&&!allowCorrection)throw Error('Esiste già una conferma umana. Attiva “Correggi la conferma precedente” per cambiarla.');
 if(identity&&f.people.some(q=>q.id!==p.id&&q.identity===identity.id&&['human','human_legacy'].includes(q.identity_source)))throw Error('Questa maglia è già confermata su un’altra persona nel fotogramma.');
 const before={identity:p.identity,source:p.identity_source};if(alias)w.identities.push(alias);
 if(!identity){let id=`wf-${team}-${jersey}`,suffix=1;while(identityList(a).some(p=>p.id===id))id=`wf-${team}-${jersey}-${suffix++}`;identity={id,team,jersey,role};w.identities.push(identity);}
 else if(role!=='unknown'){
  let local=w.identities.find(q=>q.id===identity.id);if(!local){local={id:identity.id,team,jersey,role};w.identities.push(local);}else local.role=role;
 }
 p.identity=identity.id;p.identity_source='human';delete p.unrecognizable;delete p.non_player;delete p.exclusion;record(a,'workflow_identity',before,{identity:identity.id,team,jersey,role});w.phase=nextPhase;return identity;
}
export function markNonPlayer(a,allowCorrection=false){
 const w=workflow(a),f=currentFrame(a),p=currentPerson(a);if(!p)throw Error('Scegli una persona.');
 if(p.non_player)return p;
 if(['human','human_legacy'].includes(p.identity_source)&&!allowCorrection)throw Error('Esiste già una conferma umana. Attiva “Correggi la conferma precedente” per escludere questa persona.');
 const before=structuredClone(p);
 // Keep the detection, its provenance and the human choice in this frame.
 // Previous identity/placement are retained for an exact restore; nothing
 // is propagated to another frame without a reliable association.
 p.exclusion={decision:'excluded',frame_t:f.t,source:p.source??null,score:p.score??null,bbox:p.bbox?[...p.bbox]:null,point:[...p.point],previous:{identity:p.identity,identity_source:p.identity_source,placement:p.placement?structuredClone(p.placement):null,unrecognizable:!!p.unrecognizable}};
 p.non_player=true;p.identity=null;p.identity_source='unknown';delete p.unrecognizable;delete p.placement;
 delete w.positionDraft;delete w.identityDraft;w.phase='person';
 record(a,'workflow_non_player',before,{person:p.id,non_player:true,exclusion:structuredClone(p.exclusion)});
 return p;
}
export function restorePerson(a){
 const w=workflow(a),p=currentPerson(a);if(!p)throw Error('Scegli una persona.');
 if(!p.non_player)return p;
 const before=structuredClone(p),previous=p.exclusion?.previous;
 p.non_player=false;delete p.non_player;
 if(previous){p.identity=previous.identity??null;p.identity_source=previous.identity_source??'unknown';if(previous.placement)p.placement=structuredClone(previous.placement);if(previous.unrecognizable)p.unrecognizable=true;}
 delete p.exclusion;w.phase='person';
 record(a,'workflow_restore_person',before,{person:p.id,non_player:false});
 return p;
}
export function markUnrecognizable(a){
 const p=currentPerson(a);if(!p)throw Error('Scegli una persona.');if(p.identity_source==='human_legacy'||p.identity_source==='human')throw Error('Questa persona è già confermata. Correggi esplicitamente la sua identità.');
 const before={identity:p.identity,source:p.identity_source};p.identity=null;p.identity_source='unknown';p.unrecognizable=true;delete p.non_player;record(a,'workflow_unknown_identity',before,{person:p.id});workflow(a).phase='person';
}

export function positionDraft(a){
 const w=workflow(a),f=currentFrame(a),p=currentPerson(a);if(!p||!f?.calibration)return null;
 if(w.positionDraft?.time===f.t&&w.positionDraft.person===p.id)return w.positionDraft;
 const image=p.placement?.image??p.point;
 w.positionDraft={time:f.t,person:p.id,image:[...image],world:project(f.calibration.matrix,image),source:p.placement?.image?p.placement.source:'foot_projection'};return w.positionDraft;
}
export function placeOnMap(a,world){
 if(!Array.isArray(world)||world.length!==2||!world.every(Number.isFinite)||world[0]<-3||world[0]>12||world[1]<-3||world[1]>21)throw Error('Clicca dentro la pianta, compresa l’area esterna al campo.');
 const f=currentFrame(a),draft=positionDraft(a);if(!draft)throw Error('Scegli prima una persona.');
 const image=project(inverse(f.calibration.matrix),world);
 if(!pointOK(image))throw Error('Quel punto cade fuori dalla foto. Scegli un punto visibile oppure indica posizione sconosciuta.');
 draft.world=[...world];draft.image=image;draft.source='human_map';return draft;
}
export function placeOnPhoto(a,image){
 if(!pointOK(image))throw Error('Scegli un punto dentro la foto.');const draft=positionDraft(a);if(!draft)throw Error('Scegli prima una persona.');
 draft.image=[...image];draft.world=project(currentFrame(a).calibration.matrix,image);draft.source='human_photo';return draft;
}
export function confirmPosition(a,unknown=false,advance=false){
 const f=currentFrame(a),p=currentPerson(a),draft=positionDraft(a);if(!p||!draft)throw Error('Scegli prima una persona.');
 if(p.non_player)throw Error('Persona esclusa: ripristinala prima di posizionarla.');
 if(!unknown&&(draft.world[0]<-3||draft.world[0]>12||draft.world[1]<-3||draft.world[1]>21))throw Error('La posizione è fuori dalla pianta: correggila o indica posizione sconosciuta.');
 const before=p.placement??null;
 p.placement=unknown?{image:null,world:null,source:'human_unknown',matrix:[...f.calibration.matrix]}:{image:[...draft.image],world:[...draft.world],source:draft.source==='foot_projection'?'human_confirmed_projection':draft.source,matrix:[...f.calibration.matrix]};
 record(a,'workflow_position',before,{person:p.id,...p.placement});delete workflow(a).positionDraft;workflow(a).phase='person';
 if(advance){const next=nextPendingPerson(a,p.id);if(next)workflow(a).selected=next.id;}
 return p;
}
// Single person-review save: optional identity plus position, then next
// pending detection in the same frame. Ball is deliberately outside.
export function savePersonReview(a,{team='near',jersey=null,role='unknown',allowCorrection=false,unrecognizable=false,positionUnknown=false}={}){
 const p=currentPerson(a);if(!p)throw Error('Scegli una persona.');
 if(p.non_player)throw Error('Persona esclusa: ripristinala prima di salvarla.');
 if(jersey!==null&&jersey!==undefined&&jersey!=='')identify(a,team,Number(jersey),role,allowCorrection,'person');
 else if(unrecognizable&&!['human','human_legacy'].includes(p.identity_source))markUnrecognizable(a);
 workflow(a).phase='person';
 return confirmPosition(a,positionUnknown,true);
}
export function mappedPeople(a){
 const f=currentFrame(a),w=workflow(a);if(!f?.calibration)return [];
 return f.people.flatMap(p=>{
  if(p.non_player)return [];
  const draft=['person','identity','map'].includes(w.phase)&&w.selected===p.id&&w.positionDraft?.time===f.t&&w.positionDraft.person===p.id?w.positionDraft:null;
  if(p.placement?.source==='human_unknown'&&!draft)return [];
  const image=draft?.image??p.placement?.image??p.point;
  try{const world=project(f.calibration.matrix,image);return worldInMap(world)?[{...p,image,world,confirmed:!!p.placement&&!draft&&JSON.stringify(p.placement.matrix)===JSON.stringify(f.calibration.matrix),review_state:personReview(a,p).state}]:[];}catch{return [];}
 });
}
