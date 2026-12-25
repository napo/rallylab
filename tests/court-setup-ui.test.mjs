import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewDOM,buttons} from './support/review-dom.mjs';
import {courtPeople,courtLayout} from '../web/court-setup.mjs';
import {previewWindow} from '../web/review-wizard.mjs';

const corners=[[.05,.95],[.95,.95],[.8,.15],[.2,.15]];
const core=a=>{const c=structuredClone(a);delete c.review_wizard.cursor;delete c.review_wizard.media;return c;};
async function open(){const ui=await reviewDOM();await ui.$('openSample').click();ui.$('video').onseeked();return ui;}
function event(point){return {clientX:point[0],clientY:point[1],pointerId:1,button:0,preventDefault(){},stopPropagation(){}};}
function moveHandle(ui,i,point){
 const {$}=ui,c=previewWindow(ui.saved().view.lineupPreview),screen=p=>[(p[0]-c.x)/c.width*960,(p[1]-c.y)/c.height*540],before=ui.saved().view.courtPlacement.points[i],h=$('courtCorner'+i);
 h.onpointerdown(event(screen(before)));h.onpointermove(event(screen(point)));h.onpointerup(event(screen(point)));
}
function calibrate(ui,points=corners){const {$}=ui;$('courtCalibrate').click();points.forEach((p,i)=>moveHandle(ui,i,p));$('courtConfirmCalibration').click();}
function firstPin(ui){return buttons(ui.$('courtPins'))[0];}

test('court board calibrates the actual photo, selects a projected person and saves a jersey without a formation',async()=>{
 const ui=await open();try{
  const {$}=ui,original=ui.saved().analysis,raw=structuredClone(original.raw_frames),refs=structuredClone(original.athletes.references);
  assert.equal(firstPin(ui),undefined);assert.equal($('courtFrameSelect').children.length,6);
  calibrate(ui);assert.ok(ui.saved().analysis.athletes.calibration);assert.equal($('courtCancelCalibration').hidden,true);
  assert.equal($('courtNear').textContent,'Squadra A');assert.equal($('courtFar').textContent,'Squadra B');assert.match($('courtSideDescription').textContent,/vicina/);
  let pin=firstPin(ui);if(!pin){$('courtFar').click();pin=firstPin(ui);}assert.ok(pin);
  const track=Number(pin.dataset.track),model=courtPeople(ui.saved().analysis,0).find(p=>p.track===track);
  assert.ok(Math.abs(parseFloat(pin.style.left)-(model.x+1.5)/12*100)<1e-8);
  pin.click();assert.equal($('courtNumberEditor').hidden,false);assert.equal(ui.saved().view.track,track);
  assert.ok(ui.saved().view.lineupPreview.zoom>1);assert.equal($('framePreview').drawCalls.at(-1)[0],$('video'));
  $('courtJersey').value='24';$('courtRole').value='unknown';$('courtSaveNumber').click();
  const p=ui.saved().analysis.athletes.players.find(p=>p.jersey===24);assert.equal(p.rotation_slot,null);assert.equal(p.starter_jersey,null);
  assert.equal(ui.saved().analysis.athletes.observations.find(o=>o.frame===0&&o.track_id===track).source,'human');
  assert.equal(buttons($('courtPins')).find(p=>p.dataset.track===String(track)).textContent,'#24');
  assert.deepEqual(ui.saved().analysis.raw_frames,raw);assert.deepEqual(ui.saved().analysis.athletes.references,refs);
  const out=await ui.exported();assert.equal(out.review_wizard.input_mode,'court_numbers');
  $('wizardUndo').click();assert.equal(ui.saved().analysis.athletes.players.some(p=>p.jersey===24),false);assert.ok(ui.saved().analysis.athletes.calibration);
  $('courtJersey').value='7';$('courtRole').value='libero';$('courtSaveNumber').click();
  const libero=ui.saved().analysis.athletes.players.find(p=>p.jersey===7);assert.equal(libero.is_libero,true);assert.equal(libero.starter_jersey,null);
  $('saveRoster').click();assert.equal(ui.saved().analysis.athletes.players.find(p=>p.jersey===7).starter_jersey,null);
  $('wizardNext').click();assert.notEqual(ui.saved().view.mode,'libero');
 }finally{ui.close();}
});

test('other frames and team tabs update only the view; seek blocks stale clicks; keyboard tabs work',async()=>{
 const ui=await open();try{
  const {$}=ui;calibrate(ui);const before=core(ui.saved().analysis);
  $('courtFar').click();assert.equal($('courtFar')['aria-selected'],'true');assert.equal($('courtPanel')['aria-labelledby'],'courtFar');
  $('courtFar').onkeydown({key:'ArrowRight',preventDefault(){}});assert.equal($('courtNear')['aria-selected'],'true');
  $('courtFrameNext').click();$('video').onseeked();assert.equal(ui.saved().view.mode,'lineup');assert.equal(ui.saved().view.frame,1);
  assert.ok(Math.abs($('video').currentTime-1/3)<1e-9);assert.equal(ui.saved().view.lineupPreview.zoom,1);
  $('courtFrameSelect').value='4';$('courtFrameSelect').onchange();$('video').onseeked();assert.equal(ui.saved().view.frame,4);
  assert.deepEqual(core(ui.saved().analysis),before);
  $('video').seeking=true;$('video').onseeked();for(const b of buttons($('courtPins')))assert.equal(b.disabled,true);
  assert.equal($('courtCalibrate').disabled,true);assert.equal($('courtNumberEditor').hidden,true);
  $('video').seeking=false;$('video').onseeked();assert.deepEqual(core(ui.saved().analysis),before);
  const swapped=ui.saved().analysis.athletes.players;$('courtSwap').click();assert.deepEqual(ui.saved().analysis.athletes.players,swapped);
 }finally{ui.close();}
});

test('calibration is cancellable, rejects crossing points without losing saved data and persists after JSON reimport',async()=>{
 const storage=new Map();let ui=await reviewDOM(storage);try{
  let {$}=ui;await $('openSample').click();$('video').onseeked();calibrate(ui);const before=core(ui.saved().analysis);
  $('courtCalibrate').click();moveHandle(ui,0,[.1,.9]);$('courtCancelCalibration').click();assert.deepEqual(core(ui.saved().analysis),before);
  calibrate(ui,[corners[0],corners[2],corners[1],corners[3]]);assert.equal($('courtConfirmCalibration').disabled,true);assert.match($('courtPlacementStatus').textContent,/incrociano|allineati/);assert.deepEqual(core(ui.saved().analysis),before);
  $('courtCancelCalibration').click();const out=await ui.exported();
  $('import').files=[{text:async()=>JSON.stringify(out)}];await $('import').onchange();$('video').onseeked();assert.equal(courtLayout(ui.saved().analysis).ready,true);
  ui.close();ui=await reviewDOM(storage);$=ui.$;$('restoreWork').click();$('video').onloadedmetadata();$('video').onseeked();
  assert.equal(ui.saved().view.mode,'lineup');assert.equal(courtLayout(ui.saved().analysis).ready,true);assert.deepEqual(core(ui.saved().analysis),before);
 }finally{ui.close();}
});


test('new jersey identities and their optional role survive the real import/export and local restore handlers',async()=>{
 const storage=new Map();let ui=await reviewDOM(storage);try{
  let {$}=ui;await $('openSample').click();$('video').onseeked();calibrate(ui);
  let pin=firstPin(ui);if(!pin){$('courtFar').click();pin=firstPin(ui);}assert.ok(pin);pin.click();
  $('courtJersey').value='31';$('courtRole').value='libero';$('courtSaveNumber').click();
  const out=await ui.exported(),player=out.athletes.players.find(p=>p.jersey===31);assert.ok(player);
  const expected=core(out);$('import').files=[{text:async()=>JSON.stringify(out)}];await $('import').onchange();$('video').onseeked();
  assert.deepEqual(core(ui.saved().analysis),expected);assert.equal(ui.saved().view.mode,'lineup');assert.equal($('courtJersey').value,31);
  assert.equal($('courtRole').value,'libero');assert.ok(firstPin(ui));
  ui.close();ui=await reviewDOM(storage);$=ui.$;$('restoreWork').click();$('video').onloadedmetadata();$('video').onseeked();
  assert.deepEqual(core(ui.saved().analysis),expected);assert.equal($('courtRole').value,'libero');
  assert.equal(ui.saved().analysis.athletes.players.find(p=>p.id===player.id).rotation_slot,null);
 }finally{ui.close();}
});


test('field outline stays attached to the photo during zoom, pan, dragging and keyboard adjustment; only Confirm commits it',async()=>{
 const ui=await open();try{
  const {$}=ui,before=core(ui.saved().analysis);assert.doesNotMatch($('courtNoPeople').textContent,/campo è pronto/i);
  $('frameZoomIn').click();$('courtCalibrate').click();assert.equal($('frameZoomLevel').textContent,'1×');assert.equal($('courtConfirmCalibration').hidden,false);assert.equal($('courtCorner0').hidden,false);
  const initial=structuredClone(ui.saved().view.courtPlacement.points);assert.equal(ui.saved().analysis.athletes.calibration,null);
  $('framePreview').onwheel({...event([.15*960,.85*540]),deltaY:-100});await ui.exported();
  assert.equal($('frameZoomLevel').textContent,'1.5×');assert.deepEqual(ui.saved().view.courtPlacement.points,initial);
  const leftBefore=parseFloat($('courtCorner0').style.left);
  $('framePreview').onpointerdown(event([480,270]));$('framePreview').onpointermove(event([510,280]));$('framePreview').onpointerup();
  assert.ok(Math.abs(parseFloat($('courtCorner0').style.left)-leftBefore)>1);assert.deepEqual(ui.saved().view.courtPlacement.points,initial);
  moveHandle(ui,0,[.2,.78]);let point=ui.saved().view.courtPlacement.points[0];assert.ok(Math.abs(point[0]-.2)<1e-10&&Math.abs(point[1]-.78)<1e-10);
  const camera=previewWindow(ui.saved().view.lineupPreview);$('courtCorner0').onkeydown({key:'ArrowRight',preventDefault(){},stopPropagation(){}});
  point=ui.saved().view.courtPlacement.points[0];assert.ok(Math.abs(point[0]-(.2+camera.width/960))<1e-10);
  assert.deepEqual(core(ui.saved().analysis),before);assert.equal($('wizardUndo').disabled,true);
  const chosen=structuredClone(ui.saved().view.courtPlacement.points);$('courtConfirmCalibration').click();
  assert.deepEqual(ui.saved().analysis.review_wizard.court_setup.points,chosen);assert.equal($('courtCorner0').hidden,true);
  assert.equal(ui.saved().analysis.corrections.filter(c=>c.action==='court_calibration').length,1);
  assert.deepEqual(ui.saved().analysis.raw_frames,before.raw_frames);assert.deepEqual(ui.saved().analysis.athletes.observations,before.athletes.observations);
 }finally{ui.close();}
});

test('unconfirmed placement resumes locally and cancel retains the previously confirmed field',async()=>{
 const storage=new Map();let ui=await reviewDOM(storage);try{
  let {$}=ui;await $('openSample').click();$('video').onseeked();calibrate(ui);const before=core(ui.saved().analysis);
  $('courtCalibrate').click();moveHandle(ui,0,[.1,.9]);const draft=structuredClone(ui.saved().view.courtPlacement);
  ui.close();ui=await reviewDOM(storage);$=ui.$;$('restoreWork').click();$('video').onloadedmetadata();$('video').onseeked();
  assert.deepEqual(ui.saved().view.courtPlacement,draft);assert.equal($('courtConfirmCalibration').hidden,false);
  assert.deepEqual(core(ui.saved().analysis),before);$('courtCancelCalibration').click();assert.deepEqual(core(ui.saved().analysis),before);
  assert.equal($('courtCorner0').hidden,true);assert.equal(ui.saved().view.courtPlacement,undefined);
  $('courtCalibrate').click();$('wizardNext').click();assert.equal($('courtPlacementActions').hidden,true);assert.equal($('courtCorner0').hidden,true);assert.deepEqual(core(ui.saved().analysis),before);
 }finally{ui.close();}
});

test('Squadra A and B can be renamed, stay separate across frames, export and restore without altering player IDs',async()=>{
 const storage=new Map();let ui=await reviewDOM(storage);try{
  let {$}=ui;await $('openSample').click();$('video').onseeked();calibrate(ui);
  const players=structuredClone(ui.saved().analysis.athletes.players);assert.equal($('courtNear').textContent,'Squadra A');
  $('courtTeamName').value='Volley Life';$('courtSaveTeamName').click();assert.equal($('courtNear').textContent,'Volley Life');
  $('courtFar').click();assert.equal($('courtTeamName').value,'Squadra B');$('courtTeamName').value='Anguillara';$('courtSaveTeamName').click();
  assert.equal($('courtFar').textContent,'Anguillara');$('courtFrameNext').click();$('video').onseeked();assert.equal($('courtFar').textContent,'Anguillara');
  assert.deepEqual(ui.saved().analysis.athletes.players,players);const out=await ui.exported();
  $('import').files=[{text:async()=>JSON.stringify(out)}];await $('import').onchange();$('video').onseeked();assert.equal($('courtNear').textContent,'Volley Life');
  ui.close();ui=await reviewDOM(storage);$=ui.$;$('restoreWork').click();$('video').onloadedmetadata();$('video').onseeked();
  assert.equal($('courtNear').textContent,'Volley Life');assert.equal($('courtFar').textContent,'Anguillara');
  assert.deepEqual(ui.saved().analysis.athletes.players,players);
 }finally{ui.close();}
});


test('photo placement action opens calibration directly without changing saved work',async()=>{
 const ui=await open();try{
  const {$}=ui,before=core(ui.saved().analysis);
  for(const phase of ['wizardStep1','wizardStep3','wizardStep4']){
   $(phase).click();assert.equal($('courtCalibrate').hidden,false);assert.equal($('courtCalibrate').disabled,false);
   assert.equal($('courtCalibrate').textContent,'Posiziona il campo');
   $('courtCalibrate').click();assert.equal(ui.saved().view.mode,'lineup');assert.equal($('wizardMedia').hidden,false);
   assert.equal($('courtPlacementActions').hidden,false);assert.equal($('courtCorner0').hidden,false);
   const placement=structuredClone(ui.saved().view.courtPlacement);$('courtCalibrate').click();assert.deepEqual(ui.saved().view.courtPlacement,placement);
   assert.deepEqual(core(ui.saved().analysis),before);$('courtCancelCalibration').click();
  }
  $('video').seeking=true;$('video').onseeked();assert.equal($('courtCalibrate').hidden,false);assert.equal($('courtCalibrate').disabled,true);
  assert.match($('courtEntryStatus').textContent,/attendi il fotogramma/);
 }finally{ui.close();}
});


test('empty court and photograph actions enter a full-window calibration screen and exit on Escape or confirmation',async()=>{
 const ui=await open();try{
  const {$}=ui,before=core(ui.saved().analysis);
  assert.equal($('courtCalibrateEmpty').hidden,false);assert.equal($('courtCalibrateEmpty').disabled,false);
  assert.equal($('courtCalibrateEmpty').textContent,'Posiziona il campo');
  $('courtCalibrateEmpty').click();assert.equal($('reviewWizard').dataset.calibrating,'true');assert.equal($('courtFullscreenHeader').hidden,false);
  assert.equal($('courtCorner0').hidden,false);assert.equal($('courtPlacementActions').hidden,false);
  assert.equal($('framePreview').drawCalls.at(-1)[0],$('video'));assert.deepEqual(core(ui.saved().analysis),before);
  $('reviewWizard').onkeydown({key:'Escape',preventDefault(){}});
  assert.equal($('reviewWizard').dataset.calibrating,'false');assert.equal($('courtFullscreenHeader').hidden,true);assert.deepEqual(core(ui.saved().analysis),before);
  $('courtCalibrate').click();assert.equal($('reviewWizard').dataset.calibrating,'true');
  $('courtConfirmCalibration').click();assert.equal($('reviewWizard').dataset.calibrating,'false');assert.equal($('courtFullscreenHeader').hidden,true);
  assert.equal($('courtCalibrateEmpty').hidden,true);assert.ok(ui.saved().analysis.athletes.calibration);
 }finally{ui.close();}
});
