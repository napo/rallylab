import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {previewLineup,recoverLineup} from '../web/lineup-recovery.mjs';
import {exportTracking} from '../web/tracking-workflow.mjs';
import {reviewReport} from '../web/review-data.mjs';
const reviewedCase=async()=>JSON.parse(await readFile(new URL('./fixtures/rallylab-detections-reviewed.json',import.meta.url)));
import {workflowDOM} from './support/workflow-dom.mjs';
const current=async()=>JSON.parse(await readFile(new URL('./fixtures/rallylab-tracking.json',import.meta.url)));
test('lineup-only recovery previews 24 versus 22 and preserves every current video association',async()=>{
 const a=await current(),old=await reviewedCase(),before=structuredClone(a),plan=previewLineup(a,old,{file:'rallylab-detections-reviewed.json'});
 assert.deepEqual(a,before);assert.ok(plan.conflicts.some(c=>c.old_jersey===24&&c.current_jersey===22&&c.person==='T4'&&c.t===132&&c.status==='needs_review'));assert.equal(plan.ignored_observations,17);assert.equal(plan.rows.filter(r=>r.status==='recover').length,12);
 const out=recoverLineup(a,old);assert.equal(out.athletes.players.find(p=>p.id==='near-6').jersey,24);
 for(const k of Object.keys(a).filter(k=>!['athletes','corrections'].includes(k)))assert.deepEqual(out[k],a[k]);
 for(const k of ['observations','references','calibration'])assert.deepEqual(out.athletes[k],a.athletes[k]);
 assert.equal(out.review_wizard.workflow.frames[0].people.find(p=>p.id==='T4').identity,'wf-near-22');
 assert.deepEqual(out.athletes.players.filter(p=>p.team==='near').map(p=>p.jersey),[68,17,8,2,15,24]);
 assert.deepEqual(out.athletes.players.filter(p=>p.team==='far').map(p=>p.jersey),[13,9,8,6,3,10]);
 const exported=exportTracking(out);assert.deepEqual(exportTracking(JSON.parse(JSON.stringify(exported))),exported);assert.ok(reviewReport(exported).conflicts.some(c=>c.kind==='historical_binding'&&c.status==='needs_review'));
 const changed=structuredClone(a);changed.video_size++;assert.throws(()=>previewLineup(changed,old),/altro video/);
});
test('preview, apply, export and local reopening retain recovery and #22',async()=>{
 const storage=new Map(),a=await current(),old=await reviewedCase();let ui=await workflowDOM(storage);
 try{
  let {$}=ui;$('wfImport').files=[{text:async()=>JSON.stringify(a)}];await $('wfImport').onchange();
  const before=structuredClone(ui.saved().analysis);$('wfLineupImport').files=[{name:'rallylab-detections-reviewed.json',text:async()=>JSON.stringify(old)}];await $('wfLineupImport').onchange();
  assert.deepEqual(ui.saved().analysis,before);assert.match($('wfLineupPreview').children.map(p=>p.textContent).join(' '),/vecchia maglia 24 \/ attuale 22/);
  $('wfLineupApply').click();const out=await ui.exported();assert.equal(out.athletes.players.find(p=>p.id==='near-6').jersey,24);assert.deepEqual(out.athletes.observations,a.athletes.observations);
  ui.close();ui=await workflowDOM(storage);$=ui.$;await $('wfRestore').click();const reopened=await ui.exported();assert.deepEqual(reopened,out);assert.ok(reopened.lineup_recoveries[0].conflicts.some(c=>c.old_jersey===24&&c.current_jersey===22&&c.status==='needs_review'));
  $('wfImport').files=[{text:async()=>JSON.stringify(out)}];await $('wfImport').onchange();assert.deepEqual(await ui.exported(),out);
 }finally{ui.close();}
});
