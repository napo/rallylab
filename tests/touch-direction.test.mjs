import test from 'node:test';
import assert from 'node:assert/strict';
import {courtZone,touchDirection,proposeEvaluation,enrichContacts,evaluationLabel,normalizeDirection} from '../web/touch-direction.mjs';
import {reviewContact,applyContactReview,contactsToCSV,contactsToDVW} from '../web/contact-proposals.mjs';
import {newManualVideo,exportTracking} from '../web/tracking-workflow.mjs';
import {homography} from '../web/project.mjs';

// Identity-ish calibration: image x 0..1 -> court x 0..9, y 0..1 -> 0..18
const matrix=homography([[0,0],[1,0],[1,1],[0,1]]);
const ball={points:[
 {t:1,x:.2,y:.2,estimated:false},{t:1.1,x:.3,y:.35,estimated:false},
 {t:1.2,x:.4,y:.5,estimated:true},{t:1.3,x:.5,y:.65,estimated:false},
 {t:1.4,x:.55,y:.75,estimated:false}]};
const spike={id:'c1',t:1,start:.75,end:1.25,team:'near',athlete_id:null,jersey:null,
 action:'spike',action_status:'confirmed',contact_status:'confirmed',review_state:'confirmed',
 source:'manual',score:null,evidence:{text:'Contatto confermato a mano.'}};

test('zones follow DataVolley layout per half',()=>{
 assert.equal(courtZone([1,3]),5);assert.equal(courtZone([4.5,7]),3);assert.equal(courtZone([8,7]),2);
 assert.equal(courtZone([1,10]),2);assert.equal(courtZone([8,15]),5);assert.equal(courtZone([10,10]),null);
});
test('direction uses observed ball only, estimated are context',()=>{
 const d=touchDirection(spike,ball,matrix);
 assert.equal(d.schema,'rallylab-direction/2');
 assert.equal(d.real.basis,'observed_ball_only');assert.equal(d.real.observed_count,4);
 assert.equal(d.real.observed_points.length,4);
 assert.ok(d.real.observed_points.every(q=>Array.isArray(q.image)&&Array.isArray(q.court)));
 assert.equal(d.real.estimated_points_context,1);assert.equal(d.schematic.status,'proposed');
 assert.ok(d.schematic.start_zone&&d.schematic.end_zone&&d.real.arrival_inside_court);
 // unconfirmed contact or non-attack/serve: no direction
 assert.equal(touchDirection({...spike,review_state:'proposed'},ball,matrix),null);
 assert.equal(touchDirection({...spike,action:'dig'},ball,matrix),null);
 // all estimated after touch: no arrow invented
 assert.equal(touchDirection(spike,{points:ball.points.map(p=>({...p,estimated:true}))},matrix),null);
});
test('evaluation proposed, DVW unknown until human confirms',()=>{
 const [noOutcome]=enrichContacts([spike],ball,matrix);
 assert.equal(noOutcome.evaluation_proposal.value,null); // no confirmed outcome: unknown, not '#'
 assert.match(noOutcome.evaluation_proposal.evidence,/ignota/);
 const [row]=enrichContacts([spike],ball,matrix,{outcome:{status:'confirmed',winner:'near'}});
 assert.equal(row.evaluation_proposal.value,'#');
 assert.equal(row.evaluation_proposal.label,'Punto'); // Italian profile label, manual p.55
 const meta={source:'test',sourceStart:0,sourceEnd:10,duration:10,hasAudio:false};
 const unknown=contactsToDVW([row],meta,{homeHalf:'near',setNumber:1});
 assert.match(unknown.text,/\*\$\$A~~/); // rating ~, zones empty
 assert.doesNotMatch(contactsToCSV([row]),/"#"/);
 const confirmed=reviewContact(row,{state:'confirmed',action:'spike',team:'near',jersey:null,
  evaluation:'#',start_zone:row.direction.schematic.start_zone,end_zone:row.direction.schematic.end_zone});
 assert.equal(confirmed.evaluation_status,'confirmed');
 assert.equal(confirmed.direction.schematic.status,'confirmed');
 const dvw=contactsToDVW([confirmed],meta,{homeHalf:'near',setNumber:1});
 assert.match(dvw.text,new RegExp(`\\*\\$\\$A~#~~~${row.direction.schematic.start_zone}${row.direction.schematic.end_zone}`));
 assert.match(contactsToCSV([confirmed]),/"#"/);
 // corrected rating wins over proposal
 const corrected=reviewContact(row,{state:'confirmed',action:'spike',team:'near',jersey:null,evaluation:'+'});
 assert.equal(corrected.evaluation,'+');
});
test('serve direction and dug attack proposal',()=>{
 const serve={...spike,action:'serve'};
 const d=touchDirection(serve,ball,matrix);assert.ok(d.schematic.end_zone);
 const next={...spike,id:'c2',t:1.4,team:'far',action:'dig'};
 const [dug]=enrichContacts([spike,next],ball,matrix);
 assert.equal(dug.evaluation_proposal.value,null); // '!' is blocked_for_reattack in OVS, not dug
 const rated={...next,evaluation:'+',evaluation_status:'confirmed'};
 const [row]=enrichContacts([spike,rated],ball,matrix);
 assert.equal(row.evaluation_proposal.value,'-');
});

test('vote only when confirmed outcome or chain supports it, else unknown',()=>{
 const mk=(id,t,team,action,extra={})=>({...spike,id,t,team,action,...extra});
 // part-02 weak case: set, next record opponent spike 1.77 s later
 const set=mk('s',70.9,'near','set'),opp=mk('o',72.67,'far','spike');
 const [weak]=enrichContacts([set,opp],null,null);
 assert.equal(weak.evaluation_proposal.value,null);
 assert.match(weak.evaluation_proposal.evidence,/tocco mancante/);
 // Manual pp.54-56: pass -> set -> winning attack does NOT prove a
 // perfect/positive reception or set. No chain inference.
 const pass=mk('p',1,'near','pass'),setter=mk('e',1.8,'near','set'),att=mk('a',2.6,'near','spike');
 const rows=enrichContacts([pass,setter,att],null,null,{outcome:{status:'confirmed',winner:'near'}});
 assert.equal(rows[0].evaluation_proposal.value,null);
 assert.match(rows[0].evaluation_proposal.evidence,/non prova ricezione\/alzata perfetta/);
 assert.equal(rows[1].evaluation_proposal.value,null);
 // pass alone with only a set after it: no vote
 assert.equal(enrichContacts([pass,setter],null,null)[0].evaluation_proposal.value,null);
 // terminal error: serve out, opponent point confirmed
 const serve=mk('v',1,'far','serve');
 const out={real:{arrival_inside_court:false},schematic:{status:'proposed'}};
 assert.equal(proposeEvaluation(serve,{direction:out,chain:[],outcome:{status:'confirmed',winner:'near'}}).value,'=');
 assert.equal(proposeEvaluation(serve,{direction:out,chain:[],outcome:null}).value,null);
 // serve mirrored from confirmed reception rating (OVS labels)
 const rec=mk('r',1.8,'near','pass',{evaluation:'#',evaluation_status:'confirmed'});
 assert.equal(proposeEvaluation(mk('v2',1,'far','serve'),{chain:[rec]}).value,'-');
 assert.equal(evaluationLabel('pass','#'),'perfect_pass');
 assert.equal(evaluationLabel('spike','!'),'blocked_for_reattack');
});

test('real direction kept, DVW schematic zones only after confirmation',()=>{
 const [row]=enrichContacts([spike],ball,matrix,{outcome:{status:'confirmed',winner:'near'}});
 const realBefore=structuredClone(row.direction.real);
 // Correct schematic zones by hand: real polyline must not change.
 const corrected=reviewContact(row,{state:'confirmed',action:'spike',team:'near',jersey:null,
  evaluation:'#',start_zone:4,end_zone:5});
 assert.deepEqual(corrected.direction.real,realBefore);
 assert.equal(corrected.direction.schematic.source,'human_correction');
 assert.equal(corrected.direction.schematic.status,'confirmed');
 const meta={source:'test',sourceStart:0,sourceEnd:10,duration:10,hasAudio:false};
 assert.match(contactsToDVW([corrected],meta,{homeHalf:'near',setNumber:1}).text,/\*\$\$A~#~~~45/);
 // Unconfirmed schematic zones stay out of DVW, real direction in CSV.
 const csv=contactsToCSV([row]);
 assert.match(csv,/direction_real_observed_json/);
 assert.match(csv,/observed_ball_only/);
 assert.match(csv,/direction_schematic_status/);
 assert.match(contactsToDVW([row],meta,{homeHalf:'near',setNumber:1}).text,/\*\$\$A~~/);
 // Re-enriching (outcome change) preserves confirmed schematic zones.
 const [again]=enrichContacts([corrected],ball,matrix,{outcome:null});
 assert.equal(again.direction.schematic.status,'confirmed');
 assert.equal(again.direction.schematic.start_zone,4);
 assert.equal(again.direction.real.observed_points.length,4);
 // Legacy flat direction migrates without losing endpoints or zones.
 const legacy=normalizeDirection({status:'confirmed',basis:'observed_ball_only',observed_points:39,
  image_start:[.55,.4],image_end:[.37,.39],court_start:null,court_end:null,
  projection_reliable:false,start_zone:null,end_zone:5,arrival_inside_court:null,evidence:'legacy'});
 assert.equal(legacy.real.observed_count,39);
 assert.deepEqual(legacy.real.image_start,[.55,.4]);
 assert.equal(legacy.schematic.end_zone,5);
 assert.equal(legacy.schematic.status,'confirmed');
});

test('first serve/spike confirmation keeps freshly enriched direction, zones and exported JSON',()=>{
 // Proposed contact: no direction yet, action still unknown. Confirming
 // it as spike is when enrichContacts first computes the direction;
 // the handler must not overwrite it with the pre-enrich null.
 const proposed={...spike,action:'contact',action_status:'uncertain',contact_status:'uncertain',review_state:'proposed'};
 const [confirmed]=applyContactReview([proposed],proposed,
  {state:'confirmed',action:'spike',team:'near',jersey:null,evaluation:'',start_zone:'',end_zone:''},ball,matrix);
 assert.equal(confirmed.review_state,'confirmed');
 assert.ok(confirmed.direction,'direction computed at first confirmation is kept');
 assert.equal(confirmed.direction.real.observed_count,4);
 assert.ok(confirmed.direction.schematic.start_zone&&confirmed.direction.schematic.end_zone);
 assert.equal(confirmed.direction.schematic.status,'proposed');
 // Zones picked in the table before any direction existed survive as
 // human-confirmed schematic zones on the fresh real direction.
 const [zoned]=applyContactReview([proposed],proposed,
  {state:'confirmed',action:'serve',team:'near',jersey:null,evaluation:'',start_zone:'6',end_zone:'5'},ball,matrix);
 assert.ok(zoned.direction.real.observed_points.length);
 assert.equal(zoned.direction.schematic.start_zone,6);
 assert.equal(zoned.direction.schematic.end_zone,5);
 assert.equal(zoned.direction.schematic.status,'confirmed');
 assert.equal(zoned.direction.schematic.source,'human_correction');
 // Re-confirming later keeps user zones while direction recomputes.
 const [again]=applyContactReview([zoned],zoned,
  {state:'confirmed',action:'serve',team:'near',jersey:null,evaluation:'+',start_zone:'6',end_zone:'5'},ball,matrix);
 assert.equal(again.direction.schematic.status,'confirmed');
 assert.equal(again.direction.schematic.start_zone,6);
 assert.equal(again.evaluation,'+');assert.equal(again.evaluation_status,'confirmed');
 // Direction is present in the exported project JSON, saved work intact.
 const analysis=newManualVideo({name:'part-02.mp4',size:123},300,960,540);
 analysis.rally_review={start:0,end:10,contacts:[confirmed]};
 const exported=JSON.parse(JSON.stringify(exportTracking(analysis)));
 assert.equal(exported.rally_review.contacts[0].direction.real.observed_count,4);
 assert.ok(exported.rally_review.contacts[0].direction.schematic.start_zone);
 assert.equal(exported.video_name,'part-02.mp4');
});
