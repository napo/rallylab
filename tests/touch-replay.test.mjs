import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {canReplayTouch,touchReplayAt} from '../web/touch-replay.mjs';
import {contactsToDVW,retimeContact} from '../web/contact-proposals.mjs';
import {makeTimeReference} from '../web/time-reference.mjs';
import {parseDataVolleyFile} from '../web/vendor/openvolleyscout/parser.mjs';
import {workflowDOM} from './support/workflow-dom.mjs';

const part = JSON.parse(await readFile(new URL('../web/examples/part02-rally-3d-extension.json',import.meta.url)));
const attack = part.contacts.find(row=>canReplayTouch(row));

test('only a saved review of the fundamental and its evaluation unlocks 3D',()=>{
 assert.equal(canReplayTouch(attack),true);
 assert.equal(canReplayTouch({...attack,evaluation_status:'proposed'}),false);
 assert.equal(canReplayTouch({...attack,evaluation:''}),false);
 assert.equal(canReplayTouch({...attack,action_status:'uncertain'}),false);
 assert.equal(canReplayTouch({...attack,review_state:'proposed'}),false);
 assert.equal(canReplayTouch({...attack,contact_status:'not_touch'}),false);
});

test('part-02 replay and DVW agree with the file clock for the original and a cut',()=>{
 const meta={source:'part-02.mp4',sourceStart:0,sourceEnd:75,duration:300,hasAudio:false};
 const rally={start:60,end:75};
 for(const video of [{name:'part-02.mp4',offset:0,duration:300},{name:'part-02-72-75.mp4',offset:72,duration:3}]){
  const clock=makeTimeReference(video.offset);
  const selectedFileTime=clock.fileTime(attack.t);
  const scene=touchReplayAt(clock.projectTime(selectedFileTime),{row:attack});
  const {text,manifest}=contactsToDVW(part.contacts,meta,{homeHalf:'near',setNumber:1,rally,video});
  const parsed=parseDataVolleyFile(text);
  const row=manifest.rows.find(row=>row.evidence_id===attack.id);
  assert.equal(parsed.videoUrl,video.name);
  assert.equal(parsed.actions.find(action=>action.customCode===row.custom_code).videoTime,String(Number(selectedFileTime.toFixed(3))));
  assert.equal(scene.time,attack.t);
  assert.deepEqual(scene.marker,{position:attack.position,basis:'estimated_3d'});
  if(video.offset){
   assert.equal(manifest.excluded.length,2);
   assert(manifest.excluded.every(row=>row.reason==='outside_video'));
  }
 }
 assert.throws(()=>contactsToDVW(part.contacts,meta,{homeHalf:'near',setNumber:1,rally,video:{name:'one.mp4\n[3SCOUT]',offset:0,duration:300}}),/file video valido/);
});

test('the replay labels floor projections and does not fill unavailable positions',()=>{
 const calibration={matrix:[9,0,0,0,18,0,0,0,1]};
 const frame={t:attack.t,people:[{point:[.4,.6]},{point:[.5,.6],non_player:true}]};
 const row=retimeContact(attack,attack.t+.3,{start:60,end:75});
 assert.equal(row.position,undefined);
 assert.equal(row.direction_arrow,undefined);
 const input={row,calibration,reviewedFrames:[frame],ball:{points:[{t:frame.t,x:.5,y:.5,estimated:false}]}};
 const scene=touchReplayAt(frame.t,input);
 assert.equal(scene.people.length,1);
 assert.deepEqual(scene.marker,{position:[0,0,0],basis:'observed_projection'});
 assert.equal(touchReplayAt(frame.t+.5,input).marker,null);
 assert.deepEqual(touchReplayAt(frame.t+.5,input).people,[]);
});

test('review keeps the video wide until save; then the optional replay follows the same media clock',async()=>{
 const ui=await workflowDOM();
 try{
  const {$}=ui;
  await $('wfDemo').click();$('wfVideo').onloadedmetadata();$('wfVideo').onloadeddata();
  $('wfNext').click();await new Promise(r=>setTimeout(r,20));$('wfNext').click();
  const saved=await ui.exported();
  saved.review_wizard.workflow.phase='touches';
  const moment=132.8;
  const contact={...attack,t:moment,start:132.5,end:133.1,action:'spike',evaluation:'',evaluation_status:'unknown'};
  saved.rally_review={start:132,end:134,selected_contact_id:contact.id,contacts:[contact]};
  $('wfImport').files=[{text:async()=>JSON.stringify(saved)}];await $('wfImport').onchange();$('wfVideo').onseeked();
  assert.equal($('wfToggleTouchReplay').hidden,true);
  assert.equal($('wfTouchMedia').classList.contains('with-replay'),false);
  $('wfTouchEvaluation').value='!';$('wfTouchEvaluation').onchange();
  assert.equal($('wfTouchReplay').hidden,true);
  $('wfTouchSaveNext').click();assert.equal(ui.phase(),'summary');
  $('wfSummaryBackTouches').click();
  assert.equal($('wfToggleTouchReplay').hidden,false);
  assert.equal($('wfTouchReplay').hidden,true);
  $('wfToggleTouchReplay').click();
  assert.equal($('wfTouchReplay').hidden,false);
  assert.equal(Number($('wfTouchReplayTime').dataset.projectTime),moment);
  assert.equal(Number($('wfTouchReplayTime').dataset.fileTime),$('wfVideo').currentTime);
  $('wfVideo').currentTime=1.1;
  assert.equal(Number($('wfTouchReplayTime').dataset.projectTime),133.1);
  $('wfTouchReplaySeek').click();assert.equal(Number($('wfTouchReplayTime').dataset.projectTime),moment);
  $('wfTouchEvaluation').value='+';$('wfTouchEvaluation').onchange();
  assert.equal($('wfTouchReplay').hidden,true);
  await new Promise(r=>setTimeout(r,700));
 }finally{ui.close();}
});
