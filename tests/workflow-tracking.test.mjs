import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {proposeWorkflowTracking,trackingQueue,confirmTrackingPerson,rejectTrackingPerson,markTrackingMissing} from '../web/workflow-tracking.mjs';
import {workflow,chooseFrame,confirmCalibration,selectPerson,identify,exportTracking} from '../web/tracking-workflow.mjs';
import {initializeReview} from '../web/tracking.mjs';
import {compactLabels} from '../web/compact-labels.mjs';
import {workflowDOM} from './support/workflow-dom.mjs';
const saved=async()=>JSON.parse(await readFile(new URL('./fixtures/formazioni-recuperate.json',import.meta.url)));
const person=(a,i)=>workflow(a).frames.find(f=>f.source_frame===i).people.find(p=>p.track===4);
function synthetic(){
 const box=[.1,.1,.2,.4],a=initializeReview({schema:'rallylab-detections/1',video_name:'synthetic',video_size:1,start:0,end:2,fps:3,frames:[0,1/3,2/3,1].map(t=>({t,detections:[{track_id:4,class_id:0,bbox:[...box]}]}))});
 chooseFrame(a,0);workflow(a).fieldDraft={time:0,points:[[0,1],[1,1],[1,0],[0,0]]};confirmCalibration(a);selectPerson(a,[.15,.2]);identify(a,'near',22);return a;
}
test('included clip: five proposals use existing detections, keep #22 and all original work without filling twelve positions',async()=>{
 const a=await saved(),original=structuredClone(a);proposeWorkflowTracking(a);
 assert.equal(workflow(a).frames.length,6);assert.deepEqual(a.frames,original.frames);assert.deepEqual(a.raw_frames,original.raw_frames);assert.deepEqual(a.athletes,original.athletes);assert.deepEqual(workflow(a).frames[0],workflow(original).frames[0]);
 for(let i=1;i<6;i++){
  const p=person(a,i);assert.equal(p.identity,'wf-near-22');assert.equal(p.identity_source,'proposal');assert.equal(p.placement,undefined);
  const f=workflow(a).frames.find(f=>f.source_frame===i);assert.equal(f.calibration,undefined);assert.equal(f.people.length,a.frames[i].detections.filter(d=>d.class_id===0).length);
 }
 assert.equal(trackingQueue(a)[0].kind,'conflict');assert.equal(workflow(a).frames.some(f=>f.t===132.2),false);
 const once=JSON.stringify(workflow(a));proposeWorkflowTracking(a);assert.equal(JSON.stringify(workflow(a)),once);
 const out=exportTracking(a);assert.deepEqual(exportTracking(JSON.parse(JSON.stringify(out))),out);
});
test('ambiguous and lost continuations get priority without manufacturing a detection or confirming a proposal',()=>{
 const a=synthetic();a.frames[1].detections.push({...structuredClone(a.frames[1].detections[0]),track_id:5});a.frames[2].detections=[];
 proposeWorkflowTracking(a);const q=trackingQueue(a);assert.ok(q.some(i=>i.kind==='ambiguous'&&i.t===1/3));assert.ok(q.some(i=>i.kind==='lost'&&i.t===2/3));
 assert.ok(q.findIndex(i=>i.kind==='lost')<q.findIndex(i=>i.kind==='unknown'));assert.equal(workflow(a).frames.find(f=>f.source_frame===2).people.length,0);
 assert.equal(person(a,1).identity,null);
});
test('explicit confirmation, refusal and non-location survive regeneration and stop rejected propagation',()=>{
 const a=synthetic();proposeWorkflowTracking(a);workflow(a).phase='review';workflow(a).time=1/3;
 confirmTrackingPerson(a,'T4','wf-near-22');assert.equal(person(a,1).identity_source,'human');assert.equal(person(a,1).placement,undefined);
 workflow(a).time=2/3;rejectTrackingPerson(a,'T4');proposeWorkflowTracking(a);assert.equal(person(a,2).identity,null);assert.equal(person(a,3).identity,null);assert.equal(person(a,1).identity_source,'human');
 markTrackingMissing(a,'wf-near-22',1);proposeWorkflowTracking(a);assert.equal(trackingQueue(a).some(i=>i.t===1&&i.identity==='wf-near-22'&&i.kind==='lost'),false);
 const before=structuredClone(a);assert.throws(()=>confirmTrackingPerson(a,'T4','bad'));assert.deepEqual(a,before);
});
test('human identities and exclusions cannot be overwritten by a tracking pass or implicit reassignment',async()=>{
 const a=await saved();proposeWorkflowTracking(a);const f=workflow(a).frames.find(f=>f.source_frame===1);f.people.find(p=>p.track===4).non_player=true;f.people.find(p=>p.track===4).identity=null;f.people.find(p=>p.track===4).identity_source='unknown';
 proposeWorkflowTracking(a);assert.equal(person(a,1).non_player,true);assert.equal(person(a,1).identity,null);
 workflow(a).time=132;workflow(a).selected='T4';workflow(a).phase='identity';assert.throws(()=>identify(a,'near',24),/conferma umana/);assert.throws(()=>confirmTrackingPerson(a,'T4','near-6'),/esplicitamente/);assert.equal(person(a,0).identity,'wf-near-22');
});
test('compact labels never overlap, favor selection, and drop labels that cannot fit',()=>{
 const labels=compactLabels(Array.from({length:30},(_,i)=>({x:20,y:20,width:50,height:20,text:String(i),selected:i===29})),120,100);
 assert.equal(labels[0].text,'29');assert.ok(labels.length<30);
 for(let i=0;i<labels.length;i++)for(let j=i+1;j<labels.length;j++){const a=labels[i],b=labels[j];assert.ok(a.x+a.width<=b.x||b.x+b.width<=a.x||a.y+a.height<=b.y||b.y+b.height<=a.y);}
});
test('clip UI: generate, prioritize conflict, confirm on next sampled frame, reject, hide labels, restore and re-export',async()=>{
 const a=await saved(),storage=new Map();let ui=await workflowDOM(storage);
 try{
  let {$}=ui;$('wfImport').files=[{text:async()=>JSON.stringify(a)}];await $('wfImport').onchange();$('wfVideo').onseeked();$('wfTrack').click();$('wfVideo').onseeked();
  assert.match($('wfTrackingQueue').children[0].textContent,/Conflitto/);assert.match($('wfCoverage').textContent,/6 fotogrammi realmente analizzati/);
  const proposal=$('wfTrackingQueue').children.find(b=>/^Proposta.*0.333/.test(b.textContent));assert.ok(proposal);proposal.click();$('wfVideo').onseeked();
  assert.equal(ui.phase(),'review');assert.equal($('wfIdentityTask').hidden,false,'Controlla tutto usa la stessa scheda persona');assert.equal(Number($('wfJersey').value),22);$('wfSaveNextPerson').click();
  assert.equal(person(ui.saved().analysis,1).identity_source,'human');assert.equal(person(ui.saved().analysis,1).placement,undefined,'senza campo confermato la posizione resta non confermata');assert.equal(person(ui.saved().analysis,0).identity,'wf-near-22');
  const next=$('wfTrackingQueue').children.find(b=>/^Proposta.*0.667/.test(b.textContent));assert.ok(next);next.click();$('wfVideo').onseeked();assert.ok($('wfPersonCrops').children.length,'ritagli possibile stessa atleta');$('wfPersonCrops').children[0].click();$('wfLinkDifferent').click();assert.equal(person(ui.saved().analysis,2).identity,null);
  assert.equal($('wfToggleLabels').textContent,'Mostra tutte le etichette','labels hidden by default');
  const drawnLabels=()=>[...$('wfPhoto').paintCalls,...$('wfMap').paintCalls].filter(c=>c.method==='fillText').map(c=>String(c.args[0])).filter(t=>/^T\d/.test(t));
  $('wfPhoto').paintCalls.length=0;$('wfMap').paintCalls.length=0;$('wfToggleLabels').click();assert.equal(workflow(ui.saved().analysis).show_labels,true);assert.equal($('wfToggleLabels').textContent,'Nascondi tutte le etichette');assert.ok(new Set(drawnLabels()).size>1,'all labels drawn when toggle is on');
  $('wfPhoto').paintCalls.length=0;$('wfMap').paintCalls.length=0;$('wfToggleLabels').click();assert.equal(workflow(ui.saved().analysis).show_labels,false);assert.equal($('wfToggleLabels').textContent,'Mostra tutte le etichette');
  const selectedLabels=drawnLabels();assert.ok(selectedLabels.length>=1);assert.equal(new Set(selectedLabels).size,1,'only selected complete label in photo and map when toggle is off');
  assert.ok([...$('wfPhoto').paintCalls,...$('wfMap').paintCalls].some(c=>c.method==='strokeRect'||c.method==='arc'),'other boxes/points remain drawn and selectable');
  const out=await ui.exported();ui.close();ui=await workflowDOM(storage);$=ui.$;await $('wfRestore').click();$('wfVideo').onseeked();assert.deepEqual(await ui.exported(),out);
  $('wfImport').files=[{text:async()=>JSON.stringify(out)}];await $('wfImport').onchange();$('wfVideo').onseeked();assert.deepEqual(await ui.exported(),out);
  $('wfPlayVideo').click();$('wfSeekTime').value='.2';$('wfSeek').click();$('wfVideo').onseeked();assert.match($('wfCoverage').textContent,/questo istante non è elaborato/);
 }finally{ui.close();}
});

test('manual annotations at an analyzed timestamp retain their source and calibration',()=>{
 const a=synthetic(),f=workflow(a).frames[0];f.source_frame=null;const before=structuredClone(f);proposeWorkflowTracking(a);assert.deepEqual(workflow(a).frames[0],before);assert.equal(workflow(a).frames.length,a.frames.length);assert.equal(person(a,1).identity_source,'proposal');
});
