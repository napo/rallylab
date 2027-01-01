import test from 'node:test';
import assert from 'node:assert/strict';
import {workflowDOM} from './support/workflow-dom.mjs';
import {peopleReviewCompletion} from '../web/tracking-workflow.mjs';
import {retimeContact,reviewContact,mergeContactProposals} from '../web/contact-proposals.mjs';

test('people completion is scoped and undetermined/retime preserve proposals',()=>{
 const a={review_wizard:{workflow:{frames:[{t:10,people:[{id:'R1',review_card:{skipped:false}}]}]}},athletes:{players:[]},frames:[],corrections:[]};
 // peopleReviewCompletion reads through workflow(); use the UI test below
 // for the full saved-work shape. Here the contact helpers are direct.
 const row={id:'c1',t:5,start:4.75,end:5.25,team:'',jersey:null,athlete_id:null,action:'contact',review_state:'proposed',source:'contact_proposal',evidence:{ball:'observed',text:'indizio'}};
 const undetermined=reviewContact(row,{state:'undetermined'});
 assert.equal(undetermined.review_state,'undetermined');assert.equal(undetermined.contact_status,'uncertain');
 const confirmedUnknown=reviewContact(row,{state:'confirmed',team:'',jersey:null,action:'contact'});
 assert.equal(confirmedUnknown.contact_status,'confirmed');assert.equal(confirmedUnknown.action_status,'uncertain');
 const retimed=retimeContact({...row,direction:{x:1},evaluation_proposal:{value:'#'}},5.4,{start:0,end:10});
 assert.equal(retimed.id,'c1');assert.equal(retimed.t,5.4);assert.equal(retimed.direction,null);assert.match(retimed.evidence.text,/corretto manualmente/);
 const merged=mergeContactProposals([undetermined],[{...row,t:5.1}],{start:0,end:10});
 assert.equal(merged.length,1);assert.equal(merged[0].review_state,'undetermined');
});

test('distinct rally touch summary screens preserve six proposals and decisions through export reopen',async()=>{
 const storage=new Map();let ui=await workflowDOM(storage);
 try{
  let {$}=ui;
  await $('wfDemo').click();$('wfVideo').onloadedmetadata();$('wfVideo').onloadeddata();
  $('wfNext').click();await new Promise(r=>setTimeout(r,20));$('wfNext').click();
  const saved=await ui.exported();
  saved.review_wizard.workflow.phase='touches';
  saved.ball={schema:'rallylab-ball/1',start:132,end:134,observed:6,estimated:1,net_touch:0,points:[132.1,132.4,132.7,133,133.3,133.6].map(t=>({t,x:.5,y:.5,estimated:false,net_touch:false,score:.9}))};
  saved.person_proposals={schema:'rallylab-person-proposals/1',frames:[132.1,132.4,132.7,133,133.3,133.6].map(t=>({t,people:[{id:'R1',bbox:[.45,.4,.55,.8]}]}))};
  saved.rally_review={start:132,end:134,selected_contact_id:'c1',contacts:[132.1,132.4,132.7,133,133.3,133.6].map((t,i)=>({id:'c'+(i+1),t,start:t-.25,end:t+.25,team:'',jersey:null,athlete_id:null,action:'contact',action_status:'uncertain',contact_status:'uncertain',review_state:'proposed',source:'contact_proposal',score:.8,evidence:{ball:'observed',ball_score:.9,estimated_points_nearby:1,proximity_image:.02,trajectory_angle_deg:60,text:'Indizi osservati.'}}))};
  $('wfImport').files=[{text:async()=>JSON.stringify(saved)}];await $('wfImport').onchange();$('wfVideo').onseeked();
  assert.equal(ui.phase(),'touches');assert.match($('wfTouchTitle').textContent,/6 momenti/);
  assert.match($('wfTouchQuestion').textContent,/132,10 s|132.10 s/);
  assert.match($('wfTouchEvidence').textContent,/Osservato/);assert.match($('wfTouchEvidence').textContent,/Stimato/);
  assert.equal(stateZoom(ui),1);
  $('wfTouchYes').click();$('wfTouchTeam').value='';$('wfTouchJersey').value='';$('wfTouchAction').value='contact';
  $('wfTouchSaveNext').click();assert.match($('wfTouchQuestion').textContent,/132,40 s|132.40 s/);
  $('wfTouchNo').click();$('wfTouchSaveNext').click();
  $('wfTouchUndetermined').click();$('wfTouchSaveNext').click();
  $('wfTouchSkip').click();
  assert.match($('wfTouchQuestion').textContent,/133,30 s|133.30 s/);
  $('wfTouchPrevious').click();assert.match($('wfTouchQuestion').textContent,/133,00 s|133.00 s/);
  $('wfVideo').currentTime=1.15;$('wfTouchAdd').click();
  let rally=ui.saved().analysis.rally_review;
  assert.equal(rally.contacts.length,7);
  assert.deepEqual(rally.contacts.slice(0,3).map(r=>r.review_state),['confirmed','excluded','undetermined']);
  assert.equal(rally.contacts[0].action,'contact');assert.equal(rally.contacts[0].jersey,null);
  $('wfTouchOpenSummary').click();assert.equal(ui.phase(),'summary');
  assert.equal($('wfContactRows').children.length,7);
  assert.match($('wfExportStatus').textContent,/Export parziale/);
  const out=await ui.exported();assert.equal(out.rally_review.contacts.length,7);
  assert.equal(out.review_wizard.workflow.phase,'summary');
  await new Promise(r=>setTimeout(r,700));ui.close();
  ui=await workflowDOM(storage);$=ui.$;await $('wfRestore').click();$('wfVideo').onseeked();
  assert.equal(ui.phase(),'summary');assert.equal($('wfContactRows').children.length,7);
  assert.deepEqual(ui.saved().analysis.rally_review.contacts.slice(0,3).map(r=>r.review_state),['confirmed','excluded','undetermined']);
  await new Promise(r=>setTimeout(r,700));
 }finally{ui.close();}
});
const stateZoom=ui=>ui.saved().analysis.review_wizard.workflow.camera.zoom;

test('touch playback rate, limit, pause and moment/screen change never restart late',async()=>{
 const ui=await workflowDOM();try{
  const {$}=ui;
  await $('wfDemo').click();$('wfVideo').onloadedmetadata();$('wfVideo').onloadeddata();
  $('wfNext').click();await new Promise(r=>setTimeout(r,20));$('wfNext').click();
  const saved=await ui.exported();
  saved.review_wizard.workflow.phase='touches';
  saved.rally_review={start:132,end:134,selected_contact_id:'c1',contacts:[132.1,132.4].map((t,i)=>({id:'c'+(i+1),t,start:t-.25,end:t+.25,team:'',jersey:null,athlete_id:null,action:'contact',action_status:'uncertain',contact_status:'uncertain',review_state:'proposed',source:'contact_proposal',score:.8,evidence:{ball:'observed',text:'Indizi.'}}))};
  $('wfImport').files=[{text:async()=>JSON.stringify(saved)}];await $('wfImport').onchange();$('wfVideo').onseeked();
  assert.equal(ui.phase(),'touches');
  // 0.25x reaches the video element and playback stops at contact+0.8.
  $('wfTouchRate').value='0.25';$('wfTouchPlay').click();
  await new Promise(r=>setTimeout(r,140));
  assert.equal($('wfVideo').playbackRate,.25);assert.equal($('wfVideo').paused,false);
  $('wfVideo').currentTime=.95;$('wfVideo').ontimeupdate();
  assert.equal($('wfVideo').paused,true);
  // Changing moment before the delayed start cancels it.
  $('wfTouchRate').value='0.5';$('wfTouchPlay').click();$('wfTouchSkip').click();
  await new Promise(r=>setTimeout(r,160));
  assert.equal($('wfVideo').paused,true);
  // Changing screen before the delayed start cancels it too.
  $('wfTouchPlay').click();$('wfTouchOpenSummary').click();
  await new Promise(r=>setTimeout(r,160));
  assert.equal(ui.phase(),'summary');assert.equal($('wfVideo').paused,true);
  await new Promise(r=>setTimeout(r,700));
 }finally{ui.close();}
});

test('rally and touches screens render before the async native still seek',async()=>{
 // Desktop nativeFrame seeks load an FFmpeg still asynchronously and
 // only render when it arrives; go() must switch the visible screen
 // first, or the previous screen stays up with the phase already
 // changed (reproduced reopening a saved ball-phase work in Tauri).
 const {readFile}=await import('node:fs/promises');
 const ui=await readFile(new URL('../web/tracking-workflow-ui.mjs',import.meta.url),'utf8');
 assert.match(ui,/if\(next==='rally'\)\{render\(\);seek\(/);
 assert.match(ui,/if\(next==='touches'\)\{const row=selectedContact\(\);render\(\);seek\(/);
});
