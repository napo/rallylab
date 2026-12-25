import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {reviewedCase} from './support/reviewed-case.mjs';
import {reviewDOM,buttons,text} from './support/review-dom.mjs';
const pick=(el,id)=>buttons(el).find(b=>b.dataset.athleteId===id);
const digest=b=>createHash('sha256').update(b).digest('hex');

test('reviewed JSON: import, explicit libero, resume T6, undo and export preserve saved human work',async()=>{
 const casePath=process.env.RALLYLAB_REVIEW_CASE,bytes=casePath?await readFile(casePath):null,original=bytes?JSON.parse(bytes):await reviewedCase(),storage=new Map();let ui=await reviewDOM(storage);
 function preserves(a){
  for(const key of Object.keys(original).filter(k=>!['review_wizard','corrections'].includes(k)))assert.deepEqual(a[key],original[key],key+' changed');
  assert.deepEqual(a.corrections.slice(0,original.corrections.length),original.corrections);
  for(const key of ['decisions','appearance','unlocated'])assert.deepEqual(a.review_wizard[key],original.review_wizard[key]);
 }
 try{
  let {$}=ui;$('import').files=[{text:async()=>JSON.stringify(original)}];await $('import').onchange();assert.equal($('video').src,'examples/clip-132-134.mp4');assert.equal($('video').currentTime,0);
  assert.equal(ui.saved().view.mode,'libero');assert.match($('liberoQuestion').textContent,/Squadra vicina/);assert.equal(ui.saved().view.returnAfterLibero.track,6);
  assert.equal(ui.saved().analysis.athletes.players.filter(p=>p.is_libero).length,0);preserves(ui.saved().analysis);
  const initialExport=await ui.exported();preserves(initialExport);assert.equal(initialExport.review_wizard.reference_reviews.length,3);
  assert.ok(initialExport.review_wizard.reference_reviews.every(c=>c.excluded_from_ground_truth&&c.status==='needs_reference_review'));
  const validBefore=structuredClone(ui.saved().analysis);$('import').files=[{text:async()=>JSON.stringify({schema:'unsupported'})}];await $('import').onchange();assert.deepEqual(ui.saved().analysis,validBefore);
  const lineup=structuredClone(original.athletes.players);pick($('liberoChoices'),'near-1').click();assert.equal(ui.saved().analysis.athletes.players.find(p=>p.id==='near-1').is_libero,true);
  $('wizardUndo').click();assert.deepEqual(ui.saved().analysis.athletes.players,lineup);assert.equal(ui.saved().view.liberoTeam,'near');
  $('liberoUnknown').click();$('liberoUnknown').click();assert.equal(ui.saved().view.mode,'person');assert.equal(ui.saved().view.track,6);
  assert.ok(pick($('recognitionChoices'),'near-6').textContent.includes('#24'));assert.ok(pick($('recognitionChoices'),'near-6').className.includes('observed'));
  assert.equal(pick($('recognitionChoices'),'near-6').disabled,true);pick($('recognitionChoices'),'near-6').click();preserves(ui.saved().analysis);
  const before=structuredClone(ui.saved().analysis);pick($('recognitionChoices'),'near-3').click();assert.equal(ui.saved().view.track,7);assert.ok(pick($('recognitionChoices'),'near-3').className.includes('just-assigned'));
  $('wizardUndo').click();assert.equal(ui.saved().view.track,6);assert.deepEqual(ui.saved().analysis.athletes,before.athletes);preserves(ui.saved().analysis);
  const out=await ui.exported();preserves(out);assert.equal(out.review_wizard.cursor.track,6);
  $('import').files=[{text:async()=>JSON.stringify(out)}];await $('import').onchange();assert.equal(ui.saved().view.track,6);assert.equal(ui.saved().view.mode,'person');preserves(ui.saved().analysis);
  ui.close();ui=await reviewDOM(storage);$=ui.$;$('restoreWork').click();$('video').onloadedmetadata();$('video').onseeked();assert.equal(ui.saved().view.track,6);preserves(ui.saved().analysis);
  $('wizardStep3').click();assert.match($('referenceConflictDescription').textContent,/#24.*near-6/);assert.match($('referenceConflictDescription').textContent,/non è ground truth/);
  $('keepHumanChoice').click();assert.equal(ui.saved().analysis.athletes.references[0].complete,false);preserves(ui.saved().analysis);
  $('wizardStep4').click();$('nextReviewFrame').click();assert.equal(ui.saved().view.mode,'issues');assert.equal($('wizardPanel1').hidden,true);assert.equal($('frameDoneTask').hidden,false);assert.match($('frameDoneDescription').textContent,/restano proposte/);
  assert.equal(ui.saved().analysis.athletes.observations.filter(o=>o.source==='human').length,3);$('reviewProposals').click();assert.match($('personProposal').textContent,/non confermata/);
  if(casePath){assert.equal(digest(await readFile(casePath)),digest(bytes));const root=await mkdtemp(path.join(tmpdir(),'rallylab-reviewed-checked-'));
   await writeFile(path.join(root,'rallylab-detections-reviewed-conflicts.json'),JSON.stringify(initialExport,null,2)+'\n');
   await writeFile(path.join(root,'checks.json'),JSON.stringify({input:casePath,input_sha256:digest(bytes),original_unchanged:true,resume_track:6,human_bindings_preserved:3,draft_conflicts:3,libero_automatically_assigned:false,import_undo_export_restore:true,ui_verification:'DOM handlers and canvas calls; real browser unavailable'},null,2)+'\n');
   console.log('REAL_REVIEW_ARTIFACTS='+root);
  }
 }finally{ui.close();}
});
