import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {project} from '../web/project.mjs';
import {newManualVideo,workflow,chooseFrame,calibrationDraft,confirmCalibration,selectPerson,identify,currentPerson,currentFrame,positionDraft,placeOnMap,placeOnPhoto,confirmPosition,mappedPeople,markUnrecognizable} from '../web/tracking-workflow.mjs';
const corners=[[0,1],[1,1],[1,0],[0,0]];
function manual(){const a=newManualVideo({name:'video.mp4',size:123},3,960,540);workflow(a);return a;}
function calibrate(a,t=0){chooseFrame(a,t);calibrationDraft(a);workflow(a).fieldDraft.points=structuredClone(corners);confirmCalibration(a);}

test('one ordered workflow keeps manual video frames separate from original inference data',()=>{
 const a=manual();assert.deepEqual(a.frames,[]);assert.deepEqual(a.raw_frames,[]);
 chooseFrame(a,.4);assert.equal(workflow(a).phase,'calibrate');assert.equal(a.athletes.calibration,null);
 assert.equal(currentFrame(a).calibration,undefined);calibrationDraft(a);assert.equal(a.corrections.length,0);
 workflow(a).fieldDraft.points=corners;confirmCalibration(a);assert.equal(workflow(a).phase,'person');
 selectPerson(a,[.3,.7]);assert.equal(workflow(a).phase,'identity');assert.equal(currentPerson(a).bbox,null);
 const identity=identify(a,'near',7,'libero');assert.equal(identity.role,'libero');assert.equal(workflow(a).phase,'map');
 confirmPosition(a);assert.equal(workflow(a).phase,'person');assert.deepEqual(a.frames,[]);assert.deepEqual(a.raw_frames,[]);
 assert.ok(a.athletes.players.every(p=>p.jersey===null));assert.equal(currentPerson(a).placement.source,'human_confirmed_projection');
});
test('photo to map and map to photo are the same calibrated ground point with explicit confirmation',()=>{
 const a=manual();calibrate(a);selectPerson(a,[.25,.75]);identify(a,'near',24);
 assert.deepEqual(positionDraft(a).world,[2.25,4.5]);assert.equal(currentPerson(a).placement,undefined);
 placeOnMap(a,[3,5]);const draft=positionDraft(a);const round=project(currentFrame(a).calibration.matrix,draft.image);
 round.forEach((v,i)=>assert.ok(Math.abs(v-[3,5][i])<1e-10));
 placeOnPhoto(a,[.6,.4]);assert.ok(Math.abs(positionDraft(a).world[0]-5.4)<1e-10);
 confirmPosition(a);assert.equal(currentPerson(a).placement.source,'human_photo');assert.equal(mappedPeople(a)[0].confirmed,true);
 const old=structuredClone(currentPerson(a).placement);workflow(a).phase='calibrate';workflow(a).fieldDraft={time:0,points:[[.1,1],[1,1],[1,0],[.1,0]]};confirmCalibration(a);
 assert.deepEqual(currentPerson(a).placement,old);assert.equal(mappedPeople(a)[0].confirmed,false);
});
test('jersey identity is stable across frames, duplicate confirmations are rejected and missing positions stay unknown',()=>{
 const a=manual();calibrate(a);selectPerson(a,[.2,.7]);const p=identify(a,'near',24);confirmPosition(a);
 selectPerson(a,[.7,.7]);const before=structuredClone(workflow(a).identities);assert.throws(()=>identify(a,'near',24),/già confermata/);assert.deepEqual(workflow(a).identities,before);
 identify(a,'far',24);confirmPosition(a,true);assert.equal(currentPerson(a).placement.world,null);assert.equal(mappedPeople(a).length,1);
 calibrate(a,1);selectPerson(a,[.25,.72]);assert.equal(identify(a,'near',24).id,p.id);assert.equal(workflow(a).identities.length,2);
});
test('old exports retain raw frames, references, observations, original IDs and their provenance',async()=>{
 const a=JSON.parse(await readFile(new URL('../web/examples/reference/sample.json',import.meta.url)));workflow(a);
 const d=a.frames[0].detections[0],player=a.athletes.players[0];player.jersey=player.starter_jersey=24;
 a.athletes.observations.push({frame:0,athlete_id:player.id,track_id:d.track_id,bbox:[...d.bbox],source:'human'});
 const original={raw:structuredClone(a.raw_frames),frames:structuredClone(a.frames),athletes:structuredClone(a.athletes)};
 calibrate(a,132);selectPerson(a,[(d.bbox[0]+d.bbox[2])/2,(d.bbox[1]+d.bbox[3])/2]);
 assert.equal(currentPerson(a).identity,player.id);assert.throws(()=>identify(a,'near',12),/conferma umana/);
 assert.equal(identify(a,'near',24).id,player.id);confirmPosition(a);
 assert.deepEqual(a.raw_frames,original.raw);assert.deepEqual(a.frames,original.frames);assert.deepEqual(a.athletes,original.athletes);
 const copy=JSON.parse(JSON.stringify(a));workflow(copy);assert.deepEqual(currentPerson(copy).placement,currentPerson(a).placement);
});
test('unrecognizable rejects a proposal without displaying its old identity as confirmed',()=>{
 const a=manual();calibrate(a);selectPerson(a,[.2,.6]);const person=currentPerson(a);workflow(a).identities.push({id:'proposal',team:'near',jersey:7,role:'unknown'});person.identity='proposal';person.identity_source='proposal';
 markUnrecognizable(a);assert.equal(person.identity,null);assert.equal(person.unrecognizable,true);confirmPosition(a,true);assert.equal(person.placement.source,'human_unknown');
});
test('invalid input and inconsistent work data cannot silently create a confirmed position',()=>{
 const a=manual();assert.throws(()=>selectPerson(a,[.5,.5]),/Conferma/);
 calibrate(a);selectPerson(a,[.2,.8]);assert.throws(()=>identify(a,'near',0),/1 a 99/);
 identify(a,'near',2);assert.throws(()=>placeOnMap(a,[100,100]),/pianta/);assert.equal(currentPerson(a).placement,undefined);
 const copy=structuredClone(a);workflow(copy).phase='unknown';assert.throws(()=>workflow(copy),/non supportato/);
});

test('non-player classification preserves detections, removes map participation and can be corrected',async()=>{
 const {markNonPlayer}=await import('../web/tracking-workflow.mjs');
 const a=JSON.parse(await readFile(new URL('../web/examples/reference/sample.json',import.meta.url)));workflow(a);
 const originals={raw:structuredClone(a.raw_frames),frames:structuredClone(a.frames),athletes:structuredClone(a.athletes)};
 calibrate(a,132);const d=a.frames[0].detections[0];selectPerson(a,[(d.bbox[0]+d.bbox[2])/2,(d.bbox[1]+d.bbox[3])/2]);
 const p=currentPerson(a);markNonPlayer(a);assert.equal(workflow(a).phase,'person');assert.equal(p.non_player,true);assert.equal(p.identity,null);assert.equal(p.placement,undefined);
 assert.ok(!mappedPeople(a).some(q=>q.id===p.id));assert.deepEqual(a.raw_frames,originals.raw);assert.deepEqual(a.frames,originals.frames);assert.deepEqual(a.athletes,originals.athletes);
 const copy=JSON.parse(JSON.stringify(a));workflow(copy);assert.equal(currentPerson(copy).non_player,true);
 selectPerson(a,p.point);identify(a,'near',7);assert.equal(p.non_player,undefined);confirmPosition(a);assert.ok(mappedPeople(a).some(q=>q.id===p.id));
 assert.throws(()=>markNonPlayer(a),/conferma umana/);assert.equal(p.identity_source,'human');
 markNonPlayer(a,true);assert.equal(p.placement,undefined);assert.equal(p.identity,null);assert.equal(mappedPeople(a).some(q=>q.id===p.id),false);
});

test('frame previews use only same-time detections or annotations and do not create work frames',async()=>{
 const {framePreview}=await import('../web/tracking-workflow.mjs');
 const a=JSON.parse(await readFile(new URL('../web/examples/reference/sample.json',import.meta.url)));workflow(a);const before=structuredClone(a);
 const preview=framePreview(a,132);assert.ok(preview.people.length>0);assert.ok(preview.people.every(p=>p.bbox));assert.deepEqual(a,before);
 preview.people[0].bbox[0]=0;assert.deepEqual(a,before);assert.equal(framePreview(a,132.2),null);assert.equal(framePreview(a,133.9999),null);
 calibrate(a,132.2);selectPerson(a,[.5,.7]);identify(a,'near',7);confirmPosition(a);const saved=framePreview(a,132.2);
 assert.equal(saved.people.length,1);assert.equal(saved.people[0].identity_source,'human');assert.equal(framePreview(a,132.3),null);
});
test('sequence review counts unresolved people without promoting proposals or invalidated positions',async()=>{
 const {frameProgress,reviewFrame}=await import('../web/tracking-workflow.mjs');
 const a=manual();calibrate(a);selectPerson(a,[.2,.7]);identify(a,'near',7);confirmPosition(a,true);
 selectPerson(a,[.5,.7]);markUnrecognizable(a);confirmPosition(a);selectPerson(a,[.7,.7]);
 assert.deepEqual(frameProgress(currentFrame(a)),{checked:2,excluded:0,reviewed:0,pending:1,total:3});
 const original=structuredClone(a);reviewFrame(a,0);assert.equal(workflow(a).phase,'review');assert.equal(workflow(a).selected,null);assert.deepEqual(a.corrections,original.corrections);
 assert.throws(()=>reviewFrame(a,2),/non presente/);const copy=JSON.parse(JSON.stringify(a));assert.equal(workflow(copy).phase,'review');
 workflow(a).phase='calibrate';workflow(a).fieldDraft={time:0,points:[[.1,1],[1,1],[1,0],[.1,0]]};confirmCalibration(a);
 assert.equal(frameProgress(currentFrame(a)).checked,0);assert.equal(frameProgress(currentFrame(a)).pending,3);
});

test('person review states, optional identity, unprojectable list and reversible exclusion preserve work',async()=>{
 const {framePeopleReview,unprojectablePeople,savePersonReview,markNonPlayer,restorePerson,exportTracking}=await import('../web/tracking-workflow.mjs');
 const a=manual();chooseFrame(a,0);calibrationDraft(a);workflow(a).fieldDraft.points=[[.4,1],[.6,1],[.6,0],[.4,0]];confirmCalibration(a);
 const f=currentFrame(a);
 f.people.push(
  {id:'R1',track:null,bbox:[.42,.2,.48,.7],point:[.45,.7],identity:null,identity_source:'unknown',source:'rfdetr_proposal',score:.9},
  {id:'R2',track:null,bbox:[.5,.2,.56,.7],point:[.53,.7],identity:null,identity_source:'unknown',source:'rfdetr_proposal',score:.8},
  {id:'R3',track:null,bbox:[.95,.2,1,.7],point:[.99,.7],identity:null,identity_source:'unknown',source:'rfdetr_proposal',score:.7});
 workflow(a).selected='R1';
 assert.deepEqual(framePeopleReview(a).map(r=>r.state),['proposal','proposal','to_verify']);
 assert.deepEqual(unprojectablePeople(a).map(r=>r.person.id),['R3']);
 savePersonReview(a,{jersey:null});
 assert.equal(framePeopleReview(a)[0].state,'to_verify'); // position saved, identity optional and still unassigned
 assert.equal(currentPerson(a).id,'R2'); // Salva e prossima
 savePersonReview(a,{team:'near',jersey:7});
 assert.equal(framePeopleReview(a)[1].state,'confirmed');
 workflow(a).selected='R2';markNonPlayer(a,true);
 const excluded=framePeopleReview(a)[1];assert.equal(excluded.state,'excluded');
 assert.equal(excluded.person.exclusion.source,'rfdetr_proposal');assert.equal(excluded.person.exclusion.previous.placement.source,'human_confirmed_projection');
 const exported=exportTracking(a),copy=JSON.parse(JSON.stringify(exported));workflow(copy);
 assert.equal(copy.review_wizard.workflow.frames[0].people[1].exclusion.previous.identity,excluded.person.exclusion.previous.identity);
 restorePerson(a);assert.equal(framePeopleReview(a)[1].state,'confirmed');assert.equal(currentPerson(a).placement.source,'human_confirmed_projection');
});

test('needs_reconfirmation blocks definitive calibration and preserves draft and previous data',()=>{
 const a=manual();calibrate(a);selectPerson(a,[.25,.75]);identify(a,'near',24);confirmPosition(a);
 const previous=structuredClone(currentFrame(a).calibration),placement=structuredClone(currentPerson(a).placement);
 workflow(a).phase='calibrate';
 workflow(a).fieldDraft={time:0,points:[[.83,.64],[.58,.71],[.22,.61],[.42,.58]]};
 assert.throws(()=>confirmCalibration(a,{cameraView:'side',teamAViewHalf:'left',nearSideline:'x0',source:'human'}),/Calibrazione non confermata.*bordo 4–1.*bordo vicino coerente è 3–2.*bozza e i dati precedenti sono conservati/);
 assert.equal(workflow(a).phase,'calibrate');
 assert.deepEqual(workflow(a).fieldDraft.points,[[.83,.64],[.58,.71],[.22,.61],[.42,.58]]);
 assert.deepEqual(currentFrame(a).calibration,previous);
 assert.deepEqual(currentPerson(a).placement,placement);
});

test('manual map rotation preference persists export/reopen, old works compatible',async()=>{
 const {exportTracking}=await import('../web/tracking-workflow.mjs');
 const a=manual();calibrate(a);selectPerson(a,[.3,.7]);identify(a,'near',7);confirmPosition(a);
 const before=structuredClone(currentFrame(a));
 workflow(a).map_rotation_deg=270;
 const out=exportTracking(a),reopened=JSON.parse(JSON.stringify(out));
 assert.equal(workflow(reopened).map_rotation_deg,270);
 assert.deepEqual(exportTracking(reopened),out);
 assert.deepEqual(currentFrame(reopened).people,before.people);
 assert.deepEqual(currentFrame(reopened).calibration,before.calibration);
 delete workflow(a).map_rotation_deg; // reset to camera proposal
 assert.ok(exportTracking(a));
 workflow(a).map_rotation_deg=45;
 assert.throws(()=>workflow(a),/Rotazione mappa/);
});
