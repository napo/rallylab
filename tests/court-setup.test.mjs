import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initializeReview} from '../web/tracking.mjs';
import {homography} from '../web/project.mjs';
import {ensureAthletes,referenceFrame,annotate} from '../web/athletes.mjs';
import {metadata,applyLineup} from '../web/review-wizard.mjs';
import {pendingLibero} from '../web/review-flow.mjs';
import {courtLayout,courtPeople,halfPoint,calibrateCourt,assignShirt,fieldOverlay,initialField,moveFieldCorner,teamName,renameTeam} from '../web/court-setup.mjs';

const corners=[[0,1],[1,1],[1,0],[0,0]];
function sample(){
 const detections=[{class_id:0,track_id:1,bbox:[.2,.5,.3,.75]},{class_id:0,track_id:2,bbox:[.6,.1,.7,.25]},{class_id:0,track_id:3,bbox:[.4,.4,.5,.6]}];
 const a=initializeReview({schema:'rallylab-detections/1',video_name:'test',video_size:1,start:0,end:1,fps:3,frames:[{t:0,detections},{t:1/3,detections:structuredClone(detections)}]});ensureAthletes(a);return a;
}
test('court projection uses the feet and calibration, separates the halves, and never fills missing positions',()=>{
 const a=sample();assert.equal(courtLayout(a).ready,false);assert.deepEqual(courtPeople(a,0),[]);
 calibrateCourt(a,corners,0);const people=courtPeople(a,0);assert.equal(people.length,3);
 assert.deepEqual(people.map(p=>p.half),[0,1,0]);assert.ok(Math.abs(people[0].x-2.25)<1e-8);assert.ok(Math.abs(people[0].y-4.5)<1e-8);
 assert.match(courtLayout(a).labels.near,/vicina/);assert.match(courtLayout(a).labels.far,/lontana/);
 a.frames[0].detections[0].bbox=[0,0,.1,.05];assert.notDeepEqual(courtPeople(a,0)[0],people[0]);
 const off=halfPoint({x:-10,y:-5,half:0});assert.ok(off.left<0&&off.top>100);
 a.athletes.calibration=Array(9).fill(0);assert.equal(courtLayout(a).ready,false);assert.deepEqual(courtPeople(a,0),[]);
});
test('side-on footage gets left/right tabs; swapping the halves never renames identities',()=>{
 const a=sample();a.athletes.calibration=homography([[0,1],[0,0],[1,0],[1,1]]);
 const first=courtLayout(a);assert.equal(first.lateral,true);assert.match(first.labels.near,/sinistra/);assert.match(first.labels.far,/destra/);
 const players=structuredClone(a.athletes.players);metadata(a).court_setup={swapped:true};
 assert.match(courtLayout(a).labels.near,/destra/);assert.deepEqual(a.athletes.players,players);
});
test('new visible jerseys, including libero, have no invented rotation or replaced starter; references stay independent',()=>{
 const a=sample();referenceFrame(a,0);const raw=structuredClone(a.raw_frames),refs=structuredClone(a.athletes.references);
 const p=assignShirt(a,0,1,'near',24),libero=assignShirt(a,0,3,'near',7,'libero');
 assert.equal(p.rotation_slot,null);assert.equal(p.starter_jersey,null);assert.equal(p.role,'unknown');
 assert.equal(libero.rotation_slot,null);assert.equal(libero.starter_jersey,null);assert.equal(libero.is_libero,true);
 assert.equal(a.athletes.players.length,14);assert.deepEqual(a.athletes.references,refs);assert.deepEqual(a.raw_frames,raw);assert.equal(pendingLibero(a),undefined);
 const players=structuredClone(a.athletes.players);applyLineup(a,players,1);assert.deepEqual(a.athletes.players,players);
 assert.equal(assignShirt(a,1,1,'near',24).id,p.id);assert.equal(a.athletes.players.length,14);
 assert.notEqual(assignShirt(a,0,2,'far',24).id,p.id);
 assert.throws(()=>annotate(a,0,p.id,'visible',[.2,.5,.3,.75]),/riferimento/);
 assert.throws(()=>annotate(a,1,p.id,'visible',[.2,.5,.3,.75]),/riferimento/);
 assert.deepEqual(a.athletes.references,refs);assert.doesNotThrow(()=>initializeReview(JSON.parse(JSON.stringify(a))));ensureAthletes(a);
});
test('jersey conflicts roll back atomically, and existing human identities retain their ID and provenance',()=>{
 const a=sample(),p=a.athletes.players.find(p=>p.id==='near-6');p.jersey=24;p.starter_jersey=24;
 assert.equal(assignShirt(a,0,1,'near',24).id,'near-6');assert.equal(a.athletes.players.length,12);
 const before=structuredClone(a);assert.throws(()=>assignShirt(a,0,3,'near',24),/già confermata/);assert.deepEqual(a,before);
 assert.throws(()=>assignShirt(a,0,1,'near',12),/già una conferma/);assert.deepEqual(a,before);
 assert.throws(()=>assignShirt(a,0,2,'far',0),/1 a 99/);assert.deepEqual(a,before);
 assert.equal(a.athletes.observations.find(o=>o.frame===0&&o.track_id===1).source,'human');
});


test('editable field has a perimeter, net and attack lines projected from court dimensions',()=>{
 const a=sample(),first=initialField(a);assert.equal(first.length,4);assert.equal(a.athletes.calibration,null);
 const overlay=fieldOverlay(corners);assert.deepEqual(overlay.boundary,corners);assert.deepEqual(overlay.lines.map(l=>l.kind),['attack','net','attack']);
 for(const [i,y] of [2/3,1/2,1/3].entries())for(const p of overlay.lines[i].points)assert.ok(Math.abs(p[1]-y)<1e-10);
 const moved=moveFieldCorner(first,0,[.1,.9]);assert.deepEqual(first,initialField(a));assert.deepEqual(moved[0],[.1,.9]);
 assert.throws(()=>fieldOverlay([corners[0],corners[2],corners[1],corners[3]]),/convesso|ordine/);
 calibrateCourt(a,corners,0);initialField(a).forEach((p,i)=>p.forEach((v,j)=>assert.ok(Math.abs(v-corners[i][j])<1e-10)));
});
test('team names are editable labels and never change jersey identities or side mapping',()=>{
 const a=sample();assert.equal(teamName(a,'near'),'Squadra A');assert.equal(teamName(a,'far'),'Squadra B');
 calibrateCourt(a,corners,0);const players=structuredClone(a.athletes.players),layout=courtLayout(a);
 renameTeam(a,'near','  Volley Life  ',0);renameTeam(a,'far','Anguillara',0);
 assert.equal(teamName(a,'near'),'Volley Life');assert.equal(teamName(a,'far'),'Anguillara');
 assert.deepEqual(a.athletes.players,players);assert.deepEqual(courtLayout(a),layout);
 assert.throws(()=>renameTeam(a,'near',' ',0),/1 a 60/);assert.equal(teamName(a,'near'),'Volley Life');
});
