import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initializeReview} from '../web/tracking.mjs';
import {workflow,chooseFrame,confirmCalibration,selectPerson,identify,savePersonReview,personCard,jerseySuggestions,adjacentPerson,associationCandidates,decidePersonLink,exportTracking,markNonPlayer,restorePerson} from '../web/tracking-workflow.mjs';
import {proposeWorkflowTracking} from '../web/workflow-tracking.mjs';
import {applyPersonProposals} from '../web/person-proposals.mjs';
import {ensureAthletes} from '../web/athletes.mjs';

function synthetic(){
 const box=[.1,.1,.2,.4],box2=[.6,.1,.7,.4];
 const a=initializeReview({schema:'rallylab-detections/1',video_name:'synthetic',video_size:1,start:0,end:2,fps:3,
  frames:[0,1/3,2/3].map(t=>({t,detections:[{track_id:4,class_id:0,bbox:[...box]},{track_id:5,class_id:0,bbox:[...box2]}]}))});
 ensureAthletes(a);a.athletes.players[0].jersey=a.athletes.players[0].starter_jersey=9;
 chooseFrame(a,0);workflow(a).fieldDraft={time:0,points:[[0,1],[1,1],[1,0],[0,0]]};confirmCalibration(a);
 return a;
}
const frame=(a,t)=>workflow(a).frames.find(f=>f.t===t);
const person=(a,t,id)=>frame(a,t).people.find(p=>p.id===id);

test('card: save only unknown team and detection note, identity stays unknown and nothing propagates',()=>{
 const a=synthetic();workflow(a).selected='T4';
 savePersonReview(a,{team:'unknown',jersey:null,detectionNote:'maglia coperta',name:'Forse Anna'});
 const p=person(a,0,'T4');
 assert.equal(p.identity,null);assert.equal(p.review_card.team,'unknown');assert.equal(p.review_card.jersey,null);
 assert.equal(p.review_card.detection_note,'maglia coperta');assert.equal(p.review_card.name,'Forse Anna');
 assert.equal(person(a,0,'T5').review_card,undefined,'no propagation to another detection');
 assert.throws(()=>{workflow(a).selected='T5';savePersonReview(a,{team:'unknown',jersey:7});},/scegli anche la squadra/);
});

test('card: jersey, name, nickname and stable note live on the stable identity; suggestions include lineups',()=>{
 const a=synthetic();workflow(a).selected='T4';
 assert.ok(jerseySuggestions(a,'near').some(s=>s.jersey===9));
 savePersonReview(a,{team:'near',jersey:9,name:'Anna',nickname:'Annetta',detectionNote:'solo qui',stableNote:'capitana'});
 const identity=workflow(a).identities.find(i=>i.jersey===9);
 assert.equal(identity.name,'Anna');assert.equal(identity.nickname,'Annetta');assert.equal(identity.stable_note,'capitana');
 assert.equal(personCard(a,person(a,0,'T4')).detection_note,'solo qui');
 assert.ok(jerseySuggestions(a,'near').some(s=>s.jersey===9&&s.nickname==='Annetta'));
});

test('associations: tracker proposes, user decides same/different/undetermined, separation keeps corrections',()=>{
 const a=synthetic();workflow(a).selected='T4';identify(a,'near',9);
 proposeWorkflowTracking(a);
 workflow(a).phase='review';workflow(a).time=1/3;workflow(a).selected='T4';
 const candidates=associationCandidates(a);
 assert.ok(candidates.some(c=>c.t===0&&c.source==='tracker'),'crop sequence includes the anchor frame');
 assert.ok(candidates.every(c=>c.link_status==='proposed'),'tracker ID is only a proposal');
 // Give the detection its own corrections first.
 savePersonReview(a,{team:'unknown',jersey:null,detectionNote:'nota mia'});
 workflow(a).selected='T4';
 const anchor=candidates.find(c=>c.t===0);
 decidePersonLink(a,anchor.ref,'same');
 assert.equal(person(a,1/3,'T4').identity_source,'human','confirmed link lets identity travel');
 decidePersonLink(a,anchor.ref,'different');
 const p=person(a,1/3,'T4');
 assert.equal(p.identity,null,'separating undoes only the link propagation');
 assert.equal(p.review_card.detection_note,'nota mia','corrections survive separation');
 proposeWorkflowTracking(a);
 assert.equal(person(a,1/3,'T4').identity,null,'tracker never re-proposes a separated association');
 workflow(a).time=2/3;workflow(a).selected='T4';
 const other=associationCandidates(a).find(c=>c.t===0);
 decidePersonLink(a,other.ref,'undetermined');
 assert.equal(workflow(a).person_links.find(l=>l.status==='undetermined').decided_by,'human');
});

test('navigation: previous and skip stay in the frame, skip records no decision',()=>{
 const a=synthetic();workflow(a).selected='T4';
 assert.equal(adjacentPerson(a,1,{skip:true}).id,'T5');
 assert.equal(person(a,0,'T4').review_card.skipped,true);
 assert.equal(adjacentPerson(a,-1).id,'T4');
});

test('exclusion stays reversible and regeneration does not resurface it as new',()=>{
 const a=synthetic();workflow(a).selected='T5';markNonPlayer(a);
 const result=applyPersonProposals(frame(a,0),{t:0,people:[{bbox:[.6,.1,.7,.4],score:.9}]});
 assert.equal(result.added,0);assert.equal(person(a,0,'T5').non_player,true);
});

test('export, reopen and re-export keep card, links and stable fields; old work still loads',()=>{
 const a=synthetic();workflow(a).selected='T4';
 savePersonReview(a,{team:'near',jersey:9,name:'Anna',nickname:'Annetta',detectionNote:'d',stableNote:'s'});
 proposeWorkflowTracking(a);workflow(a).phase='review';workflow(a).time=1/3;workflow(a).selected='T4';
 decidePersonLink(a,associationCandidates(a).find(c=>c.t===0).ref,'same');
 const out=exportTracking(a),reopened=JSON.parse(JSON.stringify(out));
 assert.deepEqual(exportTracking(reopened),out);
 assert.equal(workflow(reopened).person_links[0].status,'same');
 assert.equal(workflow(reopened).identities[0].stable_note,'s');
 const old=synthetic();delete workflow(old).person_links;
 for(const f of workflow(old).frames)for(const p of f.people)delete p.review_card;
 assert.ok(exportTracking(old),'legacy work without new fields still exports');
});

test('participation: Non partecipa al gioco is reversible, saved and advances; undetermined saves without identity',()=>{
 const a=synthetic();workflow(a).selected='T4';
 markNonPlayer(a,false,{advance:true});
 const excluded=person(a,0,'T4');
 assert.equal(excluded.non_player,true);
 assert.equal(excluded.exclusion.participation,'non_participant');
 assert.equal(excluded.exclusion.label,'Non partecipa al gioco');
 assert.equal(excluded.review_card.participation,'non_participant');
 assert.equal(workflow(a).selected,'T5','advance to next person');
 const exported=exportTracking(a);
 assert.equal(exported.review_wizard.workflow.frames[0].people.find(p=>p.id==='T4').exclusion.participation,'non_participant');
 workflow(a).selected='T4';
 restorePerson(a);
 assert.equal(person(a,0,'T4').non_player,undefined);
 savePersonReview(a,{team:'unknown',jersey:null,participation:'undetermined',detectionNote:'non so'}) ;
 assert.equal(person(a,0,'T4').review_card.participation,'undetermined');
 assert.equal(person(a,0,'T4').identity,null);
});

test('court orientation: camera and team A half saved; set change updates half, identities preserved',()=>{
 const a=synthetic();
 const first=currentFrameOrientation(a);
 assert.equal(first.camera_view,'end');
 assert.equal(first.team_a_view_half,'near');
 assert.equal(first.team_a_physical_half,'y0');
 workflow(a).selected='T4';identify(a,'near',9);
 const identityBefore=structuredClone(workflow(a).identities);const identityId=person(a,0,'T4').identity;
 workflow(a).phase='calibrate';
 workflow(a).fieldDraft={time:0,points:[[0,1],[1,1],[1,0],[0,0]]};
 confirmCalibration(a,{cameraView:'end',teamAViewHalf:'far',source:'human'});
 const second=currentFrameOrientation(a);
 assert.equal(second.team_a_view_half,'far');
 assert.equal(second.team_a_physical_half,'y18');
 assert.equal(second.team_b_physical_half,'y0');
 assert.deepEqual(workflow(a).identities,identityBefore,'team A/B identity records unchanged');
 assert.equal(person(a,0,'T4').identity,identityId);
 const exported=exportTracking(a);
 assert.equal(exported.review_wizard.workflow.frames[0].calibration.court_orientation.team_a_physical_half,'y18');
});
function currentFrameOrientation(a){return workflow(a).frames.find(f=>f.t===workflow(a).time).calibration.court_orientation;}

import {personQuestion,identityUsage} from '../web/tracking-workflow.mjs';
test('guided question: saved decisions are not re-asked; same identity reused across frames, conflict only same frame',()=>{
 const a=synthetic();workflow(a).selected='T4';
 assert.equal(personQuestion(a).step,'participation');
 savePersonReview(a,{team:'near',jersey:7,name:'Anna',stableNote:'capitana',advance:false});
 assert.notEqual(personQuestion(a).step,'participation');
 // second frame, same athlete tagged again: reuse, no duplicate, no blanking
 chooseFrame(a,1/3);workflow(a).fieldDraft={time:1/3,points:[[0,1],[1,1],[1,0],[0,0]]};confirmCalibration(a);
 workflow(a).selected='T4';
 const before=identityUsage(a,{team:'near',jersey:7});
 assert.equal(before.otherFrames.length,1);assert.equal(before.sameFrame.length,0);
 const identitiesBefore=workflow(a).identities.filter(i=>i.jersey===7).length;
 savePersonReview(a,{team:'near',jersey:7,advance:false});
 assert.equal(workflow(a).identities.filter(i=>i.jersey===7).length,identitiesBefore,'no second athlete created');
 assert.equal(workflow(a).identities.find(i=>i.jersey===7).name,'Anna','saved name not blanked');
 assert.equal(person(a,0,'T4').identity,person(a,1/3,'T4').identity);
 // same frame conflict is reported and save is blocked, prior confirmation intact
 workflow(a).selected='T5';
 assert.equal(identityUsage(a,{team:'near',jersey:7}).sameFrame.length,1);
 assert.throws(()=>savePersonReview(a,{team:'near',jersey:7,advance:false}),/già confermata su un’altra persona/);
 assert.equal(person(a,1/3,'T4').identity,before.identity.id);
});
