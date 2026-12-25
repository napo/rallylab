import {initializeReview} from './tracking.mjs';
import {ensureAthletes,athleteState,bindAthlete,proposeTracking,validateAthletes} from './athletes.mjs';
import {reviewFrameData,reviewIdentities} from './review-data.mjs';

// Separate a static court diagram from the path followed by one player.
export const COURT_LAYOUT=[4,3,2,5,6,1];
export const ROTATION_ORDER=[1,6,5,4,3,2];
export const SAVE_KEY='rallylab-athlete-review-v1';
export const STEPS=['Formazione iniziale','Riconosci le persone','Conferma le proposte','Risolvi le eccezioni','Riepilogo'];
export const playerName=p=>`${p.team==='near'?'Vicina':'Lontana'} · posto ${p.rotation_slot} · ${p.jersey===null?'maglia ?':'#'+p.jersey}${p.is_libero?' · libero':''}`;
export function cropRectangle(bbox,width,height,padding=.22){
 const [x1,y1,x2,y2]=bbox,dx=(x2-x1)*padding,dy=(y2-y1)*padding;
 const x=Math.max(0,x1-dx)*width,y=Math.max(0,y1-dy)*height;
 return {x,y,width:Math.min(width,(x2+dx)*width)-x,height:Math.min(height,(y2+dy)*height)-y};
}
export function previewWindow(camera={}){
 const zoom=Number.isFinite(camera.zoom)?Math.max(1,Math.min(6,camera.zoom)):1,size=1/zoom;
 const cx=Math.max(size/2,Math.min(1-size/2,Number.isFinite(camera.cx)?camera.cx:.5));
 const cy=Math.max(size/2,Math.min(1-size/2,Number.isFinite(camera.cy)?camera.cy:.5));
 return {zoom,cx,cy,x:cx-size/2,y:cy-size/2,width:size,height:size};
}
// Frame the whole person with a little context; keep the camera inside the image.
export function personPreview(bbox){
 const [x1,y1,x2,y2]=bbox;
 return previewWindow({zoom:1/Math.max((x2-x1)*1.6,(y2-y1)*1.6,.001),cx:(x1+x2)/2,cy:(y1+y2)/2});
}
export function zoomPreview(camera,zoom,anchor=[.5,.5]){
 const before=previewWindow(camera),after=previewWindow({zoom});
 return previewWindow({zoom:after.zoom,cx:before.x+anchor[0]*before.width+(.5-anchor[0])*after.width,cy:before.y+anchor[1]*before.height+(.5-anchor[1])*after.height});
}
export function videoTime(a,index,offset){return a.frames[index].t-offset;}
export function frameReady(a,index,offset,video,matched){
 return !!(matched&&a?.frames[index]&&video.readyState>=2&&!video.seeking&&video.videoWidth>0&&Math.abs(video.currentTime-videoTime(a,index,offset))<.075);
}
export function personAt(a,index,point){
 return a.frames[index].detections.filter(d=>d.class_id===0&&point[0]>=d.bbox[0]&&point[0]<=d.bbox[2]&&point[1]>=d.bbox[1]&&point[1]<=d.bbox[3])
  .sort((a,b)=>(a.bbox[2]-a.bbox[0])*(a.bbox[3]-a.bbox[1])-(b.bbox[2]-b.bbox[0])*(b.bbox[3]-b.bbox[1]))[0]??null;
}
export function metadata(a){
 a.review_wizard??={version:1,decisions:[],appearance:[],unlocated:[]};
 const m=a.review_wizard;
 if(m.version!==1||!['decisions','appearance','unlocated'].every(k=>Array.isArray(m[k])))throw Error('Dati del wizard non supportati.');
 return m;
}
function record(a,index,action,before,after){a.corrections.push({time:new Date().toISOString(),frame_t:a.frames[index].t,action,before:structuredClone(before),after:structuredClone(after)});}
export function classifyPerson(a,index,track,kind){
 if(!['near','far','outside','unclear'].includes(kind))throw Error('Scegli una squadra o indica che la persona non è distinguibile.');
 const m=metadata(a),before=m.decisions.find(d=>d.frame===index&&d.track_id===track)??null;
 const bound=ensureAthletes(a).observations.filter(o=>o.frame===index&&o.track_id===track&&o.source==='human');
 if(bound.length&&kind!==a.athletes.players.find(p=>p.id===bound[0].athlete_id).team)throw Error('Questa persona è già confermata: libera prima il collegamento nel riepilogo.');
 const after={frame:index,track_id:track,kind,source:'human'};
 m.decisions=m.decisions.filter(d=>d.frame!==index||d.track_id!==track);m.decisions.push(after);
 // Rejecting a proposal is explicit and must survive another tracking pass.
 for(const o of [...a.athletes.observations])if(o.frame===index&&o.track_id===track&&o.source!=='human'&&(kind==='outside'||kind==='unclear'||a.athletes.players.find(p=>p.id===o.athlete_id).team!==kind))bindAthlete(a,index,o.athlete_id,null);
 record(a,index,'wizard_person_classification',before,after);
}
export function confirmPerson(a,index,track,athleteId,color=null){
 const p=ensureAthletes(a).players.find(p=>p.id===athleteId);
 if(!p)throw Error('Atleta sconosciuta.');
 bindAthlete(a,index,athleteId,track);
 const m=metadata(a);m.decisions=m.decisions.filter(d=>d.frame!==index||d.track_id!==track);m.decisions.push({frame:index,track_id:track,kind:p.team,source:'human'});
 m.unlocated=m.unlocated.filter(d=>d.frame!==index||d.athlete_id!==athleteId);
 if(color){m.appearance=m.appearance.filter(s=>s.athlete_id!==athleteId);m.appearance.push({athlete_id:athleteId,team:p.team,is_libero:p.is_libero,rgb:[...color],frame:index,track_id:track,source:'human_confirmed_video_crop'});}
 proposeTracking(a,index);
 // Tracking can be regenerated, but an explicit rejection in a reviewed frame wins.
 for(const o of [...a.athletes.observations]){
  const decision=m.decisions.find(d=>d.frame===o.frame&&d.track_id===o.track_id);
  if(o.source==='iou_proposal'&&decision&&(decision.kind==='outside'||decision.kind==='unclear'||a.athletes.players.find(p=>p.id===o.athlete_id).team!==decision.kind))bindAthlete(a,o.frame,o.athlete_id,null);
 }
}
export function markUnlocated(a,index,athleteId,reason){
 bindAthlete(a,index,athleteId,null);const m=metadata(a);
 m.appearance=m.appearance.filter(s=>s.athlete_id!==athleteId||s.frame!==index);
 m.unlocated=m.unlocated.filter(d=>d.frame!==index||d.athlete_id!==athleteId);
 m.unlocated.push({frame:index,athlete_id:athleteId,reason,source:'human'});
}
export function summary(a,index,{time=a.frames[index]?.t??a.review_wizard?.workflow?.time}={}){
 const r=ensureAthletes(a),m=metadata(a);
 const frame=reviewFrameData(a,{index,time});
 if(frame)return reviewIdentities(a).map(p=>{
  const person=frame.people.find(q=>!q.excluded&&q.identity===p.id),old=r.observations.find(o=>o.frame===index&&o.athlete_id===p.id);
  const excluded=frame.people.some(q=>q.excluded&&q.track!==null&&q.track===old?.track_id);
  const status=person?(person.confirmed?'observed':'proposed'):'unknown';
  return {...p,status,bbox:person?.bbox??null,track_id:person?.track??null,person_id:person?.id??null,source:person?.identity_source??'workflow_no_observation',excluded,
   world:person?.world??null,placement:person?.placement??null,calibration:frame.calibration??null,calibration_current:person?.calibration_current??false,
   label:excluded?'Esclusa':status==='observed'?'Confermata':status==='proposed'?'Proposta da confermare':'Non individuata',reason:null};
 });
 return r.players.map(p=>{const state=athleteState(a,index,p.id);return {...p,...state,label:state.status==='observed'?'Confermata':state.status==='proposed'?'Proposta da confermare':'Non individuata',reason:m.unlocated.find(x=>x.frame===index&&x.athlete_id===p.id)?.reason??null};});
}
export function conflicts(a,index){
 const rows=summary(a,index),out=[];
 for(const p of rows){
  if(p.track_id&&rows.some(q=>q.id!==p.id&&q.track_id===p.track_id))out.push(`La persona T${p.track_id} è collegata a più identità.`);
  const c=metadata(a).decisions.find(d=>d.frame===index&&d.track_id===p.track_id);
  if(c&&c.kind!==p.team)out.push(`T${p.track_id}: classificazione e squadra dell’atleta non coincidono.`);
  if(p.jersey!==null&&rows.some(q=>q.id!==p.id&&q.team===p.team&&q.jersey===p.jersey))out.push(`Maglia #${p.jersey} duplicata nella squadra ${p.team==='near'?'vicina':'lontana'}.`);
 }
 return [...new Set(out)];
}
// Color only narrows a team. It never picks the last remaining identity.
export function proposals(a,index,track,color=null){
 const r=ensureAthletes(a),m=metadata(a),decision=m.decisions.find(d=>d.frame===index&&d.track_id===track);
 if(['outside','unclear'].includes(decision?.kind))return [];
 const continuity=r.players.filter(p=>athleteState(a,index,p.id).track_id===track&&athleteState(a,index,p.id).status==='proposed');
 const result=continuity.map(p=>({athlete_id:p.id,team:p.team,clues:['Continuità recente del riquadro (tracking IoU già disponibile).','Identità presente nella formazione iniziale; la rotazione non ne dimostra la posizione.'],needs_confirmation:true}));
 const teams=new Set();
 if(decision&&['near','far'].includes(decision.kind))teams.add(decision.kind);
 if(color)for(const sample of m.appearance){if(!Array.isArray(sample.rgb)||sample.rgb.length!==3||!sample.rgb.every(Number.isFinite))continue;
  if(Math.hypot(...color.map((v,i)=>v-sample.rgb[i]))<48)teams.add(sample.team);
 }
 for(const team of teams){
  const colorMatch=color&&m.appearance.some(s=>s.team===team&&Array.isArray(s.rgb)&&s.rgb.length===3&&Math.hypot(...color.map((v,i)=>v-s.rgb[i]))<48);
  for(const p of r.players.filter(p=>p.team===team)){
   let item=result.find(x=>x.athlete_id===p.id);if(!item){item={athlete_id:p.id,team,clues:[],needs_confirmation:true};result.push(item);}
   if(decision?.kind===team)item.clues.push('Squadra indicata da te per questa persona.');
   if(colorMatch)item.clues.push('Colore del busto simile a una divisa già confermata: indizio di squadra, non di identità (anche il libero può avere un altro colore).');
   item.clues.push('Identità registrata nella squadra: scegli solo se la riconosci.');
  }
 }
 return result;
}
export function applyLineup(a,draft,set){
 const next=structuredClone(ensureAthletes(a));next.set=set;
 next.players=next.players.map(p=>{if(p.identity_basis==='visible_jersey')return p;const d=draft.find(x=>x.id===p.id);return {...p,...d,starter_jersey:d.is_libero?d.starter_jersey:d.jersey};});
 validateAthletes(next,a);a.corrections.push({time:new Date().toISOString(),action:'wizard_initial_lineup',before:structuredClone(a.athletes.players),after:structuredClone(next.players)});a.athletes=next;
}
export function readSaved(storage){
 const text=storage?.getItem(SAVE_KEY);if(!text)return null;const saved=JSON.parse(text);
 if(saved.schema!=='rallylab-review-save/1')throw Error('Salvataggio locale non supportato.');
 initializeReview(saved.analysis);ensureAthletes(saved.analysis);metadata(saved.analysis);
 if(!saved.view||!Number.isInteger(saved.view.step)||saved.view.step<0||saved.view.step>4||!Number.isInteger(saved.view.frame)||saved.view.frame<0||saved.view.frame>=saved.analysis.frames.length)throw Error('Posizione del salvataggio non valida.');
 if(!saved.media||!['demo','local'].includes(saved.media.kind)||!Number.isFinite(saved.media.offset)||saved.media.offset<0)throw Error('Video del salvataggio non valido.');
 return saved;
}
