// Direction and evaluation proposals for reviewed volleyball touches.
//
// Only observed ball points are evidence. Estimated/bridge points are
// counted as context and never used for the arrow, zones or rating clue.
// Court coordinates are a floor projection of an airborne ball, therefore
// zones are estimates to confirm or correct, not measured landings.
//
// Real vs schematic (napo, 2026-12-26): direction.real keeps the observed
// ball polyline (image points, court floor-projection when reliable) in
// the project and in exports. direction.schematic holds only the
// DataVolley start/end zones derived from it (or corrected by hand):
// that schematic pair, once human-confirmed, is what enters the DVW.
// Confirming/correcting zones never overwrites the real direction.
import {project} from './project.mjs';
import {RATINGS,SKILLS} from './evidence.mjs';
import {evaluationInfo,inRally} from './scouting-profile.mjs';

export const DIRECTION_ACTIONS=['serve','spike'];
const round=(n,d=3)=>Number(n.toFixed(d));
const inside=([x,y])=>x>=0&&x<=9&&y>=0&&y<=18;

export function courtZone([x,y]){
 if(!inside([x,y]))return null;
 const col=x<3?0:x<6?1:2;
 if(y<9)return y<6?[5,6,1][col]:[4,3,2][col];
 return y<12?[2,3,4][col]:[1,6,5][col];
}

function observedAfter(ball,t,end){
 return [...(ball?.points??[])].filter(p=>p.t>=t-.05&&p.t<=end&&!p.estimated&&!p.net_touch)
  .sort((a,b)=>a.t-b.t);
}

// Migrate a legacy flat direction (pre real/schematic split) without
// losing anything: observed endpoints become the real direction (the
// full polyline was not stored then), zones become the schematic pair.
export function normalizeDirection(d){
 if(!d)return null;
 if(d.real&&d.schematic)return d;
 const real={basis:d.basis??'observed_ball_only',status:'observed',
  start_t:d.start_t??null,end_t:d.end_t??null,
  observed_count:d.observed_points??null,observed_points:[],
  estimated_points_context:d.estimated_points_context??0,
  image_start:d.image_start??null,image_end:d.image_end??null,
  court_start:d.court_start??null,court_end:d.court_end??null,
  projection_reliable:d.projection_reliable??null,
  arrival_inside_court:d.arrival_inside_court??null,
  angle_deg:d.angle_deg??null,floor_distance_m:d.floor_distance_m??null,
  duration_s:d.duration_s??null,floor_speed_mps:d.floor_speed_mps??null,
  evidence:d.evidence??''};
 const schematic={start_zone:d.start_zone??null,end_zone:d.end_zone??null,
  status:d.status==='confirmed'?'confirmed':'proposed',
  source:'legacy_direction',
  evidence:'Zone schematizzate DataVolley da confermare; direzione reale osservata conservata nel progetto.'};
 return {schema:'rallylab-direction/2',real,schematic,evidence:d.evidence??''};
}
export const realDirection=d=>normalizeDirection(d)?.real??null;
export const schematicZones=d=>normalizeDirection(d)?.schematic??null;

// row must already be a human-confirmed serve/spike. nextT bounds the
// outgoing flight so the arrow does not run through the next touch.
export function touchDirection(row,ball,calibrationMatrix,{nextT=null,maxSeconds=row?.action==='serve'?2.5:1.8}={}){
 if(row?.review_state!=='confirmed'||row?.contact_status!=='confirmed')return null;
 if(!DIRECTION_ACTIONS.includes(row.action))return null;
 if(!Array.isArray(calibrationMatrix)||calibrationMatrix.length!==9)return null;
 const end=Math.min(row.t+maxSeconds,nextT??row.t+maxSeconds);
 const pts=observedAfter(ball,row.t,end);
 if(pts.length<3||pts.at(-1).t-pts[0].t<.15)return null;
 const start=pts[0],arrival=pts.at(-1);
 let courtStart,courtEnd;
 try{courtStart=project(calibrationMatrix,[start.x,start.y]);courtEnd=project(calibrationMatrix,[arrival.x,arrival.y]);}
 catch{return null;}
 if(![...courtStart,...courtEnd].every(Number.isFinite))return null;
 // An airborne ball above the horizon projects absurdly through the floor
 // homography: keep the image arrow, declare zones/arrival unknown.
 const plausible=([x,y])=>x>=-6&&x<=15&&y>=-6&&y<=24;
 const projectionReliable=plausible(courtStart)&&plausible(courtEnd)&&Math.hypot(courtEnd[0]-courtStart[0],courtEnd[1]-courtStart[1])<=25;
 const dx=courtEnd[0]-courtStart[0],dy=courtEnd[1]-courtStart[1];
 const distance=Math.hypot(dx,dy),duration=arrival.t-start.t;
 const estimatedNearby=(ball.points||[]).filter(p=>p.estimated&&Math.abs(p.t-row.t)<=.5).length;
 const realEvidence=`Direzione reale da ${pts.length} punti palla osservati dopo il tocco (${duration.toFixed(2)} s), conservata nel progetto; ${projectionReliable?'coordinate campo da proiezione sul pavimento di palla in aria.':'proiezione sul pavimento non affidabile per palla in aria: restano i punti immagine osservati.'}${estimatedNearby?` ${estimatedNearby} punti stimati vicini sono solo contesto, non prova.`:''}`;
 const schematicEvidence=projectionReliable
  ?'Zone schematizzate DataVolley proposte dalla proiezione sul pavimento: confermale o correggile; nel DVW entrano solo se confermate, la direzione reale resta nel progetto.'
  :'Zone schematizzate DataVolley ignote (proiezione non affidabile): correggile a mano; nel DVW entrano solo se confermate, la direzione reale resta nel progetto.';
 return {
  schema:'rallylab-direction/2',
  real:{basis:'observed_ball_only',status:'observed',
   start_t:round(start.t),end_t:round(arrival.t),
   observed_count:pts.length,
   observed_points:pts.map(q=>({t:round(q.t),image:[round(q.x),round(q.y)],
    court:projectionReliable?(()=>{try{return project(calibrationMatrix,[q.x,q.y]).map(n=>round(n,2));}catch{return null;}})():null,
    score:q.score==null?null:round(q.score)})),
   estimated_points_context:estimatedNearby,
   image_start:[round(start.x),round(start.y)],image_end:[round(arrival.x),round(arrival.y)],
   court_start:projectionReliable?courtStart.map(n=>round(n,2)):null,court_end:projectionReliable?courtEnd.map(n=>round(n,2)):null,
   projection_reliable:projectionReliable,
   arrival_inside_court:projectionReliable?inside(courtEnd):null,
   angle_deg:round(Math.atan2(dy,dx)*180/Math.PI,1),
   floor_distance_m:projectionReliable?round(distance,2):null,duration_s:round(duration),
   floor_speed_mps:projectionReliable&&duration>0?round(distance/duration,1):null,
   evidence:realEvidence},
  schematic:{start_zone:projectionReliable?courtZone(courtStart):null,
   end_zone:projectionReliable?courtZone(courtEnd):null,
   status:'proposed',
   source:projectionReliable?'floor_projection':'unknown_projection_unreliable',
   evidence:schematicEvidence},
  evidence:`${realEvidence} ${schematicEvidence}`
 };
}

// Evaluation semantics mirror EVALUATION_LABELS in the vendored
// OpenVolleyScout parser (web/vendor/openvolleyscout/parser.mjs, commit in
// SOURCE.json). OVS ships no rating inference: parser, serializer and
// rotation repair only. The labels are reused so a proposal means the same
// thing in RallyLab, OpenVolleyScout and DataVolley; e.g. attack '!' is
// blocked_for_reattack, not "dug", and reception '+' is positive_attack.
export const EVALUATION_LABELS={
 serve:{'=':'error','/':'positive_no_attack','-':'negative_opponent_free_attack','+':'positive_opponent_limited_attack','#':'ace','!':'ok_no_first_tempo'},
 pass:{'=':'error','/':'poor_no_attack','-':'negative_limited_attack','+':'positive_attack','#':'perfect_pass','!':'ok_no_first_tempo'},
 spike:{'=':'error','/':'blocked','-':'poor_easily_dug','!':'blocked_for_reattack','+':'positive_good_attack','#':'winning_attack'},
 block:{'=':'error','/':'invasion','-':'poor_opposition_replay','+':'positive_block_touch','#':'winning_block','!':'poor_opposition_replay'},
 dig:{'=':'error','/':'ball_directly_back_over_net','-':'no_structured_attack_possible','#':'perfect_dig','+':'good_dig','!':'ok_no_first_tempo'},
 cover:{'=':'error','/':'ball_directly_back_over_net','-':'no_structured_attack_possible','#':'perfect_dig','+':'good_dig','!':'ok_no_first_tempo'},
 set:{'=':'error','-':'poor','/':'poor','+':'positive','#':'perfect','!':'ok'},
 freeball:{'=':'error','/':'poor','!':'ok_no_first_tempo','-':'ok_high_set_only','+':'good','#':'perfect'}};
export const evaluationLabel=(action,value)=>EVALUATION_LABELS[action]?.[value]??null;

// Rating rule (napo, 2026-12-26): a vote is proposed only when a confirmed
// rally outcome, or a confirmed touch chain, actually supports it.
// Otherwise the rating stays unknown with the reason stated; the next
// recorded touch alone is a weak clue (a missing touch in between once
// made a set look '-' only because the next record was an opponent spike
// 1.77 s later). A proposal is still never written as the evaluation
// until a human confirms or replaces it in reviewContact().
// outcome: {status:'confirmed',winner:'near'|'far'} | null
// chain: subsequent human-confirmed touches in the same rally, time order.
export function proposeEvaluation(row,{direction=null,next=null,chain=null,outcome=null}={}){
 const unknown=why=>({status:'unknown',value:null,
  evidence:`Valutazione ignota: ${why}. Conferma esito dello scambio o correggi a mano; senza conferma resta ignota nel DVW.`});
 if(row?.review_state!=='confirmed'||!SKILLS[row.action])return unknown('tocco o azione non confermati');
 const after=chain??(next?[next]:[]);
 const nxt=after[0]??null,gap=nxt?nxt.t-row.t:null;
 const outcomeConfirmed=outcome?.status==='confirmed'&&['near','far'].includes(outcome.winner)&&!!row.team;
 const won=outcomeConfirmed&&outcome.winner===row.team;
 const lost=outcomeConfirmed&&outcome.winner!==row.team;
 const terminal=!nxt;
 const propose=(value,why)=>RATINGS.includes(value)?{status:'proposed',value,
  label:evaluationInfo(row.action,value)?.label??evaluationLabel(row.action,value),
  evidence:`Valutazione proposta ${value} (${evaluationInfo(row.action,value)?.label??evaluationLabel(row.action,value)}): ${why}. È una proposta con evidenza e motivo: confermala o correggila; senza conferma resta ignota nel DVW.`}
  :unknown('valore fuori scala DataVolley');
 const sameTeam=r=>r&&row.team&&r.team===row.team;
 const oppTeam=r=>r&&row.team&&r.team&&r.team!==row.team;
 // Missed intervention declared by the reviewer (e.g. reception error
 // with no physical contact): propose '=' for that skill without
 // inventing a touch or attributing it to the nearest person. Team and
 // athlete may stay unknown; the human still confirms the evaluation.
 if(row.observable==='no_contact'){
  if(row.action==='pass')return propose('=','mancato intervento in ricezione dichiarato in revisione, senza contatto fisico inventato');
  if(['dig','cover','freeball'].includes(row.action))return propose('=','mancato intervento dichiarato in revisione, senza contatto fisico inventato');
  return unknown('esito senza contatto: valutazione da scegliere a mano per questo fondamentale');
 }
 // Terminal touch: only the confirmed point/error outcome supports a vote.
 if(terminal){
  if(!outcomeConfirmed)return unknown('ultimo tocco registrato senza esito punto/errore confermato');
  if(['serve','spike','block'].includes(row.action)&&won){
   if(direction&&(direction.real??direction).arrival_inside_court===false)
    return unknown('esito a favore ma traiettoria osservata verso fuori: possibile tocco avversario non registrato');
   return propose('#',`ultimo tocco e punto confermato alla sua squadra${direction?' con direzione da palla osservata':''}`);
  }
  if(lost){
   if(['serve','spike'].includes(row.action)&&(direction?.real??direction)?.arrival_inside_court===false)
    return propose('=','ultimo tocco, punto avversario confermato e traiettoria osservata verso fuori campo');
   if(['pass','set','dig','cover','freeball'].includes(row.action))
    return propose('=','ultimo tocco e punto avversario confermato');
   return unknown('punto avversario confermato ma causa non sostenuta dalla traiettoria (rete, muro o fallo da verificare)');
  }
  return unknown('esito confermato non attribuibile a questo tocco');
 }
 if(gap>1.6)return unknown(`tocco successivo registrato dopo ${gap.toFixed(2)} s: probabile tocco mancante in mezzo, catena non sostiene un voto`);
 if(row.action==='serve'&&oppTeam(nxt)&&nxt.action==='pass'){
  // Serve quality is the mirror of a human-confirmed reception rating
  // (OVS labels); an unrated reception supports no serve vote.
  if(nxt.evaluation_status!=='confirmed'||!nxt.evaluation)
   return unknown('ricezione avversaria registrata ma non valutata: qualità battuta non sostenuta');
  const mirror={'=':'#','/':'/','-':'+','!':'!','+':'-','#':'-'}[nxt.evaluation]; // manual pp.54: serve mirrors confirmed reception
  return mirror?propose(mirror,`ricezione avversaria confermata ${nxt.evaluation} (${evaluationLabel('pass',nxt.evaluation)})`)
   :unknown('valutazione ricezione non specchiabile sulla battuta');
 }
 if(row.action==='spike'&&oppTeam(nxt)&&['dig','pass','cover'].includes(nxt.action)){
  if(nxt.evaluation_status!=='confirmed'||!nxt.evaluation)
   return unknown('attacco difeso ma difesa non valutata: ! in DataVolley è muro-rigioco, non difesa, quindi nessun voto sostenuto');
  if(['#','+'].includes(nxt.evaluation))return propose('-',`difesa avversaria confermata ${nxt.evaluation}: attacco facilmente difeso`);
  if(nxt.evaluation==='-')return propose('+','difesa avversaria confermata -: attacco positivo');
  return unknown('valutazione difesa non sostiene un voto attacco');
 }
 if(['pass','dig','cover','freeball','set'].includes(row.action)){
  // Manual pp.54-56: reception/free-ball quality depends on where the
  // ball arrives (inside/outside 3 m, combinations still possible),
  // set quality on the opposing block (none/1 vs 2/3). A later set,
  // attack or even a winning attack does NOT prove a perfect/positive
  // reception or set, so no vote is inferred from the chain alone.
  // The sequence serve/reception/set/attack is contextual help, not a
  // mandatory chain: block, cover, dig, free ball, second-touch
  // attack and mid-rally clips are reviewed as observed.
  return unknown('qualità da osservare nel contesto (arrivo palla, combinazioni possibili, muro avversario): la sequenza successiva, anche con attacco vincente, non prova ricezione/alzata perfetta o positiva');
 }
 return unknown('esito o catena confermata non sostengono un voto per questa azione');
}

export function enrichTouch(row,ball,calibrationMatrix,{next=null,chain=null,outcome=null}={}){
 const after=chain??(next?[next]:[]);
 const fresh=touchDirection(row,ball,calibrationMatrix,{nextT:after[0]?.t??null});
 const previous=normalizeDirection(row.direction);
 // Recomputing the real direction must not erase human-confirmed
 // schematic zones; without fresh evidence keep the stored direction.
 const direction=fresh
  ?(previous?.schematic.status==='confirmed'?{...fresh,schematic:previous.schematic}:fresh)
  :previous;
 return {...row,direction,
  evaluation_proposal:proposeEvaluation(row,{direction,next:after[0]??null,chain:after,outcome})};
}

export function enrichContacts(rows,ball,calibrationMatrix,{outcome=null,rally=null}={}){
 const sorted=[...(rows||[])].sort((a,b)=>a.t-b.t);
 // With a rally interval, only rows inside it are enriched and only
 // confirmed rows inside it form evaluation chains. Rows outside
 // (e.g. an old 6.60 s contact while reviewing 60-75 s) are preserved
 // untouched and never support a vote inside the interval.
 const scoped=rally?sorted.filter(r=>inRally(r,rally)):sorted;
 const confirmed=scoped.filter(r=>r.review_state==='confirmed');
 return sorted.map(row=>rally&&!inRally(row,rally)?row:enrichTouch(row,ball,calibrationMatrix,
  {chain:confirmed.filter(r=>r.t>row.t),outcome}));
}
