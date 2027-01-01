// SPDX-License-Identifier: AGPL-3.0-or-later
import {parseDataVolleyFile} from './vendor/openvolleyscout/parser.mjs';
import {serializeDataVolleyModel} from './vendor/openvolleyscout/serializer.mjs';
import {SKILLS,RATINGS,validateEvidence} from './evidence.mjs';
import {zoneError,dvwTeamCode,SCOUTING_PROFILE} from './scouting-profile.mjs';
import {makeTimeReference} from './time-reference.mjs';
export function exportEvidenceToDVW(rows,meta,settings={}){
 rows=validateEvidence(rows,meta);const diagnostics=[];
 const video=settings.video;
 const clock=video?makeTimeReference(video.offset):null;
 if(video&&(typeof video.name!=='string'||!video.name.trim()||/[\x00-\x1f\x7f]/.test(video.name)||!Number.isFinite(video.duration)||video.duration<=0))throw Error('Indica un file video valido per sincronizzare il DVW.');
 const candidates=rows.filter(r=>r.action_status==='confirmed'&&SKILLS[r.action]&&(r.contact_status==='confirmed'||r.observable==='no_contact'));
 if(!['near','far'].includes(settings.homeHalf))throw new Error('Indica quale lato corrisponde alla squadra Casa.');
 const setNumber=Number(settings.setNumber);if(!Number.isInteger(setNumber)||setNumber<1||setNumber>5)throw new Error('Indica il numero reale del set (1-5).');
 const sideOf=team=>team===settings.homeHalf?'home':'away';
 const included=[];for(const r of candidates){
  if(!r.team){diagnostics.push({severity:'warning',code:'unknown_team',id:r.id,message:'Evento con squadra ignota: non esportabile in DVW, conservato in CSV/JSON.'});continue;}
  if(video&&(r.t<clock.offset-1e-9||r.t>=clock.projectTime(video.duration))){diagnostics.push({severity:'warning',code:'outside_video',id:r.id,message:'Evento fuori dal file video associato: conservato in CSV/JSON.'});continue;}
  const zErr=zoneError(r.action,'start',r.start_zone)||zoneError(r.action,'end',r.end_zone);
  if(zErr){diagnostics.push({severity:'warning',code:'invalid_zone_for_skill',id:r.id,message:zErr+' Evento non esportabile in DVW, conservato in CSV/JSON.'});continue;}
  included.push(r);}
 if(!included.length)throw new Error(diagnostics.some(d=>d.code==='outside_video')?'Nessun evento esportabile dentro il file video associato.':'Non ci sono tocchi confermati, con azione verificata e squadra attribuita. CSV e JSON conservano anche i casi dubbi.');
 const order=[...included].sort((a,b)=>a.t-b.t||rows.indexOf(a)-rows.indexOf(b));
 const roster={home:new Map(),away:new Map()};
 const scoutRows=order.map((r,i)=>{
  const side=sideOf(r.team),jersey=r.jersey==null?'$$':String(r.jersey).padStart(2,'0'),ref='RL'+String(i+1).padStart(6,'0');
  if(r.jersey!=null)roster[side].set(r.jersey,{id:`${side}-${r.jersey}`,side,jerseyNumber:r.jersey,firstName:'',lastName:'',playerCode:'',specialRole:'',roleCode:'',startingPositions:[]});
  else diagnostics.push({severity:'info',code:'unknown_jersey',id:r.id,message:'Maglia ignota esportata con $$; nessun numero ricavato dall’ID 3D.'});
  const rating=RATINGS.includes(r.evaluation)?r.evaluation:'~';
  if(rating==='~')diagnostics.push({severity:'warning',code:'unknown_evaluation',id:r.id,message:'Valutazione ignota mantenuta come ~ (nessun valore inventato). Il parser OpenVolleyScout la rilegge come ignota; apertura in Data Volley Reader non verificata: se il lettore la rifiuta, questo evento va segnalato come non esportabile e resta in JSON/CSV.'});
  // Fixed DVW positions: ball type, evaluation, combination (2), target,
  // start, end, subzone, subtype, blockers, special, custom reference.
  const tail=['~',rating,'~~','~',r.start_zone||'~',r.end_zone||'~','~',r.action==='cover'?'C':'~','~','~',ref].join('');
  const fileTime=clock?clock.fileTime(r.t):meta.sourceStart+r.t;
  return{code:dvwTeamCode(r.team,settings.homeHalf)+jersey+SKILLS[r.action]+tail,time:'',setNumber,videoFileNumber:'1',videoTime:Number(fileTime.toFixed(3)),homeLineup:[],awayLineup:[],touchId:r.id};
 });
 diagnostics.push({severity:'warning',code:'partial_clip',message:'Estratto di video: punteggi, rotazioni e formazioni sconosciuti lasciati vuoti. Nessun servizio, muro o punto aggiunto per inferenza.'});
 diagnostics.push({severity:'info',code:'unknown_wall_clock',message:`Ora reale del contatto sconosciuta: campo orario vuoto. Il tempo video usa i secondi del file ${video?'associato':'originale'}.`});
 if(order.some(r=>r.action==='pass'&&r.evaluation)||order.some(r=>r.action==='spike'&&['!','/'].includes(r.evaluation)))diagnostics.push({severity:'warning',code:'downstream_inference',message:'Alcuni importatori possono aggiungere azioni implicite dalle valutazioni. L’export RallyLab contiene solo i tocchi elencati nel manifest.'});
 const teamName=half=>(half==='near'?settings.nearName:settings.farName)?.trim()||(half==='near'?'Lato vicino':'Lato lontano');
 const home=settings.homeHalf,away=home==='near'?'far':'near';
 const model={projectId:'rallylab-video-review',metadata:{},generatedAt:settings.generatedAt??Date.now(),matchDate:settings.matchDate||'',matchTime:'',teams:{home:{side:'home',teamId:'RL-H',name:teamName(home),setsWon:undefined,headCoach:'',assistantCoach:''},away:{side:'away',teamId:'RL-V',name:teamName(away),setsWon:undefined,headCoach:'',assistantCoach:''}},players:{home:[...roster.home.values()].sort((a,b)=>a.jerseyNumber-b.jerseyNumber),away:[...roster.away.values()].sort((a,b)=>a.jerseyNumber-b.jerseyNumber)},sets:Array.from({length:5},(_,i)=>({setNumber:i+1,played:i+1===setNumber})),codeTables:{attackCombinations:[],setterCalls:[]},scoutRows};
 let text=serializeDataVolleyModel(model).replace('GENERATOR-IDP: OVS','GENERATOR-IDP: RallyLab').replaceAll('GENERATOR-PRG: OpenVolleyScout','GENERATOR-PRG: RallyLab - OpenVolleyScout serializer').replace('GENERATOR-NAM: OpenVolleyScout','GENERATOR-NAM: RallyLab');
 text=text.replace('[3COMMENTS]\r\nno comments;no comments;no comments;no comments;',`[3COMMENTS]\r\nRallyLab partial video review;Confirmed contacts only;Unknown values left empty;Video times reference the ${video?'associated':'original'} file;`);
 // The vendored serializer emits an empty section. Camera0 is the first
 // file (scout rows refer to it with videoFileNumber 1).
 if(video)text=text.replace('[3VIDEO]\r\n',()=>`[3VIDEO]\r\nCamera0=${video.name.trim()}\r\n`);
 const verified=parseDataVolleyFile(text);if(verified.actions.length!==scoutRows.length||verified.actions.some((a,i)=>a.rawCode!==scoutRows[i].code||Number(a.videoTime)!==scoutRows[i].videoTime))throw new Error('Verifica di rilettura DataVolley non riuscita.');
 if(video&&verified.videoUrl!==video.name.trim())throw Error('Associazione al video non riletta dal parser DataVolley.');
 const manifest={compatibility:{parser:'OpenVolleyScout',commit:'dbba7efde1890f095664e490bbbb9c3d461d7036',round_trip_verified:true,action_count:verified.actions.length,parser_warnings:verified.warnings},schema:'rallylab-dvw-manifest/1',source:meta.source,source_interval:[meta.sourceStart,meta.sourceEnd],time_basis:video?'associated_video_seconds':'original_video_seconds',...(video?{video:{name:video.name.trim(),project_offset_seconds:clock.offset,duration:video.duration}}:{}),setNumber,homeHalf:settings.homeHalf,rows:order.map((r,i)=>({scout_row:i+1,custom_code:'RL'+String(i+1).padStart(6,'0'),evidence_id:r.id,...r})),excluded:rows.filter(r=>!included.includes(r)).map(r=>({id:r.id,t:r.t,reason:diagnostics.find(d=>d.id===r.id)?.code??(!SKILLS[r.action]?'unknown_skill':r.action_status!=='confirmed'?'uncertain_action':'unconfirmed_contact')})),diagnostics,scouting_profile:SCOUTING_PROFILE.id};
 return{text,manifest,diagnostics,model};
}
