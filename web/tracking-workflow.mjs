import {initializeReview} from './tracking.mjs';
import {ensureAthletes,athleteState} from './athletes.mjs';
import {metadata} from './review-wizard.mjs';
import {homography,project} from './project.mjs';
import {inverse,initialField} from './court-setup.mjs';
import {reviewConflicts} from './review-data.mjs';
import {resolveCourtOrientation,courtOrientationProposal} from './court-orientation.mjs';

export const WORKFLOW_KEY='rallylab-tracking-workflow-v1';
export const PHASES=['video','frame','calibrate','person','people_done','ball','identity','map','review','rally','touches','summary'];
// Distinct screens after person review: completion, rally choice, one
// touch at a time, then summary/export. Legacy identity/map/review
// phases reopen in their person-review screens.
export const VISIBLE_STEPS=['Video','Fotogramma','Campo','Persone','Palla','Scambio','Tocchi','Riepilogo'];
export const visibleStep=phase=>({video:0,frame:1,calibrate:2,person:3,people_done:3,identity:3,map:3,ball:4,review:5,rally:5,touches:6,summary:7}[phase]??0);
export const TITLES=['Scegli il video','Scegli il fotogramma','Controlla il campo che ho rilevato','Rivedi le persone','Persone completate','Genera la traiettoria della palla','Rivedi le persone','Rivedi le persone','Controlla tutto','Scegli lo scambio','Rivedi i tocchi','Riepilogo ed esporta'];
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
 for(const p of w.identities){if(typeof p.id!=='string'||!p.id||localIDs.has(p.id)||!['near','far'].includes(p.team)||!Number.isInteger(p.jersey)||p.jersey<1||p.jersey>99||!['unknown','libero','player'].includes(p.role)||['name','nickname'].some(k=>p[k]!==undefined&&(typeof p[k]!=='string'||p[k].length>80))||p.stable_note!==undefined&&(typeof p.stable_note!=='string'||p.stable_note.length>500))throw Error('Identità di lavoro non valida.');localIDs.add(p.id);identityIDs.add(p.id);}
 if(w.show_labels!==undefined&&typeof w.show_labels!=='boolean')throw Error('Visibilità etichette non valida.');
 if(w.map_rotation_deg!==undefined&&w.map_rotation_deg!==null&&![0,90,180,270].includes(w.map_rotation_deg))throw Error('Rotazione mappa non valida.');
 if(w.tracking&&(w.tracking.version!==1||!Array.isArray(w.tracking.analyzed_times)||!w.tracking.analyzed_times.every(t=>a.frames.some(f=>f.t===t))||!Array.isArray(w.tracking.issues)||w.tracking.issues.some(i=>!['lost','ambiguous'].includes(i.kind)||!Number.isFinite(i.t)||!identityIDs.has(i.identity)||!Array.isArray(i.candidates))))throw Error('Proposte di continuità non valide.');
 if(w.tracking_decisions&&(!Array.isArray(w.tracking_decisions)||w.tracking_decisions.some(d=>!Number.isFinite(d.t)||!identityIDs.has(d.identity)||d.source!=='human'||d.reason!=='not_located')))throw Error('Decisioni di continuità non valide.');
 if(w.person_links!==undefined&&(!Array.isArray(w.person_links)||w.person_links.length>10000||w.person_links.some(l=>!l||typeof l.id!=='string'||!l.id||!['proposed','same','different','undetermined'].includes(l.status)||!['tracker','identity_proposal','human'].includes(l.source??'human')||[l.a,l.b].some(r=>!r||!Number.isFinite(r.t)||r.t<0||r.person!==null&&r.person!==undefined&&typeof r.person!=='string'||r.track!==null&&r.track!==undefined&&!Number.isInteger(r.track)))))throw Error('Collegamenti persone non validi.');
 const times=new Set();for(const f of w.frames){
  if(!Number.isFinite(f.t)||f.t<0||times.has(f.t)||!Array.isArray(f.people)||f.people.length>500)throw Error('Fotogramma di lavoro non valido.');times.add(f.t);
  if(f.source_frame!==null&&(!Number.isInteger(f.source_frame)||!a.frames[f.source_frame]||Math.abs(a.frames[f.source_frame].t-f.t)>=.001))throw Error('Riferimento al fotogramma originale non valido.');
  if(f.calibration?.court_orientation!==undefined){const o=f.calibration.court_orientation;if(!o||!['end','side'].includes(o.camera_view)||!['near','far','left','right'].includes(o.team_a_view_half)||!['y0','y18'].includes(o.team_a_physical_half)||!['y0','y18'].includes(o.team_b_physical_half)||o.team_a_physical_half===o.team_b_physical_half)throw Error('Orientamento campo non valido.');}
  if(f.calibration){const expected=homography(f.calibration.points);if(!Array.isArray(f.calibration.matrix)||f.calibration.matrix.length!==9||!f.calibration.matrix.every(Number.isFinite)||expected.some((n,i)=>Math.abs(n-f.calibration.matrix[i])>1e-7*Math.max(1,Math.abs(n))))throw Error('Campo di lavoro non valido.');}
  const ids=new Set();for(const p of f.people){if(typeof p.id!=='string'||ids.has(p.id)||!pointOK(p.point)||p.bbox&&(!Array.isArray(p.bbox)||p.bbox.length!==4||!p.bbox.every(n=>Number.isFinite(n)&&n>=0&&n<=1)))throw Error('Persona di lavoro non valida.');ids.add(p.id);
   if(p.non_player!==undefined&&typeof p.non_player!=='boolean'||p.non_player&&(p.identity!==null||p.placement))throw Error('Classificazione della persona non valida.');
   if(p.exclusion!==undefined&&(!p.exclusion||typeof p.exclusion!=='object'||Array.isArray(p.exclusion)))throw Error('Esclusione della persona non valida.');
   if(p.review_card!==undefined){const c=p.review_card;if(!c||typeof c!=='object'||Array.isArray(c)||!['near','far','unknown'].includes(c.team??'unknown')||c.jersey!==null&&c.jersey!==undefined&&(!Number.isInteger(c.jersey)||c.jersey<1||c.jersey>99)||['name','nickname'].some(k=>c[k]!==undefined&&(typeof c[k]!=='string'||c[k].length>80))||['detection_note'].some(k=>c[k]!==undefined&&(typeof c[k]!=='string'||c[k].length>500))||c.skipped!==undefined&&typeof c.skipped!=='boolean'||c.participation!==undefined&&!['athlete','non_participant','undetermined'].includes(c.participation))throw Error('Scheda persona non valida.');}
   if(p.placement&&(p.placement.image!==null&&!pointOK(p.placement.image)||p.placement.world!==null&&(!Array.isArray(p.placement.world)||p.placement.world.length!==2||!p.placement.world.every(Number.isFinite))))throw Error('Posizione di lavoro non valida.');
   if(p.identity!==null&&!identityIDs.has(p.identity)||!['human','human_legacy','proposal','unknown'].includes(p.identity_source))throw Error('Collegamento identità non valido.');
  }
 }
 if(w.time!==null&&(!Number.isFinite(w.time)||!times.has(w.time)))throw Error('Fotogramma corrente non valido.');
 if(['calibrate','person','people_done','ball','identity','map','review','rally','touches','summary'].includes(w.phase)&&w.time===null)throw Error('Scegli prima un fotogramma.');
 const active=w.frames.find(f=>f.t===w.time);
 if(['person','people_done','ball','identity','map','rally','touches','summary'].includes(w.phase)&&!active?.calibration)throw Error('Conferma prima il campo.');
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
 const reviewed=f.people.filter(p=>p.non_player||p.review_card&&!p.review_card.skipped).length;
 return {checked,excluded,reviewed,pending:f.people.length-excluded-checked,total:f.people.length};
}
// Completion is scoped to the chosen frames (or the explicitly saved
// interval scope), never to the whole video. A person is reviewed when
// excluded or when a non-skipped review card was saved.
export function personReviewed(p){return !!p.non_player||!!(p.review_card&&!p.review_card.skipped);}
export function peopleReviewCompletion(a){
 const w=workflow(a),frames=[...w.frames].sort((x,y)=>x.t-y.t);
 const total=frames.reduce((n,f)=>n+f.people.length,0);
 const reviewed=frames.reduce((n,f)=>n+f.people.filter(personReviewed).length,0);
 const scope=w.person_review_scope?.kind==='interval'&&Number.isFinite(w.person_review_scope.start)&&Number.isFinite(w.person_review_scope.end)
  ?{kind:'interval',start:w.person_review_scope.start,end:w.person_review_scope.end}
  :frames.length<=1?{kind:'frame',t:frames[0]?.t??w.time}:{kind:'frames',times:frames.map(f=>f.t)};
 return {complete:total>0&&reviewed===total,total,reviewed,pending:total-reviewed,frames:frames.length,scope};
}
export function nextPendingPersonAcrossFrames(a){
 const w=workflow(a);
 for(const f of [...w.frames].sort((x,y)=>x.t-y.t)){
  const p=f.people.find(q=>!personReviewed(q));
  if(p)return {frame:f,person:p};
 }
 return null;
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
  applyPersonLinks(a,f);w.frames.push(f);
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
export function confirmCalibration(a,orientationChoice=null){
 const f=currentFrame(a),w=workflow(a),points=calibrationDraft(a),matrix=homography(points).map(n=>n===0?0:n),before=f.calibration??null;
 // Camera view and team A initial half are explicit user answers.
 // Team A/B identity is stable: only the initial half can change
 // (for example after a set change), never the identity records.
 const choice=orientationChoice??w.fieldDraft?.court_orientation_choice??null;
 const proposal=courtOrientationProposal(points);
 const orientation=resolveCourtOrientation(points,choice?{cameraView:choice.cameraView??choice.camera_view,teamAViewHalf:choice.teamAViewHalf??choice.team_a_view_half,nearSideline:choice.nearSideline??choice.near_sideline,source:choice.source??'human'}:{cameraView:proposal.cameraView,teamAViewHalf:proposal.teamAViewHalfDefault,source:'proposal'});
 if(orientation.needs_reconfirmation){
  // Draft only: keep fieldDraft and every previous calibration/annotation
  // untouched until the user resolves the mirrored corner order.
  const chosen=orientation.near_sideline==='x9'?'3–2':'4–1',expected=orientation.expected_near_sideline==='x9'?'3–2':'4–1';
  throw Error(`Calibrazione non confermata: hai indicato il bordo ${chosen} come vicino alla telecamera, ma con l’ordine degli angoli 1–4 il bordo vicino coerente è ${expected}. Correggi il bordo vicino o l’ordine degli angoli; la bozza e i dati precedenti sono conservati.`);
 }
 if(JSON.stringify(before?.points)!==JSON.stringify(points)||JSON.stringify(before?.court_orientation)!==JSON.stringify(orientation)){f.calibration={points:structuredClone(points),matrix,source:'human_confirmed',proposal_source:w.fieldDraft?.source??'previous',proposal_score_px:w.fieldDraft?.score_px??null,frame_t:f.t,court_orientation:orientation,net_enabled:w.net_enabled===true,net_height_m:w.net_enabled===true?(w.net_height_m??null):null,net:w.net_enabled===true&&w.fieldDraft?.net?structuredClone(w.fieldDraft.net):null};record(a,'workflow_calibration',before,f.calibration);}
 w.court_orientation=structuredClone(orientation);
 delete w.fieldDraft;w.phase='person';w.auto_select_person=true;w.camera={zoom:1,cx:.5,cy:.5};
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
export function markNonPlayer(a,allowCorrection=false,{advance=false}={}){
 const w=workflow(a),f=currentFrame(a),p=currentPerson(a);if(!p)throw Error('Scegli una persona.');
 if(p.non_player)return p;
 if(['human','human_legacy'].includes(p.identity_source)&&!allowCorrection)throw Error('Esiste già una conferma umana. Attiva “Correggi la conferma precedente” per escludere questa persona.');
 const before=structuredClone(p);
 // Keep the detection, its provenance and the human choice in this frame.
 // Previous identity/placement are retained for an exact restore; nothing
 // is propagated to another frame without a reliable association.
 p.exclusion={decision:'excluded',participation:'non_participant',label:'Non partecipa al gioco',frame_t:f.t,source:p.source??null,score:p.score??null,bbox:p.bbox?[...p.bbox]:null,point:[...p.point],previous:{identity:p.identity,identity_source:p.identity_source,placement:p.placement?structuredClone(p.placement):null,unrecognizable:!!p.unrecognizable}};
 p.non_player=true;p.identity=null;p.identity_source='unknown';delete p.unrecognizable;delete p.placement;
 p.review_card={...(p.review_card??{}),team:p.review_card?.team??'unknown',jersey:p.review_card?.jersey??null,participation:'non_participant',skipped:false};
 delete w.positionDraft;delete w.identityDraft;if(w.phase!=='review')w.phase='person';
 record(a,'workflow_non_player',before,{person:p.id,non_player:true,exclusion:structuredClone(p.exclusion)});
 if(advance){const next=nextPendingPerson(a,p.id);if(next)w.selected=next.id;}
 return p;
}
export function restorePerson(a){
 const w=workflow(a),p=currentPerson(a);if(!p)throw Error('Scegli una persona.');
 if(!p.non_player)return p;
 const before=structuredClone(p),previous=p.exclusion?.previous;
 p.non_player=false;delete p.non_player;
 if(previous){p.identity=previous.identity??null;p.identity_source=previous.identity_source??'unknown';if(previous.placement)p.placement=structuredClone(previous.placement);if(previous.unrecognizable)p.unrecognizable=true;}
 delete p.exclusion;if(p.review_card)p.review_card={...p.review_card,participation:'undetermined'};if(w.phase!=='review')w.phase='person';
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
// Single person-review save: editable card (team may stay unknown,
// jersey/name/nickname optional, detection note separate from the
// stable identity note) plus position. Nothing propagates to other
// detections without a user-confirmed identity link. Ball is outside.
export function personCard(a,p){
 const identity=identityList(a).find(i=>i.id===p?.identity),c=p?.review_card??{};
 return {team:c.team??identity?.team??'unknown',jersey:c.jersey??identity?.jersey??null,
  name:c.name??identity?.name??'',nickname:c.nickname??identity?.nickname??'',
  detection_note:c.detection_note??'',stable_note:identity?.stable_note??'',skipped:!!c.skipped,participation:p?.non_player?'non_participant':c.participation??(identity?'athlete':'undetermined')};
}
export function jerseySuggestions(a,team){
 const out=new Map();
 for(const i of identityList(a))if(i.team===team&&i.jersey)out.set(i.jersey,{jersey:i.jersey,role:i.is_libero?'libero':i.role??'unknown',name:i.name??'',nickname:i.nickname??'',source:'identity'});
 for(const i of a.athletes?.players??[])if(i.team===team)for(const j of [i.jersey,i.starter_jersey])if(j&&!out.has(j))out.set(j,{jersey:j,role:i.is_libero?'libero':'unknown',name:'',nickname:'',source:'lineup'});
 return [...out.values()].sort((x,y)=>x.jersey-y.jersey);
}
const cleanText=(v,max)=>String(v??'').trim().slice(0,max);
export function savePersonReview(a,{team='unknown',jersey=null,role='unknown',allowCorrection=false,unrecognizable=false,positionUnknown=false,name='',nickname='',detectionNote='',stableNote='',advance=true,participation='athlete'}={}){
 const w=workflow(a),f=currentFrame(a),p=currentPerson(a),keepPhase=w.phase;if(!p)throw Error('Scegli una persona.');
 if(p.non_player)throw Error('Persona esclusa: ripristinala prima di salvarla.');
 if(!['near','far','unknown'].includes(team))throw Error('Squadra non valida.');
 if(!['athlete','undetermined'].includes(participation))throw Error('Partecipazione non valida: usa Non partecipa al gioco per arbitro, staff o panchina.');
 const jerseyValue=jersey===null||jersey===undefined||jersey===''?null:Number(jersey);
 if(jerseyValue!==null&&(!Number.isInteger(jerseyValue)||jerseyValue<1||jerseyValue>99))throw Error('Maglia da 1 a 99 oppure vuota.');
 if(jerseyValue!==null&&team==='unknown')throw Error('Per collegare una maglia scegli anche la squadra, oppure lascia la maglia vuota.');
 const before=structuredClone(p);
 if(jerseyValue!==null)identify(a,team,jerseyValue,role,allowCorrection,keepPhase==='review'?'review':'person');
 else if(unrecognizable&&!['human','human_legacy'].includes(p.identity_source))markUnrecognizable(a);
 w.phase=keepPhase==='review'?'review':'person';
 // Card fields live on this detection; stable fields only on the
 // confirmed identity record, so an unlinked note never propagates.
 p.review_card={team,jersey:jerseyValue,name:cleanText(name,80),nickname:cleanText(nickname,80),detection_note:cleanText(detectionNote,500),skipped:false,participation};
 const identity=identityList(a).find(i=>i.id===p.identity);
 if(identity&&['human','human_legacy'].includes(p.identity_source)){
  let local=w.identities.find(i=>i.id===identity.id);
  if(!local){local={id:identity.id,team:identity.team,jersey:identity.jersey,role:identity.role??'unknown'};w.identities.push(local);}
  // Reusing an already-tagged identity never blanks its saved fields.
  if(p.review_card.name)local.name=p.review_card.name;if(p.review_card.nickname)local.nickname=p.review_card.nickname;if(cleanText(stableNote,500))local.stable_note=cleanText(stableNote,500);
 }
 record(a,'workflow_person_card',before,{person:p.id,review_card:structuredClone(p.review_card),identity:p.identity});
 // Without a confirmed court (Controlla tutto on analyzed frames) the
 // card still saves; position stays explicitly unconfirmed.
 if(!f?.calibration){if(advance){const next=nextPendingPerson(a,p.id);if(next)w.selected=next.id;}w.phase=keepPhase==='review'?'review':'person';return p;}
 const saved=confirmPosition(a,positionUnknown,advance);if(keepPhase==='review')w.phase='review';return saved;
}
export function adjacentPerson(a,delta=1,{skip=false}={}){
 const w=workflow(a),f=currentFrame(a);if(!f?.people.length)return null;
 const index=Math.max(0,f.people.findIndex(p=>p.id===w.selected));
 if(skip){const p=f.people[index];p.review_card={...personCard(a,p),detection_note:p.review_card?.detection_note??'',skipped:true};record(a,'workflow_person_skip',null,{person:p.id});}
 const next=f.people[(index+delta+f.people.length)%f.people.length];
 w.selected=next.id;delete w.positionDraft;delete w.identityDraft;if(w.phase!=='review')w.phase='person';return next;
}
// --- Cross-frame association proposals ---------------------------------
// A tracker ID or an identity proposal only *proposes* that two
// detections are the same athlete. The user decides: same, different
// or undetermined. Separating a wrong link keeps every other
// correction (card, notes, placement, exclusion) intact.
export const personRef=(t,p)=>({t,person:p?.id??null,track:p?.track??null});
const refKey=r=>`${r.t}|${r.person??''}|${r.track??''}`;
export function personLinkBetween(a,x,y){
 const w=workflow(a);return (w.person_links??[]).find(l=>(refKey(l.a)===refKey(x)&&refKey(l.b)===refKey(y))||(refKey(l.a)===refKey(y)&&refKey(l.b)===refKey(x)))??null;
}
export function associationCandidates(a){
 const w=workflow(a),f=currentFrame(a),p=currentPerson(a);if(!f||!p)return [];
 const mine=personRef(f.t,p),seen=new Map();
 const add=(ref,bbox,source,extra={})=>{if(refKey(ref)===refKey(mine)||!bbox)return;
  const link=personLinkBetween(a,mine,ref),key=refKey(ref);
  if(!seen.has(key))seen.set(key,{ref,t:ref.t,person_id:ref.person,track:ref.track,bbox:[...bbox],source,
   link_status:link?.status??'proposed',link_id:link?.id??null,...extra});};
 for(const frame of w.frames)for(const q of frame.people){
  if(q.non_player)continue;
  if(p.track!==null&&q.track===p.track)add(personRef(frame.t,q),q.bbox,'tracker',{identity:q.identity,identity_source:q.identity_source,state:frame.t===w.time?personReview(a,q).state:null});
  else if(p.identity&&q.identity===p.identity)add(personRef(frame.t,q),q.bbox,['human','human_legacy'].includes(q.identity_source)?'confirmed_identity':'identity_proposal',{identity:q.identity,identity_source:q.identity_source});
 }
 if(p.track!==null){
  for(const frame of a.frames??[])for(const d of frame.detections??[])if(d.class_id===0&&d.track_id===p.track&&!a.identities?.[d.track_id]?.excluded)
   add({t:frame.t,person:`T${d.track_id}`,track:d.track_id},d.bbox,'tracker',{});
  for(const frame of a.person_proposals?.frames??[])for(const q of frame.people??[])if(q.track_id===p.track)
   add({t:frame.t,person:q.id??`T${q.track_id}`,track:q.track_id},q.bbox,'tracker',{});
 }
 // Confirmed human links stay visible even without tracker support.
 for(const link of w.person_links??[]){
  const other=refKey(link.a)===refKey(mine)?link.b:refKey(link.b)===refKey(mine)?link.a:null;if(!other)continue;
  const frame=w.frames.find(fr=>fr.t===other.t),q=frame?.people.find(x=>x.id===other.person);
  if(q)add(other,q.bbox,'human_link',{identity:q.identity,identity_source:q.identity_source});
 }
 return [...seen.values()].sort((x,y)=>x.t-y.t);
}
function findRefPerson(a,ref){const w=workflow(a),f=w.frames.find(fr=>fr.t===ref.t);return f?.people.find(q=>q.id===ref.person)??null;}
export function decidePersonLink(a,otherRef,decision){
 if(!['same','different','undetermined'].includes(decision))throw Error('Scelta di associazione non valida.');
 const w=workflow(a),f=currentFrame(a),p=currentPerson(a);if(!f||!p)throw Error('Scegli una persona.');
 const mine=personRef(f.t,p),other=findRefPerson(a,otherRef);
 if(decision==='same'&&other&&p.identity&&other.identity&&p.identity!==other.identity&&['human','human_legacy'].includes(p.identity_source)&&['human','human_legacy'].includes(other.identity_source))
  throw Error('Entrambe hanno identità confermate diverse: correggi prima una delle due, poi collega.');
 w.person_links??=[];
 let link=personLinkBetween(a,mine,otherRef);
 const before=link?structuredClone(link):null;
 if(!link){link={id:`link-${w.person_links.length+1}-${Math.round(f.t*1000)}-${p.id}`,a:mine,b:{t:otherRef.t,person:otherRef.person??null,track:otherRef.track??null},source:'tracker',status:'proposed'};w.person_links.push(link);}
 link.status=decision;link.decided_by='human';link.decided_at=new Date().toISOString();
 if(decision==='same'){
  // A user-confirmed link is the only route for identity to travel.
  const donor=other&&['human','human_legacy'].includes(other.identity_source)&&other.identity?other:p;
  const target=donor===other?p:other;
  if(target&&donor.identity&&!target.non_player&&(target.identity!==donor.identity||target.identity_source==='proposal')){
   target.identity=donor.identity;target.identity_source='human';target.identity_via_link=link.id;delete target.unrecognizable;delete target.tracking_rejected;
  }
 }else{
  // Separate: undo only what this link itself propagated.
  for(const q of [p,other])if(q&&q.identity_via_link===link.id){q.identity=null;q.identity_source='unknown';delete q.identity_via_link;}
  if(decision==='different'&&p.identity_source==='proposal'&&other?.identity===p.identity){p.tracking_rejected=p.identity;p.identity=null;p.identity_source='unknown';}
 }
 record(a,'workflow_person_link',before,structuredClone(link));
 workflow(a);return link;
}
export function applyPersonLinks(a,frame){
 const w=workflow(a);
 for(const q of frame.people){
  if(q.non_player||['human','human_legacy'].includes(q.identity_source))continue;
  for(const link of w.person_links??[]){
   if(link.status!=='same')continue;
   const mine=personRef(frame.t,q),otherRef=refKey(link.a)===refKey(mine)?link.b:refKey(link.b)===refKey(mine)?link.a:null;if(!otherRef)continue;
   const donor=findRefPerson(a,otherRef);
   if(donor?.identity&&['human','human_legacy'].includes(donor.identity_source)){q.identity=donor.identity;q.identity_source='human';q.identity_via_link=link.id;break;}
  }
 }
 return frame;
}
export function mappedPeople(a){
 const f=currentFrame(a),w=workflow(a);if(!f?.calibration)return [];
 return f.people.flatMap(p=>{
  if(p.non_player)return [];
  const draft=['person','identity','map','review'].includes(w.phase)&&w.selected===p.id&&w.positionDraft?.time===f.t&&w.positionDraft.person===p.id?w.positionDraft:null;
  if(p.placement?.source==='human_unknown'&&!draft)return [];
  const image=draft?.image??p.placement?.image??p.point;
  try{const world=project(f.calibration.matrix,image);return worldInMap(world)?[{...p,image,world,confirmed:!!p.placement&&!draft&&JSON.stringify(p.placement.matrix)===JSON.stringify(f.calibration.matrix),review_state:personReview(a,p).state}]:[];}catch{return [];}
 });
}

// Guided next-case review: exactly one unresolved question at a time,
// derived from saved decisions so answered questions are never re-asked.
export function identityUsage(a,{team=null,jersey=null,identityId=null}={}){
 const w=workflow(a),identity=identityId?identityList(a).find(i=>i.id===identityId):identityList(a).find(i=>i.team===team&&i.jersey===Number(jersey));
 if(!identity)return {identity:null,uses:[],sameFrame:[],otherFrames:[]};
 const uses=[];
 for(const f of w.frames)for(const q of f.people)
  if(q.identity===identity.id&&['human','human_legacy'].includes(q.identity_source))
   uses.push({t:f.t,person:q.id,current:f.t===w.time&&q.id===w.selected,same_frame:f.t===w.time});
 return {identity,uses,sameFrame:uses.filter(u=>u.same_frame&&!u.current),otherFrames:uses.filter(u=>!u.same_frame)};
}
export function personQuestion(a){
 const f=currentFrame(a),p=currentPerson(a);
 if(!f||!p)return {step:'done',person:null,t:f?.t??null};
 const card=p.review_card,decided=card&&!card.skipped;
 if(p.non_player)return {step:'done',person:p.id,t:f.t};
 if(!decided)return {step:'participation',person:p.id,t:f.t};
 if(f.calibration&&!personReview(a,p).placementConfirmed&&p.placement?.source!=='human_unknown')
  return {step:'position',person:p.id,t:f.t};
 if(associationCandidates(a).some(c=>c.link_status==='proposed'))
  return {step:'comparison',person:p.id,t:f.t};
 return {step:'done',person:p.id,t:f.t};
}
