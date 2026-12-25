import {homography,project} from './project.mjs';
import {ensureAthletes,athleteState,validateAthletes} from './athletes.mjs';
import {metadata,confirmPerson} from './review-wizard.mjs';

export function inverse(h){
 if(!Array.isArray(h)||h.length!==9||!h.every(Number.isFinite))throw Error('Indica i quattro angoli del campo.');
 const [a,b,c,d,e,f,g,j,i]=h,det=a*(e*i-f*j)-b*(d*i-f*g)+c*(d*j-e*g);
 if(!Number.isFinite(det)||Math.abs(det)<1e-12)throw Error('Calibrazione non utilizzabile: indica nuovamente gli angoli.');
 return [e*i-f*j,c*j-b*i,b*f-c*e,f*g-d*i,a*i-c*g,c*d-a*f,d*j-e*g,b*g-a*j,a*e-b*d].map(n=>n/det);
}
export function teamName(a,team){return a.review_wizard?.team_names?.[team]??(team==='near'?'Squadra A':'Squadra B');}
export function renameTeam(a,team,name,index){
 const next=String(name).trim();
 if(!['near','far'].includes(team)||!next||next.length>60)throw Error('Scrivi un nome di squadra da 1 a 60 caratteri.');
 const m=metadata(a),before=teamName(a,team);if(before===next)return;
 m.team_names??={};m.team_names[team]=next;
 a.corrections.push({time:new Date().toISOString(),frame_t:a.frames[index]?.t,action:'team_name',before:{team,name:before},after:{team,name:next}});
}
export function fieldOverlay(points){
 const inv=inverse(homography(points));
 return {boundary:points.map(p=>[...p]),lines:[6,9,12].map(y=>({kind:y===9?'net':'attack',points:[project(inv,[0,y]),project(inv,[9,y])]}))};
}
export function initialField(a){
 try{
  const inv=inverse(a.athletes?.calibration),points=[[0,0],[9,0],[9,18],[0,18]].map(p=>project(inv,p));
  fieldOverlay(points);return points;
 }catch{return [[.15,.85],[.85,.85],[.85,.15],[.15,.15]];}
}
export function moveFieldCorner(points,index,point){
 if(!Number.isInteger(index)||index<0||index>3||point.length!==2||!point.every(Number.isFinite))throw Error('Angolo non valido.');
 const next=points.map(p=>[...p]);next[index]=point.map(n=>Math.max(0,Math.min(1,n)));return next;
}
export function courtLayout(a){
 try{
  const inv=inverse(a.athletes?.calibration),centres=[project(inv,[4.5,4.5]),project(inv,[4.5,13.5])];
  const delta=centres[1].map((n,i)=>n-centres[0][i]),lateral=Math.abs(delta[0])*(a.width||1)>Math.abs(delta[1])*(a.height||1)*1.25;
  const swap=!!metadata(a).court_setup?.swapped;
  const base=lateral?(centres[0][0]<centres[1][0]?0:1):(centres[0][1]>centres[1][1]?0:1);
  const nearHalf=swap?1-base:base,farHalf=1-nearHalf;
  const label=half=>lateral?`Squadra a ${centres[half][0]<centres[1-half][0]?'sinistra':'destra'}`:`Squadra ${centres[half][1]>centres[1-half][1]?'vicina':'lontana'} alla telecamera`;
  return {ready:true,lateral,nearHalf,farHalf,labels:{near:label(nearHalf),far:label(farHalf)}};
 }catch{return {ready:false,labels:{near:'Prima squadra',far:'Seconda squadra'}};}
}
export function courtPeople(a,index){
 if(!courtLayout(a).ready)return [];
 const r=ensureAthletes(a),m=metadata(a);
 return (a.frames[index]?.detections??[]).filter(d=>d.class_id===0&&!a.identities[d.track_id]?.excluded&&!m.decisions.some(c=>c.frame===index&&c.track_id===d.track_id&&c.kind==='outside')).flatMap(d=>{
  try{
   const [x,y]=project(r.calibration,[(d.bbox[0]+d.bbox[2])/2,d.bbox[3]]);
   if(!Number.isFinite(x)||!Number.isFinite(y))return [];
   const p=r.players.find(p=>{const s=athleteState(a,index,p.id);return s.track_id===d.track_id;});
   const status=p?athleteState(a,index,p.id).status:'unknown';
   return [{track:d.track_id,x,y,half:y<9?0:1,player:p??null,status}];
  }catch{return [];}
 });
}
// Positions in a half-court with a surrounding area for servers and defenders.
// Do not clamp an off-court person into a playing position.
export function halfPoint(person){
 const depth=person.half===0?person.y:18-person.y;
 return {left:(person.x+1.5)/12*100,top:(10.5-depth)/13.5*100};
}
export function calibrateCourt(a,points,index){
 const h=homography(points),r=ensureAthletes(a),m=metadata(a);
 const before={matrix:r.calibration,setup:m.court_setup??null};
 r.calibration=h;m.input_mode='court_numbers';m.court_setup={...m.court_setup,points:structuredClone(points),frame:index,frame_t:a.frames[index].t,source:'human_corners',swapped:false};
 a.corrections.push({time:new Date().toISOString(),frame_t:a.frames[index].t,action:'court_calibration',before,after:{matrix:[...h],setup:structuredClone(m.court_setup)}});
 return h;
}
function assignShirtToCopy(a,index,track,team,jersey,role='unknown'){
 if(!['near','far'].includes(team)||!Number.isInteger(jersey)||jersey<1||jersey>99||!['unknown','libero','player'].includes(role))throw Error('Indica una squadra e una maglia da 1 a 99.');
 const r=ensureAthletes(a),d=a.frames[index]?.detections.find(d=>d.class_id===0&&d.track_id===track);
 if(!d)throw Error('Scegli una persona rilevata in questo fotogramma.');
 const bound=r.observations.find(o=>o.frame===index&&o.track_id===track&&o.source==='human');
 let p=r.players.find(p=>p.team===team&&p.jersey===jersey);
 if(bound&&bound.athlete_id!==p?.id)throw Error('Questa persona ha già una conferma: libera il collegamento nel riepilogo prima di cambiarla.');
 if(p&&r.observations.some(o=>o.frame===index&&o.athlete_id===p.id&&o.track_id!==null&&o.track_id!==track&&o.source==='human'))throw Error('Questa maglia è già confermata su un’altra persona in questa immagine.');
 if(!p){
  let suffix=1,id=`${team}-shirt-${jersey}`;while(r.players.some(p=>p.id===id))id=`${team}-shirt-${jersey}-${suffix++}`;
  p={id,team,rotation_slot:null,starter_jersey:null,jersey,is_libero:role==='libero',role,identity_basis:'visible_jersey'};
  r.players.push(p);
  a.corrections.push({time:new Date().toISOString(),frame_t:a.frames[index].t,action:'visible_jersey_identity',before:null,after:structuredClone(p)});
 }else if(role!=='unknown'){
  const before=structuredClone(p);p.role=role;p.is_libero=role==='libero';
  if(p.identity_basis!=='visible_jersey')p.starter_jersey=p.is_libero?(p.starter_jersey===p.jersey?null:p.starter_jersey):p.jersey;
  a.corrections.push({time:new Date().toISOString(),frame_t:a.frames[index].t,action:'explicit_player_role',before,after:structuredClone(p)});
 }
 validateAthletes(r,a);metadata(a).input_mode='court_numbers';confirmPerson(a,index,track,p.id);
 return p;
}

export function assignShirt(a,...args){
 const copy=structuredClone(a),player=assignShirtToCopy(copy,...args);
 a.athletes=copy.athletes;a.corrections=copy.corrections;a.review_wizard=copy.review_wizard;
 return player;
}
