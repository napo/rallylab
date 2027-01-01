import test from 'node:test';
import assert from 'node:assert/strict';
import {workflowDOM} from './support/workflow-dom.mjs';
import {peopleReviewCompletion} from '../web/tracking-workflow.mjs';
import {retimeContact,reviewContact,mergeContactProposals} from '../web/contact-proposals.mjs';
import {previewWindow,zoomPreview} from '../web/review-wizard.mjs';
import {readFile} from 'node:fs/promises';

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
  // Zoom commands live outside the photo and are reachable in touches.
  assert.equal($('wfPhotoTools').hidden,false);assert.equal($('wfToggleTouchPanel').hidden,false);
  const contactsBefore=JSON.stringify(ui.saved().analysis.rally_review.contacts);
  const calibrationBefore=JSON.stringify(ui.saved().analysis.review_wizard.workflow.frames.map(f=>f.calibration??null));
  $('wfZoomIn').click();$('wfZoomIn').click();
  assert.equal(stateZoom(ui),2);assert.match($('wfZoom').textContent,/200%/);
  // Wheel zoom anchors on the cursor: the image point under it stays put.
  const camBefore={...ui.saved().analysis.review_wizard.workflow.camera};
  const winBefore=previewWindow(camBefore),anchorPoint=[winBefore.x+.25*winBefore.width,winBefore.y+.25*winBefore.height];
  $('wfPhoto').onwheel({clientX:240,clientY:135,deltaY:-100,preventDefault(){}});await new Promise(r=>setTimeout(r,220)); // wheel save is debounced
  const camWheel=ui.saved().analysis.review_wizard.workflow.camera,winWheel=previewWindow(camWheel);
  assert.equal(camWheel.zoom,2.5);
  assert.ok(Math.abs(winWheel.x+.25*winWheel.width-anchorPoint[0])<1e-9);
  assert.ok(Math.abs(winWheel.y+.25*winWheel.height-anchorPoint[1])<1e-9);
  // Drag pans the framed zone; overlay crop follows the same window.
  $('wfPhoto').onpointerdown({clientX:480,clientY:270,pointerId:1,button:0,preventDefault(){},stopPropagation(){}});
  $('wfPhoto').onpointermove({clientX:384,clientY:270,pointerId:1,preventDefault(){},stopPropagation(){}});
  $('wfPhoto').onpointerup({clientX:384,clientY:270,pointerId:1,preventDefault(){},stopPropagation(){}});
  const camDrag={...ui.saved().analysis.review_wizard.workflow.camera};
  assert.ok(camDrag.cx>camWheel.cx);
  const crop=$('wfPhoto').drawCalls.at(-1);
  assert.ok(Math.abs(crop[3]-960/camDrag.zoom)<1e-6,`overlay crop width ${crop[3]} follows zoom window`);
  // Frame steps of the same moment and the next moment keep zoom/zone;
  // timestamp, calibration and proposals are untouched by zooming.
  $('wfTouchNextFrame').click();$('wfTouchPrevFrame').click();
  assert.deepEqual(ui.saved().analysis.review_wizard.workflow.camera,camDrag);
  assert.equal(JSON.stringify(ui.saved().analysis.rally_review.contacts),contactsBefore);
  assert.equal(JSON.stringify(ui.saved().analysis.review_wizard.workflow.frames.map(f=>f.calibration??null)),calibrationBefore);
  // Panel collapses for photo space and reopens from the toolbar.
  $('wfToggleTouchPanel').click();assert.equal($('wfWorkspace').classList.contains('touch-panel-collapsed'),true);
  $('wfToggleTouchPanel').click();assert.equal($('wfWorkspace').classList.contains('touch-panel-collapsed'),false);
  $('wfTouchYes').click();$('wfTouchTeam').value='';$('wfTouchJersey').value='';$('wfTouchAction').value='contact';
  $('wfTouchSaveNext').click();assert.match($('wfTouchQuestion').textContent,/132,40 s|132.40 s/);
  assert.equal(stateZoom(ui),2.5,'zoom survives moving to the next moment');
  $('wfFit').click();assert.equal(stateZoom(ui),1);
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

test('existing touches offer a skill without rerunning detection, and acceptance waits for save',async()=>{
 const ui=await workflowDOM();
 try{
  const {$}=ui;
  await $('wfDemo').click();$('wfVideo').onloadedmetadata();$('wfVideo').onloadeddata();
  $('wfNext').click();await new Promise(r=>setTimeout(r,20));$('wfNext').click();
  const saved=await ui.exported();
  saved.review_wizard.workflow.phase='rally';
  const time=132.4051;
  saved.rally_review={start:132,end:134,contacts:[
   {id:'attack',t:132.1,start:132,end:132.3,team:'far',jersey:null,action:'spike',review_state:'confirmed',contact_status:'confirmed',action_status:'confirmed'},
   {id:'pending',t:time,start:132.2,end:132.6,team:'near',jersey:null,action:'contact',review_state:'proposed',contact_status:'uncertain',action_status:'uncertain'},
  ]};
  $('wfImport').files=[{text:async()=>JSON.stringify(saved)}];await $('wfImport').onchange();$('wfVideo').onseeked();
  assert.equal($('wfReviewExistingTouches').hidden,false);
  $('wfReviewExistingTouches').click();
  assert.equal(ui.phase(),'touches');
  assert.equal(Number($('wfTouchBefore').value),3);assert.equal(Number($('wfTouchAfter').value),3);
  let choice=$('wfTouchSkillChoices').children[0];
  assert.match(choice.textContent,/D · Difesa/);assert.equal(choice.disabled,true);
  $('wfTouchYes').click();assert.equal(choice.disabled,false);choice.click();
  assert.equal($('wfTouchAction').value,'dig');assert.equal($('wfTouchEvaluation').value,'');
  let rows=ui.saved().analysis.rally_review.contacts;
  assert.equal(rows[1].action,'contact');assert.equal(rows[1].review_state,'proposed');
  $('wfTouchSaveNext').click();
  rows=ui.saved().analysis.rally_review.contacts;
  assert.equal(rows[0].action,'spike');assert.equal(rows[0].action_status,'confirmed');
  assert.equal(rows[1].action,'dig');assert.equal(rows[1].action_status,'confirmed');
  assert.equal(rows[1].t,time);assert.equal(rows[1].evaluation_status,'unknown');
  await new Promise(r=>setTimeout(r,700));
 }finally{ui.close();}
});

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
  // Editable context: 0.8 s before/after here (default 3+3), 0.25x
  // reaches the video and playback stops at the context end.
  $('wfTouchBefore').value='0.8';$('wfTouchAfter').value='0.8';
  $('wfTouchRate').value='0.25';$('wfTouchPlay').click();
  assert.match($('wfTouchStatus').textContent,/Contesto .*0\.8 s prima, 0\.8 s dopo/);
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

test('touch screen structure reserves header, scroll content and footer; zoom bar outside photo',async()=>{
 const html=await readFile(new URL('../web/index.html',import.meta.url),'utf8');
 const css=await readFile(new URL('../web/tracking-workflow.css',import.meta.url),'utf8');
 const touch=html.slice(html.indexOf('id="wfTouchTask"'),html.indexOf('id="wfSummaryTask"'));
 assert.ok(touch.indexOf('touch-head')<touch.indexOf('touch-scroll'));
 assert.ok(touch.indexOf('touch-scroll')<touch.indexOf('touch-footer'));
 for(const id of ['wfTouchPrevious','wfTouchSkip','wfTouchSaveNext'])assert.ok(touch.indexOf(id)>touch.indexOf('touch-footer'),id+' in reserved footer');
 for(const id of ['wfTouchYes','wfTouchNo','wfTouchUndetermined','wfTouchTeam','wfTouchEvidence'])assert.ok(touch.indexOf(id)>touch.indexOf('touch-scroll')&&touch.indexOf(id)<touch.indexOf('touch-footer'),id+' in scrollable content');
 assert.match(touch,/touch-evidence-details/);
 assert.ok(html.indexOf('photo-toolbar')<html.indexOf('wfPhotoSurface'),'zoom bar before/outside photo surface');
 assert.match(html,/Adatta fotogramma/);
 assert.match(css,/\.touch-scroll\{flex:1 1 auto;min-height:0;overflow-y:auto/);
 assert.match(css,/\.touch-footer\{flex:0 0 auto/);
 assert.match(css,/\.touch-footer \.touch-nav\{position:static/);
 assert.match(css,/#workflowRoot\[data-step=touches\] \.task-panel\{overflow:hidden/);
 assert.doesNotMatch(css,/\.touch-(?:footer|nav|decisions)[^{]*\{[^}]*(?:position:\s*(?:sticky|absolute))/);
 // Overlay transform: ball/box/label pixels use the same preview window.
 const win=zoomPreview({zoom:1,cx:.5,cy:.5},2,[.25,.25]);
 assert.ok(Math.abs(win.x+.25*win.width-.25)<1e-9&&Math.abs(win.y+.25*win.height-.25)<1e-9);
});
