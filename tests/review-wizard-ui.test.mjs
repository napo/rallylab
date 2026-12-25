import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewDOM,buttons} from './support/review-dom.mjs';
const pick=(el,id)=>buttons(el).find(b=>b.dataset.athleteId===id);
function core(a){const c=structuredClone(a);delete c.review_wizard.cursor;delete c.review_wizard.media;return c;}

test('one question: direct team/jersey choices, automatic advance, formation highlight, back and undo',async()=>{
 const ui=await reviewDOM();try{const {$}=ui;await $('openSample').click();assert.match($('wizardTitle').textContent,/maglie sul campo/);
  $('wizardNext').click();assert.equal(ui.saved().view.mode,'person');assert.equal(buttons($('recognitionChoices')).length,12);assert.deepEqual(buttons($('recognitionChoices')).slice(0,6).map(b=>b.dataset.athleteId),['near-1','near-6','near-5','near-4','near-3','near-2']);assert.match($('wizardTitle').textContent,/Chi è/);
  const raw=structuredClone(ui.saved().analysis.raw_frames),before=core(ui.saved().analysis);$('video').onseeked();
  assert.equal($('personCrop').drawCalls.at(-1)[0],$('video'));assert.equal($('framePreview').drawCalls.at(-1)[0],$('video'));assert.match($('cropStatus').textContent,/0.000 s nella clip/);
  const count=$('personCrop').drawCalls.length;$('video').seeking=true;$('video').onseeked();assert.equal($('personCrop').drawCalls.length,count);$('video').seeking=false;
  const first=ui.saved().view.track;pick($('recognitionChoices'),'near-1').click();assert.notEqual(ui.saved().view.track,first);assert.ok(pick($('recognitionChoices'),'near-1').className.includes('just-assigned'));assert.match($('assignmentFeedback').textContent,/Ultima scelta salvata/);
  const confirmed=core(ui.saved().analysis);$('wizardBack').click();assert.equal(ui.saved().view.track,first);assert.deepEqual(core(ui.saved().analysis),confirmed);
  $('wizardUndo').click();assert.deepEqual(core(ui.saved().analysis),before);assert.equal(ui.saved().view.track,first);
  pick($('recognitionChoices'),'near-1').click();$('wizardBack').click();const beforeConflict=core(ui.saved().analysis);pick($('recognitionChoices'),'near-2').click();assert.match($('wizardMessage').textContent,/già associata/);assert.deepEqual(core(ui.saved().analysis),beforeConflict);
  $('expandFrame').click();assert.equal($('expandFrame')['aria-expanded'],'true');assert.deepEqual((await ui.exported()).raw_frames,raw);
 }finally{ui.close();}
});

test('exceptions select an existing detection before manual fallback; hidden identities get no invented box',async()=>{
 const ui=await reviewDOM();try{const {$}=ui;await $('openSample').click();$('wizardNext').click();const fixture=ui.saved().analysis,raw=structuredClone(fixture.raw_frames),refs=structuredClone(fixture.athletes.references);
  $('wizardStep3').click();buttons($('missingIdentities'))[0].click();$('findPerson').click();
  const d=fixture.frames[0].detections[2],point={clientX:(d.bbox[0]+d.bbox[2])*480,clientY:(d.bbox[1]+d.bbox[3])*270,pointerId:1};$('overlay').onpointerdown(point);$('overlay').onpointerup(point);
  assert.equal(ui.saved().view.track,d.track_id);assert.equal(ui.saved().analysis.frames[0].detections.length,fixture.frames[0].detections.length);
  $('wizardStep3').click();buttons($('missingIdentities'))[0].click();$('findPerson').click();$('overlay').onpointerdown({clientX:0,clientY:0,pointerId:1});$('overlay').onpointerup({clientX:0,clientY:0});assert.match($('wizardMessage').textContent,/non segmenta/);
  $('manualFallback').click();$('overlay').onpointerdown({clientX:200,clientY:100,pointerId:1});$('overlay').onpointerup({clientX:250,clientY:250});assert.equal(ui.saved().analysis.frames[0].detections.length,fixture.frames[0].detections.length+1);
  $('wizardStep3').click();buttons($('missingIdentities'))[0].click();const count=ui.saved().analysis.frames[0].detections.length;$('hiddenPerson').click();assert.equal(ui.saved().analysis.frames[0].detections.length,count);
  const out=await ui.exported();assert.deepEqual(out.raw_frames,raw);assert.deepEqual(out.athletes.references,refs);
 }finally{ui.close();}
});

test('later images start with losses/conflicts; skip is navigation, never a confirmation',async()=>{
 const ui=await reviewDOM();try{const {$}=ui;await $('openSample').click();$('wizardNext').click();const before=ui.saved().analysis.corrections.length;$('wizardSkip').click();assert.equal(ui.saved().analysis.corrections.length,before);
  $('classOutside').click();$('classUnclear').click();const a=ui.saved().analysis;assert.ok(a.review_wizard.decisions.some(d=>d.kind==='outside'));assert.ok(a.review_wizard.decisions.some(d=>d.kind==='unclear'));assert.equal(a.athletes.observations.length,0);
  $('wizardStep4').click();$('nextReviewFrame').click();assert.equal(ui.saved().view.mode,'issues');assert.equal($('wizardPanel1').hidden,true);assert.ok(Math.abs($('video').currentTime-1/3)<1e-10);
  $('reviewAllPeople').click();$('video').onseeked();assert.match($('cropStatus').textContent,/0.333 s nella clip/);
 }finally{ui.close();}
});

test('cursor survives local reopening and JSON reimport; original data and custom provenance survive export',async()=>{
 const storage=new Map();let ui=await reviewDOM(storage);try{let {$}=ui;await $('openSample').click();$('wizardNext').click();$('wizardSkip').click();const track=ui.saved().view.track;let out=await ui.exported();out.provenance={custom:'must survive'};
  $('import').files=[{text:async()=>JSON.stringify(out)}];await $('import').onchange();assert.equal(ui.saved().view.track,track);assert.deepEqual((await ui.exported()).provenance,out.provenance);
  const original=core(ui.saved().analysis);ui.close();ui=await reviewDOM(storage);$=ui.$;$('restoreWork').click();$('video').onloadedmetadata();$('video').onseeked();assert.equal(ui.saved().view.track,track);assert.deepEqual(core(ui.saved().analysis),original);
 }finally{ui.close();}
});

test('local storage failure is visible and a mismatched video cannot supply crops',async()=>{
 const ui=await reviewDOM({get:()=>null,set:()=>{throw Error('quota exceeded');}});try{const {$}=ui;await $('openSample').click();assert.match($('autosaveStatus').textContent,/non riuscito/);$('wizardNext').click();const count=$('personCrop').drawCalls.length;
  const create=URL.createObjectURL;URL.createObjectURL=()=> 'blob:test-local';try{$('videoFile').files=[{name:'another.mp4',size:123}];$('videoFile').onchange();}finally{URL.createObjectURL=create;}
  $('video').onseeked();assert.equal($('personCrop').drawCalls.length,count);assert.match($('cropStatus').textContent,/video corrispondente/);
 }finally{ui.close();}
});

test('personal video requires reselecting the original file after restore and retains zero offset',async()=>{
 const storage=new Map();let ui=await reviewDOM(storage);const create=URL.createObjectURL;URL.createObjectURL=()=> 'blob:test-local';try{let {$}=ui;await $('openSample').click();const a=ui.saved().analysis,file={name:a.video_name,size:a.video_size};$('videoFile').files=[file];$('videoFile').onchange();$('video').onloadedmetadata();$('wizardNext').click();$('video').onseeked();assert.equal($('video').currentTime,132);assert.equal(ui.saved().media.offset,0);const saved=core(ui.saved().analysis);
  ui.close();ui=await reviewDOM(storage);$=ui.$;$('restoreWork').click();assert.match($('status').textContent,/Seleziona di nuovo/);assert.equal($('personCrop').drawCalls.length,0);$('videoFile').files=[file];$('videoFile').onchange();$('video').onloadedmetadata();$('video').onseeked();assert.equal($('video').currentTime,132);assert.deepEqual(core(ui.saved().analysis),saved);
 }finally{URL.createObjectURL=create;ui.close();}
});

test('import keeps a recoverable previous work copy; failed backup does not overwrite that saved work',async()=>{
 const storage=new Map();let ui=await reviewDOM(storage);const key='rallylab-athlete-review-v1';
 try{
  let {$}=ui;await $('openSample').click();$('wizardNext').click();pick($('recognitionChoices'),'near-1').click();const old=core(ui.saved().analysis),changed=await ui.exported();changed.provenance={imported:'second work'};
  $('import').files=[{text:async()=>JSON.stringify(changed)}];await $('import').onchange();assert.equal(ui.saved().analysis.provenance.imported,'second work');assert.ok(storage.get(key+'.previous'));
  $('restorePreviousWork').click();assert.deepEqual(core(ui.saved().analysis),old);assert.equal(JSON.parse(storage.get(key+'.previous')).analysis.provenance.imported,'second work');
  const savedText=storage.get(key);ui.close();const limited={get:k=>storage.get(k),set:(k,v)=>{if(k===key+'.previous')throw Error('quota exceeded');storage.set(k,v);}};ui=await reviewDOM(limited);$=ui.$;
  $('import').files=[{text:async()=>JSON.stringify(changed)}];await $('import').onchange();assert.equal(storage.get(key),savedText);assert.match($('autosaveStatus').textContent,/lavoro precedente/);assert.equal((await ui.exported()).provenance.imported,'second work');
 }finally{ui.close();}
});

test('map-like frame controls zoom, pan, drag and anchor wheel zoom without changing saved associations',async()=>{
 const storage=new Map();let ui=await reviewDOM(storage);try{
  let {$}=ui;await $('openSample').click();$('wizardNext').click();$('video').onseeked();const before=core(ui.saved().analysis),source=$('video');
  $('frameFit').click();$('frameZoomIn').click();$('frameZoomIn').click();assert.equal($('frameZoomLevel').textContent,'2×');
  let draw=$('framePreview').drawCalls.at(-1);assert.equal(draw[0],source);assert.equal(draw[3],480);assert.equal(draw[4],270);
  const firstX=draw[1];$('framePanRight').click();draw=$('framePreview').drawCalls.at(-1);assert.ok(draw[1]>firstX);
  const beforeDrag=draw[1];$('framePreview').onpointerdown({clientX:480,clientY:270,pointerId:1,button:0});$('framePreview').onpointermove({clientX:576,clientY:270});$('framePreview').onpointerup();assert.ok($('framePreview').drawCalls.at(-1)[1]<beforeDrag);
  $('frameMove').click();const stopped=structuredClone(ui.saved().view.preview);$('framePreview').onpointerdown({clientX:480,clientY:270,pointerId:1,button:0});$('framePreview').onpointermove({clientX:600,clientY:270});assert.deepEqual(ui.saved().view.preview,stopped);$('frameMove').click();
  draw=$('framePreview').drawCalls.at(-1);const anchorX=draw[1]+.25*draw[3],anchorY=draw[2]+.25*draw[4];let prevented=false;
  $('framePreview').onwheel({clientX:240,clientY:135,deltaY:-100,preventDefault:()=>{prevented=true;}});draw=$('framePreview').drawCalls.at(-1);assert.ok(prevented);assert.equal(draw[3],384);assert.ok(Math.abs(draw[1]+.25*draw[3]-anchorX)<1e-8);assert.ok(Math.abs(draw[2]+.25*draw[4]-anchorY)<1e-8);
  await ui.exported();assert.deepEqual(core(ui.saved().analysis),before);assert.equal($('wizardUndo').disabled,true);
  ui.close();ui=await reviewDOM(storage);$=ui.$;$('restoreWork').click();$('video').onloadedmetadata();$('video').onseeked();assert.equal($('frameZoomLevel').textContent,'2.5×');
  $('frameCenterPerson').click();assert.ok(ui.saved().view.preview.zoom>=2);const d=ui.saved().analysis.frames[0].detections[0],c=ui.saved().view.preview;assert.ok(Math.abs(c.cx-(d.bbox[0]+d.bbox[2])/2)<=.5/c.zoom);
  for(let i=0;i<20;i++)$('frameZoomIn').click();assert.equal($('frameZoomLevel').textContent,'6×');assert.equal($('frameZoomIn').disabled,true);
  $('framePreview').onkeydown({key:'0',preventDefault(){}});assert.equal($('frameZoomLevel').textContent,'1×');assert.equal($('framePanLeft').disabled,true);draw=$('framePreview').drawCalls.at(-1);assert.equal(draw[3],960);assert.equal(draw[4],540);assert.deepEqual(core(ui.saved().analysis),before);
 }finally{ui.close();}
});


test('recognition opens zoomed on each person, preserves manual navigation until selection changes and restores that view',async()=>{
 const ui=await reviewDOM();try{
  const {$}=ui;await $('openSample').click();
  assert.equal($('reviewPhase0')['aria-current'],'step');
  $('wizardNext').click();$('video').onseeked();
  assert.equal($('reviewPhase1')['aria-current'],'step');
  assert.equal($('reviewWizard').dataset.mode,'person');
  const first=ui.saved(),d=first.analysis.frames[first.view.frame].detections.find(p=>p.track_id===first.view.track);
  assert.ok(first.view.preview.zoom>1);
  const camera=first.view.preview,half=.5/camera.zoom;
  assert.ok((d.bbox[0]+d.bbox[2])/2>=camera.cx-half&&(d.bbox[0]+d.bbox[2])/2<=camera.cx+half);
  assert.ok((d.bbox[1]+d.bbox[3])/2>=camera.cy-half&&(d.bbox[1]+d.bbox[3])/2<=camera.cy+half);
  const crop=$('personCrop').drawCalls.at(-1),frame=$('framePreview').drawCalls.at(-1);
  assert.equal(crop[0],$('video'));assert.ok(crop[3]<960&&crop[4]<540);
  assert.equal(frame[0],$('video'));assert.ok(frame[3]<960&&frame[4]<540);
  const original=core(first.analysis);
  $('frameFit').click();$('video').onseeked();assert.equal(ui.saved().view.preview.zoom,1);
  assert.deepEqual(core(ui.saved().analysis),original);assert.equal($('wizardUndo').disabled,true);
  $('wizardSkip').click();$('video').onseeked();
  assert.notEqual(ui.saved().view.track,first.view.track);assert.ok(ui.saved().view.preview.zoom>1);
  assert.equal(ui.saved().view.previewPerson,`${ui.saved().view.frame}:${ui.saved().view.track}`);
  $('wizardBack').click();assert.equal(ui.saved().view.track,first.view.track);assert.equal(ui.saved().view.preview.zoom,1);
  $('reviewTools').open=true;$('wizardStep4').click();assert.equal($('reviewPhase2')['aria-current'],'step');assert.equal($('reviewTools').open,false);
 }finally{ui.close();}
});


test('initial lineup shows the actual reference photo beside the form and keeps its camera separate from recognition',async()=>{
 const ui=await reviewDOM();try{
  const {$}=ui;await $('openSample').click();$('video').onseeked();
  assert.equal($('wizardPanel0').hidden,false);assert.equal($('wizardMedia').hidden,false);
  assert.equal($('courtFrameSelect').children.length,6);
  assert.equal($('choosePersonDetails').hidden,true);assert.equal($('lineupPhotoStatus').hidden,false);
  assert.match($('framePreviewHeading').textContent,/riferimento/);
  const frame=$('framePreview').drawCalls.at(-1);
  assert.equal(frame[0],$('video'));assert.equal(frame[3],960);assert.equal(frame[4],540);
  const original=core(ui.saved().analysis);
  $('frameZoomIn').click();$('framePanRight').click();const lineupCamera=ui.saved().view.lineupPreview;
  assert.ok(lineupCamera.zoom>1);assert.deepEqual(core(ui.saved().analysis),original);assert.equal($('wizardUndo').disabled,true);
  $('wizardNext').click();$('video').onseeked();assert.equal($('choosePersonDetails').hidden,false);
  assert.equal($('lineupPhotoStatus').hidden,true);assert.ok(ui.saved().view.preview.zoom>1);
  const personCamera=ui.saved().view.preview;
  $('wizardStep0').click();assert.equal($('wizardMedia').hidden,false);assert.deepEqual(ui.saved().view.lineupPreview,lineupCamera);
  assert.equal($('frameZoomLevel').textContent,'1.5×');
  $('wizardStep1').click();assert.deepEqual(ui.saved().view.preview,personCamera);
 }finally{ui.close();}
});
