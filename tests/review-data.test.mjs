import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {reviewedCase} from './support/reviewed-case.mjs';
import {workflowDOM} from './support/workflow-dom.mjs';
import {workflow,chooseFrame,confirmCalibration,selectPerson,identify,confirmPosition,currentPerson,currentFrame,markNonPlayer,exportTracking,newManualVideo} from '../web/tracking-workflow.mjs';
import {reviewReport,reviewConflicts,reviewFrameData} from '../web/review-data.mjs';
import {summary} from '../web/review-wizard.mjs';
import {annotate,completeReference,evaluate} from '../web/athletes.mjs';
const corners=[[0,1],[1,1],[1,0],[0,0]];
function calibrate(a,t){chooseFrame(a,t);workflow(a).fieldDraft={time:t,points:corners};confirmCalibration(a);}
async function scenario(){
 const a=await reviewedCase();a.provenance={engine_version:'regression',custom:{keep:true}};a.custom_extension={notes:['keep me']};
 calibrate(a,a.frames[0].t);
 const p=currentFrame(a).people.find(p=>p.track===3);workflow(a).selected=p.id;workflow(a).phase='identity';
 identify(a,'near',17,'unknown',true);confirmPosition(a,true);
 return a;
}
function preserves(before,after){
 // Every original key and value survives; initialization may add supported fields.
 if(before&&typeof before==='object'){
  if(Array.isArray(before)){assert.equal(after.length,before.length);before.forEach((v,i)=>preserves(v,after[i]));}
  else for(const [k,v] of Object.entries(before))preserves(v,after[k]);
 }else assert.deepEqual(after,before);
}
test('legacy lineup, exclusions and human provenance appear in new frame and shared summary',async()=>{
 const a=await scenario(),before=structuredClone(a),report=reviewReport(a),rows=summary(a,0);
 assert.equal(report.initial_lineup.length,12);assert.equal(report.initial_lineup.find(p=>p.id==='near-1').jersey,68);
 assert.equal(report.frames[0].people.find(p=>p.track===1).excluded,true);
 assert.equal(rows.find(p=>p.id==='near-2').track_id,3);assert.equal(rows.find(p=>p.id==='near-2').source,'human');
 assert.equal(rows.find(p=>p.id==='near-1').status,'unknown');
 assert.equal(rows.find(p=>p.id==='near-6').source,'human_legacy');
 assert.ok(report.conflicts.some(c=>c.kind==='human_binding'));assert.ok(report.conflicts.some(c=>c.kind==='draft_reference'));
 assert.deepEqual(a,before);
});
test('unknown and stale positions are retained with their calibration without claiming current coordinates',async()=>{
 const a=await scenario(),p=currentFrame(a).people.find(p=>p.track===3);
 assert.equal(reviewFrameData(a,{index:0}).people.find(q=>q.id===p.id).world,null);
 workflow(a).selected=p.id;workflow(a).phase='map';confirmPosition(a);
 const old=structuredClone(p.placement);workflow(a).fieldDraft={time:currentFrame(a).t,points:[[.1,1],[1,1],[1,0],[.1,0]]};confirmCalibration(a);
 const row=summary(a,0).find(p=>p.id==='near-2');assert.equal(row.calibration_current,false);assert.equal(row.world,null);assert.deepEqual(row.placement,old);
 assert.ok(reviewConflicts(a).some(c=>c.kind==='stale_calibration'));assert.deepEqual(p.placement,old);
});
test('manual frames and identities appear in summary and evaluation without inventing independent references',()=>{
 const a=newManualVideo({name:'manual.mp4',size:1},2,960,540);calibrate(a,.25);selectPerson(a,[.4,.7]);identify(a,'far',99,'libero');confirmPosition(a);
 const rows=summary(a,-1),row=rows.find(p=>p.jersey===99);assert.equal(row.status,'observed');assert.equal(row.is_libero,true);assert.equal(row.calibration_current,true);assert.ok(row.world.every(Number.isFinite));
 const result=evaluate(a);assert.equal(result.reviewed_frames,0);assert.equal(result.precision,null);assert.equal(result.workflow.frames.length,1);assert.equal(result.workflow.identities.find(p=>p.jersey===99).id,row.id);
});
test('raw evaluation is stable; corrected evaluation honors local exclusions without changing raw predictions',async()=>{
 const a=await reviewedCase();for(const p of a.athletes.players)annotate(a,0,p.id,'out_of_frame');completeReference(a,0);
 const raw=evaluate(a),frames=structuredClone(a.raw_frames);calibrate(a,a.frames[0].t);
 const target=currentFrame(a).people.find(p=>!p.non_player&&!['human','human_legacy'].includes(p.identity_source));assert.ok(target);
 workflow(a).selected=target.id;workflow(a).phase='identity';markNonPlayer(a);
 const after=evaluate(a),corrected=evaluate(a,{corrected:true});assert.equal(after.false_positives,raw.false_positives);assert.ok(corrected.false_positives<after.false_positives);
 assert.ok(corrected.workflow.frames[0].people.some(p=>p.excluded));assert.deepEqual(a.raw_frames,frames);
});
test('export/reopen/export preserves old drafts, observations, lineage, extensions and pending work',async()=>{
 const a=await scenario();workflow(a).identityDraft={key:'draft',team:'near',jersey:'24',role:'unknown'};
 const before=structuredClone(a),first=exportTracking(a),second=exportTracking(JSON.parse(JSON.stringify(first)));
 preserves(before,first);assert.deepEqual(a,before);assert.deepEqual(second,first);
 assert.ok(first.review_wizard.workflow.conflicts.some(c=>c.kind==='human_binding'));
 assert.deepEqual(first.athletes.references,a.athletes.references);assert.deepEqual(first.provenance,a.provenance);
});
test('UI import shows saved lineup and conflicts; two exports preserve the whole document',async()=>{
 const a=await scenario(),ui=await workflowDOM();try{
  const {$}=ui;$('wfImport').files=[{text:async()=>JSON.stringify(a)}];await $('wfImport').onchange();$('wfVideo').onseeked();
  assert.equal($('wfSavedContext').hidden,false);assert.match($('wfInitialLineup').children[0].textContent,/#68/);assert.ok($('wfDataConflicts').children.length);
  const first=await ui.exported();preserves(a,first);
  $('wfImport').files=[{text:async()=>JSON.stringify(first)}];await $('wfImport').onchange();$('wfVideo').onseeked();
  const second=await ui.exported();assert.deepEqual(second,first);assert.deepEqual(evaluate(second),evaluate(first));
 }finally{ui.close();}
});
const realPath=process.env.RALLYLAB_TRACKING_CASE??new URL('./fixtures/rallylab-tracking.json',import.meta.url);
test('external rallylab-tracking.json: full round trip and read-model consistency',async()=>{
 const bytes=await readFile(realPath),a=JSON.parse(bytes),first=exportTracking(a),second=exportTracking(JSON.parse(JSON.stringify(first)));
 preserves(a,first);assert.deepEqual(second,first);assert.deepEqual(reviewReport(second),reviewReport(first));
 const report=reviewReport(first);assert.equal(report.frames[0].people.filter(p=>p.excluded).length,3);assert.equal(summary(first,0).find(p=>p.jersey===22).person_id,'T4');assert.ok(report.frames[0].calibration.matrix);assert.ok(report.initial_lineup.every(p=>p.jersey===null));assert.deepEqual(evaluate(second),evaluate(first));
 const ui=await workflowDOM();try{
  const {$}=ui;$('wfImport').files=[{text:async()=>JSON.stringify(a)}];await $('wfImport').onchange();$('wfVideo').onseeked();
  assert.ok(ui.saved());const exported=await ui.exported();preserves(a,exported);
  $('wfImport').files=[{text:async()=>JSON.stringify(exported)}];await $('wfImport').onchange();$('wfVideo').onseeked();assert.deepEqual(await ui.exported(),exported);
 }finally{ui.close();}
 assert.deepEqual(await readFile(realPath),bytes);
});
