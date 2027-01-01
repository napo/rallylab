// Contact proposals for one selectable rally.
//
// These are clues for human review, never confirmed touches. A proposal
// requires observed ball points for both trajectory change and proximity;
// estimated ball points may describe continuity context, but they are not
// evidence of a contact and cannot create a proposal by themselves.
import {ACTIONS,SKILLS,RATINGS,toCSV} from './evidence.mjs';
import {exportEvidenceToDVW} from './dvw-export.mjs';
import {normalizeDirection,enrichContacts} from './touch-direction.mjs';
import {OBSERVABLE,zoneError,rallyRows,evaluationInfo} from './scouting-profile.mjs';

export const CONTACT_ACTIONS=['contact','serve','pass','set','spike','block','dig','cover','freeball'];
export const REVIEW_STATES={proposed:'Da rivedere',confirmed:'Confermato',excluded:'Escluso',undetermined:'Non determinabile'};

const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const distToBox=(p,b)=>Math.hypot(Math.max(b[0]-p.x,0,p.x-b[2]),Math.max(b[1]-p.y,0,p.y-b[3]));
function velocity(points,from,to){
 const a=points[from],b=points[to];if(!a||!b||b.t<=a.t)return null;
 return {x:(b.x-a.x)/(b.t-a.t),y:(b.y-a.y)/(b.t-a.t)};
}
function nearestPeople(people,t,point){
 return people.filter(p=>Math.abs(p.t-t)<=.35&&Array.isArray(p.bbox))
  .map(p=>({...p,distance:distToBox(point,p.bbox),time_gap:Math.abs(p.t-t)}))
  .sort((a,b)=>a.distance-b.distance||a.time_gap-b.time_gap);
}

// ball: {points:[{t,x,y,estimated,net_touch,score}]}
// people: [{t,bbox,team,athlete_id,jersey,identity_confirmed,non_player}]
export function proposeContacts(ball,people,{start,end,minScore=.42,minGap=.35}={}){
 if(!ball?.points?.length)throw Error('Genera prima la traiettoria della palla.');
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)throw Error('Scegli inizio e fine validi dello scambio.');
 const points=[...ball.points].filter(p=>p.t>=start&&p.t<=end).sort((a,b)=>a.t-b.t);
 const observed=points.filter(p=>!p.estimated&&!p.net_touch);
 const candidates=[];
 for(let i=2;i<observed.length-2;i++){
  const p=observed[i];
  // Continuity: nearby observed samples on both sides. A long gap is a
  // break, not a contact clue.
  if(p.t-observed[i-2].t>.28||observed[i+2].t-p.t>.28)continue;
  const before=velocity(observed,i-2,i),after=velocity(observed,i,i+2);
  if(!before||!after)continue;
  const speedBefore=Math.hypot(before.x,before.y),speedAfter=Math.hypot(after.x,after.y);
  if(speedBefore<.08||speedAfter<.08)continue;
  const cos=clamp((before.x*after.x+before.y*after.y)/(speedBefore*speedAfter),-1,1);
  const angle=Math.acos(cos)*180/Math.PI;
  const speedChange=Math.abs(speedAfter-speedBefore)/Math.max(speedBefore,speedAfter);
  const trajectory=clamp(Math.max(angle/90,speedChange),0,1);
  if(angle<22&&speedChange<.38)continue;
  const near=nearestPeople(people,p.t,p);
  const nearest=near[0]||null;
  // Proximity must be observed person evidence near an observed ball point.
  if(!nearest||nearest.distance>.09)continue;
  const proximity=clamp(1-nearest.distance/.09,0,1);
  const continuity=clamp(1-Math.max(p.t-observed[i-2].t,observed[i+2].t-p.t)/.28,0,1);
  const score=.48*trajectory+.37*proximity+.15*continuity;
  if(score<minScore)continue;
  const second=near[1];
  const unambiguous=!second||second.distance>nearest.distance+.035;
  const known=unambiguous&&nearest.identity_confirmed&&nearest.athlete_id;
  const estimatedAround=points.filter(q=>Math.abs(q.t-p.t)<=.25&&q.estimated).length;
  candidates.push({
   id:`contact-${Math.round(p.t*1000)}`,t:p.t,start:Math.max(start,p.t-.25),end:Math.min(end,p.t+.25),
   team:known?nearest.team||'':'',athlete_id:known?nearest.athlete_id:null,
   jersey:known&&Number.isInteger(nearest.jersey)?nearest.jersey:null,
   action:'contact',action_status:'uncertain',contact_status:'uncertain',review_state:'proposed',
   source:'contact_proposal',score:Number(score.toFixed(3)),
   evidence:{
    ball:'observed',ball_score:p.score??null,estimated_points_nearby:estimatedAround,
    proximity_m:undefined,proximity_image:Number(nearest.distance.toFixed(3)),
    person_time_gap:Number(nearest.time_gap.toFixed(3)),person_unambiguous:unambiguous,
    trajectory_angle_deg:Number(angle.toFixed(1)),speed_change:Number(speedChange.toFixed(3)),
    continuity:Number(continuity.toFixed(3)),
    text:`Indizi: palla osservata a ${nearest.distance.toFixed(3)} dal riquadro persona; direzione cambia di ${angle.toFixed(0)}°; continuità temporale ${Math.round(continuity*100)}%.${estimatedAround?` ${estimatedAround} punti stimati vicini non sono prova del contatto.`:''} Tocco e classificazione da confermare.`
   }
  });
 }
 candidates.sort((a,b)=>b.score-a.score);
 const kept=[];
 for(const c of candidates)if(!kept.some(k=>Math.abs(k.t-c.t)<minGap))kept.push(c);
 return kept.sort((a,b)=>a.t-b.t);
}

export function mergeContactProposals(existing,proposals,rally){
 const reviewed=(existing||[]).filter(r=>r.review_state!=='proposed'||r.source==='manual');
 const keptProposed=(existing||[]).filter(r=>r.review_state==='proposed'&&r.source!=='manual'&&(r.t<rally.start||r.t>rally.end));
 const fresh=proposals.filter(p=>!reviewed.some(r=>Math.abs(r.t-p.t)<.35));
 return [...keptProposed,...reviewed,...fresh].sort((a,b)=>a.t-b.t);
}

export function manualContact(t,rally){
 if(!Number.isFinite(t)||t<rally.start||t>rally.end)throw Error('Il contatto manuale deve stare dentro lo scambio scelto.');
 return {id:`contact-manual-${Math.round(t*1000)}`,t,start:Math.max(rally.start,t-.25),end:Math.min(rally.end,t+.25),
  team:'',athlete_id:null,jersey:null,action:'contact',action_status:'uncertain',contact_status:'uncertain',
  review_state:'proposed',source:'manual',score:null,
  evidence:{ball:'manual',text:'Aggiunto manualmente: tocco, atleta e classificazione da confermare.'}};
}

export function reviewContact(row,{state,action,team,jersey,athlete_id,evaluation,start_zone,end_zone,observable}={}){
 if(!Object.hasOwn(REVIEW_STATES,state))throw Error('Stato di revisione non valido.');
 if(action!==undefined&&!CONTACT_ACTIONS.includes(action))throw Error('Azione non valida.');
 if(team!==undefined&&!['near','far',''].includes(team))throw Error('Squadra non valida.');
 if(jersey!==undefined&&jersey!==null&&(!Number.isInteger(jersey)||jersey<1||jersey>99))throw Error('Maglia da 1 a 99 oppure sconosciuta.');
 if(evaluation!==undefined&&evaluation!==''&&!RATINGS.includes(evaluation))throw Error('Valutazione non valida.');
 if(observable!==undefined&&!Object.hasOwn(OBSERVABLE,observable))throw Error('Osservabile non valido.');
 const nextAction=action??row.action;
 for(const [which,z] of [['start',start_zone],['end',end_zone]]){
  if(z===undefined||z===null||z==='')continue;
  if(!/^[1-9]$/.test(String(z)))throw Error('Zona da 1 a 9 oppure sconosciuta.');
  const err=zoneError(nextAction,which,z);if(err)throw Error(err);
 }
 const next={...row,review_state:state,start_zone:start_zone===undefined?(row.start_zone??''):start_zone,end_zone:end_zone===undefined?(row.end_zone??''):end_zone,observable:observable??row.observable??(state==='confirmed'?'contact':state==='excluded'?'none':'undetermined'),
  action:action??row.action,team:team??row.team,jersey:jersey===undefined?row.jersey:jersey,
  athlete_id:athlete_id===undefined?row.athlete_id:athlete_id,
  evaluation:evaluation===undefined?(row.evaluation||''):evaluation,
  evaluation_status:evaluation===undefined?(row.evaluation_status||'unknown'):(evaluation?'confirmed':'unknown'),
  // Real observed direction is preserved untouched; only the schematic
  // DataVolley zones are confirmed/corrected here.
  direction:(()=>{const d=normalizeDirection(row.direction);if(!d)return null;
   const sz=start_zone===undefined?d.schematic.start_zone:(start_zone?Number(start_zone):null);
   const ez=end_zone===undefined?d.schematic.end_zone:(end_zone?Number(end_zone):null);
   const corrected=sz!==d.schematic.start_zone||ez!==d.schematic.end_zone;
   const zonesConfirmed=state==='confirmed'&&(sz!==null||ez!==null);
   return {...d,schematic:{...d.schematic,start_zone:sz,end_zone:ez,
    status:zonesConfirmed?'confirmed':'proposed',
    source:corrected?'human_correction':d.schematic.source,
    evidence:zonesConfirmed
     ?'Zone schematizzate DataVolley confermate: entrano nel DVW; direzione reale osservata conservata nel progetto.'
     :'Zone schematizzate DataVolley da confermare o ignote: non entrano nel DVW; direzione reale osservata conservata nel progetto.'}};})()};
 if(state==='confirmed'&&next.observable==='no_contact'){
  // Missed intervention / outcome without physical contact (e.g.
  // reception error): a confirmed scouting event, not a fabricated
  // touch. Team/athlete may stay unknown; evaluation stays separate.
  next.contact_status='not_touch';next.action_status=SKILLS[next.action]?'confirmed':'uncertain';
 }else if(state==='confirmed'){
  // The contact itself can be confirmed while team, athlete and action
  // stay honestly unknown; only a chosen action becomes confirmed.
  // Confirming the contact does not confirm any evaluation.
  next.contact_status='confirmed';next.action_status=SKILLS[next.action]?'confirmed':'uncertain';
 }else if(state==='excluded'){next.contact_status='not_touch';next.action_status='uncertain';next.observable='none';}
 else{next.contact_status='uncertain';next.action_status='uncertain';}
 return next;
}

// Human timestamp correction: identity and prior decisions survive;
// direction/rating proposals computed for the old instant are dropped
// instead of being silently carried to the new one.
export function retimeContact(row,t,rally){
 if(!Number.isFinite(t)||t<rally.start||t>rally.end)throw Error('Il momento deve stare dentro lo scambio scelto.');
 if(Math.abs(t-row.t)<1e-9)return row;
 const {position,position_basis,direction_arrow,...contact}=row;
 return {...contact,t,start:Math.max(rally.start,t-.25),end:Math.min(rally.end,t+.25),
  direction:null,evaluation_proposal:null,
  evidence:{...(row.evidence||{}),ball:row.evidence?.ball||'manual',
   text:`Timestamp corretto manualmente da ${row.t.toFixed(2)} s a ${t.toFixed(2)} s. ${row.evidence?.text||''}`.trim()}};
}

// Confirmation handler used by the wizard table. reviewContact() runs
// first (human state/action/zones), then enrichContacts() recomputes
// direction and rating proposals: on the FIRST confirmation of a
// serve/spike the direction only exists after enrich, so it must be
// kept, never overwritten by the pre-enrich row (whose direction is
// still null). Human-confirmed schematic zones win over the fresh
// proposal; zones picked in the table before any direction existed are
// applied onto the fresh schematic pair as a human correction.
export function applyContactReview(rows,row,review,ball,calibrationMatrix,{outcome=null,rally=null}={}){
 const next=reviewContact(row,review);
 const enriched=enrichContacts(rows.map(r=>r.id===row.id?next:r),ball,calibrationMatrix,{outcome,rally});
 return enriched.map(r=>{
  if(r.id!==row.id)return r;
  let direction=normalizeDirection(r.direction)??normalizeDirection(next.direction);
  const picked=[review.start_zone,review.end_zone].some(z=>z!==undefined&&z!==null&&z!=='');
  if(direction&&review.state==='confirmed'&&picked){
   const sz=review.start_zone?Number(review.start_zone):direction.schematic.start_zone;
   const ez=review.end_zone?Number(review.end_zone):direction.schematic.end_zone;
   const corrected=sz!==direction.schematic.start_zone||ez!==direction.schematic.end_zone;
   direction={...direction,schematic:{...direction.schematic,start_zone:sz,end_zone:ez,
    status:(sz!==null||ez!==null)?'confirmed':'proposed',
    source:corrected?'human_correction':direction.schematic.source,
    evidence:'Zone schematizzate DataVolley confermate: entrano nel DVW; direzione reale osservata conservata nel progetto.'}};
  }
  return {...r,direction,evaluation:next.evaluation,evaluation_status:next.evaluation_status};
 });
}

// Reuse the existing evidence CSV exporter. Automatic proposals stay
// uncertain; only an explicit human confirmation becomes confirmed.
export function contactsToCSV(rows,{sourceStart=0,rally=null}={}){
 const evidence=rallyRows(rows,rally??{start:-Infinity,end:Infinity}).map(r=>({id:r.id,t:r.t,start:r.start,end:r.end,team:r.team||'',jersey:r.jersey??null,
  action:ACTIONS[r.action]?r.action:'contact',outcome:'',contact_status:r.contact_status,action_status:r.action_status,observable:r.observable||(r.contact_status==='confirmed'?'contact':'undetermined'),
  visual_evidence:r.evidence?.text||'',audio_clue:'Traccia audio assente',
  review_reason:`Stato revisione: ${REVIEW_STATES[r.review_state]||r.review_state}; fonte: ${r.source}; punteggio indizi: ${r.score??'manuale'}.${r.direction?' '+normalizeDirection(r.direction).evidence:''}${r.evaluation_proposal?' '+r.evaluation_proposal.evidence:''}`,
  evaluation:r.evaluation_status==='confirmed'?r.evaluation||'':'',
  // start/end_zone are the schematic DataVolley pair, confirmed only;
  // the real observed direction travels in direction_real_observed_json.
  start_zone:r.start_zone?String(r.start_zone):normalizeDirection(r.direction)?.schematic.status==='confirmed'&&normalizeDirection(r.direction).schematic.start_zone?String(normalizeDirection(r.direction).schematic.start_zone):'',
  end_zone:r.end_zone?String(r.end_zone):normalizeDirection(r.direction)?.schematic.status==='confirmed'&&normalizeDirection(r.direction).schematic.end_zone?String(normalizeDirection(r.direction).schematic.end_zone):'',
  direction_real_observed_json:r.direction?JSON.stringify(normalizeDirection(r.direction).real):'',
  direction_schematic_status:r.direction?normalizeDirection(r.direction).schematic.status:'',
  direction_schematic_source:r.direction?normalizeDirection(r.direction).schematic.source:'',
  model_ref:r.athlete_id||null}));
 return toCSV(evidence,{sourceStart});
}

export function contactsToEvidence(rows,{rally=null}={}){
 return rallyRows(rows,rally??{start:-Infinity,end:Infinity}).map(r=>({id:r.id,t:r.t,start:r.start,end:r.end,team:r.team||'',jersey:r.jersey??null,
  action:ACTIONS[r.action]?r.action:'contact',outcome:'',contact_status:r.contact_status,action_status:r.action_status,observable:r.observable||(r.contact_status==='confirmed'?'contact':'undetermined'),
  visual_evidence:[r.evidence?.text||'',r.observable==='no_contact'?'Mancato intervento/esito senza contatto fisico: nessun tocco inventato, atleta non attribuito automaticamente.':'',r.direction?normalizeDirection(r.direction).evidence:'',r.evaluation_proposal?.evidence||''].filter(Boolean).join(' '),
  audio_clue:'Traccia audio assente',
  review_reason:`Stato revisione: ${REVIEW_STATES[r.review_state]||r.review_state}; valutazione ${r.evaluation_status==='confirmed'?'confermata':'non confermata, ignota nel DVW'}.`,
  evaluation:r.evaluation_status==='confirmed'?r.evaluation||'':'',
  start_zone:r.start_zone?String(r.start_zone):normalizeDirection(r.direction)?.schematic.status==='confirmed'&&normalizeDirection(r.direction).schematic.start_zone?String(normalizeDirection(r.direction).schematic.start_zone):'',
  end_zone:r.end_zone?String(r.end_zone):normalizeDirection(r.direction)?.schematic.status==='confirmed'&&normalizeDirection(r.direction).schematic.end_zone?String(normalizeDirection(r.direction).schematic.end_zone):'',
  model_ref:r.athlete_id||null}));
}
// DVW rating and schematic zones come only from human-confirmed values;
// proposals stay unknown (~ / empty) in the exported file. The real
// observed direction is not schematized into the DVW: it stays in the
// project (rally_review) and in the CSV direction_real_observed_json.
export function contactsToDVW(rows,meta,settings){
 const rally=settings?.rally??null;
 return exportEvidenceToDVW(contactsToEvidence(rows,{rally}),meta,settings);
}
