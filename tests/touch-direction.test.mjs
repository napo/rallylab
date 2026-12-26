import test from 'node:test';
import assert from 'node:assert/strict';
import {courtZone,touchDirection,proposeEvaluation,enrichContacts,evaluationLabel} from '../web/touch-direction.mjs';
import {reviewContact,contactsToCSV,contactsToDVW} from '../web/contact-proposals.mjs';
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
 assert.equal(d.basis,'observed_ball_only');assert.equal(d.observed_points,4);
 assert.equal(d.estimated_points_context,1);assert.equal(d.status,'proposed');
 assert.ok(d.start_zone&&d.end_zone&&d.arrival_inside_court);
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
 assert.equal(row.evaluation_proposal.label,'winning_attack');
 const meta={source:'test',sourceStart:0,sourceEnd:10,duration:10,hasAudio:false};
 const unknown=contactsToDVW([row],meta,{homeHalf:'near',setNumber:1});
 assert.match(unknown.text,/\*\$\$A~~/); // rating ~, zones empty
 assert.doesNotMatch(contactsToCSV([row]),/"#"/);
 const confirmed=reviewContact(row,{state:'confirmed',action:'spike',team:'near',jersey:null,
  evaluation:'#',start_zone:row.direction.start_zone,end_zone:row.direction.end_zone});
 assert.equal(confirmed.evaluation_status,'confirmed');
 assert.equal(confirmed.direction.status,'confirmed');
 const dvw=contactsToDVW([confirmed],meta,{homeHalf:'near',setNumber:1});
 assert.match(dvw.text,new RegExp(`\\*\\$\\$A~#~~~${row.direction.start_zone}${row.direction.end_zone}`));
 assert.match(contactsToCSV([confirmed]),/"#"/);
 // corrected rating wins over proposal
 const corrected=reviewContact(row,{state:'confirmed',action:'spike',team:'near',jersey:null,evaluation:'+'});
 assert.equal(corrected.evaluation,'+');
});
test('serve direction and dug attack proposal',()=>{
 const serve={...spike,action:'serve'};
 const d=touchDirection(serve,ball,matrix);assert.ok(d.end_zone);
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
 // reception quality: confirmed pass -> set -> attack chain supports '+'
 const pass=mk('p',1,'near','pass'),setter=mk('e',1.8,'near','set'),att=mk('a',2.6,'near','spike');
 const rows=enrichContacts([pass,setter,att],null,null);
 assert.equal(rows[0].evaluation_proposal.value,'+');
 assert.equal(rows[0].evaluation_proposal.label,'positive_attack');
 assert.equal(rows[1].evaluation_proposal.value,'+');
 // pass alone with only a set after it: no vote
 assert.equal(enrichContacts([pass,setter],null,null)[0].evaluation_proposal.value,null);
 // terminal error: serve out, opponent point confirmed
 const serve=mk('v',1,'far','serve');
 const out={status:'proposed',arrival_inside_court:false};
 assert.equal(proposeEvaluation(serve,{direction:out,chain:[],outcome:{status:'confirmed',winner:'near'}}).value,'=');
 assert.equal(proposeEvaluation(serve,{direction:out,chain:[],outcome:null}).value,null);
 // serve mirrored from confirmed reception rating (OVS labels)
 const rec=mk('r',1.8,'near','pass',{evaluation:'#',evaluation_status:'confirmed'});
 assert.equal(proposeEvaluation(mk('v2',1,'far','serve'),{chain:[rec]}).value,'-');
 assert.equal(evaluationLabel('pass','#'),'perfect_pass');
 assert.equal(evaluationLabel('spike','!'),'blocked_for_reattack');
});
