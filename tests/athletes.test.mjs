import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initializeReview} from '../web/tracking.mjs';
import {ensureAthletes,referenceFrame,annotate,completeReference,bindAthlete,athleteState,proposeTracking,evaluate,validateAthletes,matchBoxes} from '../web/athletes.mjs';
const box=[.1,.1,.2,.4],other=[.7,.1,.8,.4];
function sample(){return initializeReview({schema:'rallylab-detections/1',video_name:'test',video_size:1,start:0,end:2,fps:3,frames:[{t:0,detections:[{track_id:1,bbox:box,class_id:0,confidence:.9},{track_id:2,bbox:other,class_id:0,confidence:.9}]},{t:1/3,detections:[{track_id:7,bbox:box,class_id:0,confidence:.8}]},{t:2/3,detections:[]},{t:1,detections:[{track_id:9,bbox:other,class_id:0,confidence:.9}]}]});}
function reference(a,i){const r=ensureAthletes(a);for(const p of r.players)annotate(a,i,p.id,'out_of_frame');annotate(a,i,'near-1','visible',box);completeReference(a,i);}
test('references remain independent, require twelve visibility states, preserve raw results',()=>{const a=sample();referenceFrame(a,0);annotate(a,0,'near-1','visible',box);assert.throws(()=>completeReference(a,0));reference(a,0);a.frames[0].detections[0].bbox=other;assert.deepEqual(a.athletes.references[0].labels[0].bbox,box);assert.deepEqual(a.raw_frames[0].detections[0].bbox,box);assert.equal(evaluate(a).misses,0);assert.equal(evaluate(a,{corrected:true}).misses,1);annotate(a,0,'near-1','occluded');assert.equal(a.athletes.references[0].complete,false);});
test('metrics measure misses, false positives and identity switches, not box totals',()=>{const a=sample();for(const i of [0,1,2])reference(a,i);referenceFrame(a,3);const result=evaluate(a);assert.deepEqual([result.reviewed_frames,result.skipped_frames,result.visible,result.matched,result.misses,result.false_positives,result.id_switches],[3,1,3,2,1,1,1]);assert.equal(result.recall,2/3);assert.equal(result.precision,2/3);});
test('empty references never yield a fabricated accuracy',()=>{const result=evaluate(sample());assert.equal(result.recall,null);assert.equal(result.precision,null);assert.equal(result.reviewed_frames,0);});
test('one detection cannot satisfy two reference athletes; matching maximizes cardinality',()=>{assert.equal(matchBoxes([{bbox:box},{bbox:box}],[{bbox:box}],.5).length,1);const labels=[{bbox:[0,0,.5,1]},{bbox:[0,0,.25,1]}],ds=[{bbox:[0,0,.25,1]},{bbox:[.25,0,.5,1]}];assert.equal(matchBoxes(labels,ds,.5).length,2);});
test('persistent identities survive gaps; proposals are never confirmed observations',()=>{const a=sample();bindAthlete(a,0,'near-1',1);proposeTracking(a);assert.equal(athleteState(a,0,'near-1').status,'observed');assert.equal(athleteState(a,1,'near-1').status,'proposed');assert.equal(athleteState(a,2,'near-1').status,'unknown');assert.equal(athleteState(a,3,'near-1').bbox,null);assert.equal(a.athletes.players.length,12);assert.equal(a.frames[2].detections.length,0);const round=initializeReview(JSON.parse(JSON.stringify(a)));assert.deepEqual(round.athletes,a.athletes);assert.deepEqual(round.raw_frames,a.raw_frames);});
test('ambiguous crossings do not force assignments; stale bindings become unknown',()=>{const a=sample();a.frames[1].detections.push({track_id:8,bbox:box,class_id:0,confidence:.8});bindAthlete(a,0,'near-1',1);assert.throws(()=>bindAthlete(a,0,'far-1',1));proposeTracking(a);assert.equal(athleteState(a,1,'near-1').status,'unknown');a.frames[0].detections[0].bbox=other;assert.equal(athleteState(a,0,'near-1').source,'detection_changed');});
test('human unknown overrides proposal and blocks propagation',()=>{const a=sample();bindAthlete(a,0,'near-1',1);bindAthlete(a,1,'near-1',null);proposeTracking(a);assert.equal(athleteState(a,1,'near-1').status,'unknown');});
test('libero replaces a starter in one of six slots and cannot duplicate another jersey',()=>{const a=sample(),r=ensureAthletes(a);r.players[0].starter_jersey=5;r.players[0].jersey=12;r.players[0].is_libero=true;assert.doesNotThrow(()=>validateAthletes(r,a));r.players[1].jersey=12;r.players[1].starter_jersey=12;assert.throws(()=>validateAthletes(r,a));r.players[1].jersey=null;r.players[1].starter_jersey=null;r.players[1].rotation_slot=1;assert.throws(()=>validateAthletes(r,a));});
test('calibration can reject a candidate outside the court without inventing a position',()=>{const a=sample();bindAthlete(a,0,'near-1',1);a.athletes.calibration=[1000,0,0,0,1000,0,0,0,1];proposeTracking(a);assert.equal(athleteState(a,1,'near-1').status,'unknown');});


test('tracking proposals are independent of initial rotation slots and roster display order',()=>{
 const original=sample();original.frames[1].detections.push({track_id:8,bbox:other,class_id:0,confidence:.8});
 bindAthlete(original,0,'near-1',1);bindAthlete(original,0,'far-1',2);
 const alternate=structuredClone(original),cycle={1:6,6:5,5:4,4:3,3:2,2:1};
 alternate.athletes.players.reverse();
 for(const p of alternate.athletes.players)p.rotation_slot=cycle[p.rotation_slot];
 alternate.frames[1].detections.reverse();
 proposeTracking(original);proposeTracking(alternate);
 const observations=a=>a.athletes.observations.filter(o=>o.frame===1).sort((a,b)=>a.athlete_id.localeCompare(b.athlete_id));
 assert.equal(observations(original).length,2);assert.deepEqual(observations(alternate),observations(original));
 assert.equal(athleteState(alternate,1,'near-1').track_id,7);assert.equal(athleteState(alternate,1,'far-1').track_id,8);
 assert.equal(athleteState(alternate,1,'near-1').status,'proposed');
});
