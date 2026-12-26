import {test} from 'node:test';
import assert from 'node:assert/strict';
import {project} from '../web/project.mjs';
import {workflowDOM} from './support/workflow-dom.mjs';
const state=ui=>ui.saved().analysis.review_wizard.workflow;
const frame=ui=>state(ui).frames.find(f=>f.t===state(ui).time);
const person=ui=>frame(ui).people.find(p=>p.id===state(ui).selected);
const core=a=>{const c=structuredClone(a);delete c.review_wizard.workflow;return c;};
async function demo(ui){await ui.$('wfDemo').click();ui.$('wfVideo').onloadedmetadata();ui.$('wfVideo').onloadeddata();}
// Person review is one cycle: photo+map, optional identity, position. Ball is outside it.
const settle=()=>new Promise(resolve=>setTimeout(resolve,20));
const toIdentity=$=>{assert.equal($('workflowRoot').dataset.step,'person');assert.equal($('wfIdentityTask').hidden,false);assert.equal($('wfMapPanel').hidden,false);};

test('ordered demo journey: frame, proposed field, unified person review, matching map point, undo and export',async()=>{
 const ui=await workflowDOM();try{
  const {$}=ui;assert.equal(ui.phase(),'video');await demo(ui);assert.equal(ui.phase(),'frame');
  assert.equal($('wfVideo').src,'examples/clip-132-134.mp4');assert.equal($('wfVideo').currentTime,0);
  const original=ui.saved().analysis,raw=structuredClone(original.raw_frames),refs=structuredClone(original.athletes.references);
  $('wfNext').click();assert.equal(ui.phase(),'calibrate');await settle();assert.equal(frame(ui).t,132);assert.equal($('wfTask').hidden,false);assert.equal($('wfCourtTask').hidden,false);
  assert.equal(frame(ui).calibration,undefined);assert.equal($('wfPhoto').drawCalls.at(-1)[0],$('wfVideo'));
  $('wfNext').click();assert.equal(ui.phase(),'person');assert.equal($('wfNext').disabled,false);assert.equal($('wfNext').textContent,'Continua: palla →');
  const detection=original.frames[0].detections[0];ui.photoClick([(detection.bbox[0]+detection.bbox[2])/2,(detection.bbox[1]+detection.bbox[3])/2]);
  assert.equal(ui.phase(),'person');assert.equal(person(ui).id,'T'+detection.track_id);toIdentity($);assert.ok($('wfPeople').children.length>1);assert.ok($('wfPeople').children.every(b=>b.dataset.state));
  $('wfJersey').value='24';$('wfRole').value='unknown';ui.mapClick([3,6]);const selected=person(ui).id,draft=state(ui).positionDraft;
  project(frame(ui).calibration.matrix,draft.image).forEach((value,i)=>assert.ok(Math.abs(value-[3,6][i])<1e-8));
  $('wfSaveNextPerson').click();assert.equal(ui.phase(),'person');assert.equal(frame(ui).people.find(p=>p.id===selected).placement.source,'human_map');
  $('wfPeople').children.find(b=>b.textContent.startsWith(selected)).click();assert.equal(person(ui).id,selected);
  $('wfUndo').click();assert.equal(ui.phase(),'person');assert.equal(person(ui).placement,undefined);
  $('wfSaveNextPerson').click();assert.equal(frame(ui).people.find(p=>p.id===selected).placement.source,'human_map');$('wfPeople').children.find(b=>b.textContent.startsWith(selected)).click();
  const out=await ui.exported();assert.deepEqual(out.raw_frames,raw);assert.deepEqual(out.athletes.references,refs);
  assert.equal(out.review_wizard.workflow.frames[0].people.find(p=>p.id===selected).placement.source,'human_map');
  $('wfImport').files=[{text:async()=>JSON.stringify({schema:'bad'})}];await $('wfImport').onchange();assert.equal(state(ui).selected,selected);assert.match($('wfMessage').textContent,/non aperto/);
 await new Promise(resolve=>setTimeout(resolve,700));}finally{ui.close();}
});

test('personal video works without inference; manual person, unknown position and file re-selection survive restore',async()=>{
 const storage=new Map();let ui=await workflowDOM(storage);try{
  let {$}=ui;const file=Object.assign(new Blob(['manual-video']),{name:'personal.mp4'});$('wfVideoFile').files=[file];$('wfVideoFile').onchange();$('wfVideo').onloadedmetadata();
  assert.equal(ui.phase(),'frame');assert.equal($('workflowRoot').dataset.step,'frame');assert.match($('wfInstruction').textContent,/foto proposta.*barra sotto il video/);
  $('wfSeekTime').value='.4';$('wfSeek').click();$('wfVideo').onseeked();$('wfNext').click();assert.equal(ui.phase(),'calibrate');await settle();
  $('wfNext').click();ui.photoClick([.5,.7]);assert.equal(ui.phase(),'person');toIdentity($);assert.equal(person(ui).source,'human_point');
  $('wfJersey').value='7';$('wfRole').value='libero';$('wfPositionUnknown').click();assert.equal(ui.phase(),'person');
  const out=await ui.exported();assert.deepEqual(out.raw_frames,[]);assert.deepEqual(out.frames,[]);assert.equal(person(ui).placement.world,null);assert.equal(state(ui).identities[0].role,'libero');
  const saved=structuredClone(out);await new Promise(resolve=>setTimeout(resolve,700));ui.close();ui=await workflowDOM(storage);$=ui.$;await $('wfRestore').click();assert.equal(ui.phase(),'video');assert.match($('wfMessage').textContent,/personal.mp4/);
  $('wfVideoFile').files=[file];$('wfVideoFile').onchange();$('wfVideo').onloadedmetadata();$('wfVideo').onseeked();assert.equal(ui.phase(),'person');
  const restored=await ui.exported();assert.deepEqual(core(restored),core(saved));assert.equal(person(ui).placement.source,'human_unknown');
 await new Promise(resolve=>setTimeout(resolve,700));}finally{ui.close();}
});

test('zoom, pan and seek readiness preserve selected frame geometry; selecting another frame requires calibration',async()=>{
 const ui=await workflowDOM();try{
  const {$}=ui;await demo(ui);$('wfNext').click();await settle();const draft=structuredClone(state(ui).fieldDraft.points);
  $('wfZoomIn').click();assert.equal($('wfZoom').textContent,'1.5×');
  const e={clientX:480,clientY:270,pointerId:1,button:0};$('wfPhoto').onpointerdown(e);$('wfPhoto').onpointermove({...e,clientX:520});$('wfPhoto').onpointerup({...e,clientX:520});
  assert.deepEqual(state(ui).fieldDraft.points,draft);assert.equal(frame(ui).calibration,undefined);
  $('wfVideo').seeking=true;$('wfVideo').onseeked();assert.equal($('wfNext').disabled,true);assert.equal($('wfCorner0').hidden,true);
  $('wfVideo').seeking=false;$('wfVideo').onseeked();$('wfNext').click();assert.equal(ui.phase(),'person');
  $('wfOtherFrame').click();$('wfFrameList').value=String(1/3);$('wfFrameList').onchange();$('wfVideo').onseeked();$('wfNext').click();
  assert.equal(ui.phase(),'calibrate');await settle();assert.equal(state(ui).frames.length,2);assert.equal(frame(ui).calibration,undefined);assert.equal(frame(ui).source_frame,1);
 await new Promise(resolve=>setTimeout(resolve,700));}finally{ui.close();}
});

test('new workflow JSON retains names, unconfirmed placement and selected person through export/import',async()=>{
 const ui=await workflowDOM();try{
  const {$}=ui;await demo(ui);$('wfNext').click();await settle();$('wfNext').click();ui.photoClick([.5,.75]);toIdentity($);
  $('wfTeamName').value='Volley Life';$('wfRename').click();$('wfJersey').value='12';$('wfRole').value='unknown';ui.mapClick([4,7]);
  const before=await ui.exported(),pending=structuredClone(state(ui).positionDraft);
  $('wfImport').files=[{text:async()=>JSON.stringify(before)}];await $('wfImport').onchange();$('wfVideo').onseeked();
  assert.equal(ui.phase(),'person');assert.equal(state(ui).team_names.near,'Volley Life');assert.deepEqual(state(ui).positionDraft,pending);assert.equal(person(ui).placement,undefined);
  assert.deepEqual(core(await ui.exported()),core(before));
 await new Promise(resolve=>setTimeout(resolve,700));}finally{ui.close();}
});

test('storage quota failure preserves the previous work and the current work remains exportable',async()=>{
 const backing=new Map();let ui=await workflowDOM(backing);await demo(ui);const previous=backing.get('rallylab-tracking-workflow-v1');ui.close();
 ui=await workflowDOM({get:k=>backing.get(k),set:()=>{throw Error('quota');}});try{
  const {$}=ui;await $('wfRestore').click();$('wfVideo').onseeked();$('wfNext').click();await settle();$('wfNext').click();ui.photoClick([.5,.7]);toIdentity($);
  $('wfJersey').value='9';$('wfRole').value='unknown';$('wfSaveNextPerson').click();
  const out=await ui.exported();assert.equal(out.review_wizard.workflow.identities[0].jersey,9);assert.equal(backing.get('rallylab-tracking-workflow-v1'),previous);
  assert.equal($('wfSaveStatus').dataset.error,'true');
 await new Promise(resolve=>setTimeout(resolve,700));}finally{ui.close();}
});


test('already recognized shirt numbers can be reused on another frame without retyping or creating a second identity',async()=>{
 const ui=await workflowDOM();try{
  const {$}=ui;await demo(ui);$('wfNext').click();await settle();$('wfNext').click();ui.photoClick([.5,.75]);toIdentity($);
  $('wfJersey').value='24';$('wfRole').value='unknown';$('wfPositionUnknown').click();const identity=state(ui).identities[0].id;
  $('wfOtherFrame').click();$('wfSeekTime').value='.2';$('wfSeek').click();$('wfVideo').onseeked();$('wfNext').click();await settle();$('wfNext').click();ui.photoClick([.5,.75]);toIdentity($);
  const button=$('wfKnownIdentities').children.find(b=>b.textContent==='#24');assert.ok(button);button.click();assert.equal(Number($('wfJersey').value),24);
  $('wfSaveNextPerson').click();assert.ok(frame(ui).people.some(p=>p.identity===identity));assert.equal(state(ui).identities.length,1);
 await new Promise(resolve=>setTimeout(resolve,700));}finally{ui.close();}
});

test('exclude preserves detection, survives reopening, restores and supports correction',async()=>{
 const storage=new Map();let ui=await workflowDOM(storage);try{
  let {$}=ui;await demo(ui);$('wfNext').click();await settle();$('wfNext').click();ui.photoClick([.5,.75]);toIdentity($);
  const id=person(ui).id,raw=structuredClone(ui.saved().analysis.raw_frames);
  $('wfPartNon').click();assert.equal($('wfSaveNextPerson').textContent,'Conferma: non partecipa · prossima');$('wfSaveNextPerson').click();assert.equal(ui.phase(),'person');$('wfPeople').children.find(b=>b.textContent.includes('Esclusa')).click();assert.equal(person(ui).non_player,true);assert.equal(person(ui).placement,undefined);assert.equal(state(ui).identities.length,0);
  assert.ok($('wfPeople').children.some(b=>b.textContent.includes('Esclusa')));assert.match($('wfPeopleCount').textContent,/1 escluse/);assert.equal($('wfRestorePerson').hidden,false);
  $('wfUndo').click();assert.equal(ui.phase(),'person');assert.equal(person(ui).non_player,undefined);
  $('wfPartNon').click();$('wfSaveNextPerson').click();$('wfPeople').children.find(b=>b.textContent.includes('Esclusa')).click();const out=await ui.exported();assert.deepEqual(out.raw_frames,raw);assert.equal(out.review_wizard.workflow.frames[0].people.find(p=>p.id===id).non_player,true);
  await new Promise(resolve=>setTimeout(resolve,700));ui.close();ui=await workflowDOM(storage);$=ui.$;await $('wfRestore').click();$('wfVideo').onseeked();assert.equal(ui.phase(),'person');assert.equal(person(ui).non_player,true);
  $('wfPeople').children.find(b=>b.textContent.includes('Esclusa')).click();assert.equal(ui.phase(),'person');$('wfRestorePerson').click();assert.equal(person(ui).non_player,undefined);
  $('wfPartAthlete').click();$('wfTeamA').click();$('wfJersey').value='8';$('wfRole').value='unknown';$('wfSaveNextPerson').click();assert.ok(frame(ui).people.some(p=>p.id===id&&p.placement));
  $('wfPeople').children.find(b=>b.textContent.includes('#8')).click();toIdentity($);$('wfPartNon').click();$('wfSaveNextPerson').click();assert.equal(ui.phase(),'person');assert.match($('wfMessage').textContent,/conferma umana/);
  $('wfAllowCorrection').checked=true;$('wfPartNon').click();$('wfSaveNextPerson').click();$('wfPeople').children.find(b=>b.textContent.includes('Esclusa')).click();assert.equal(ui.phase(),'person');assert.equal(person(ui).identity,null);assert.equal(person(ui).placement,undefined);
 await new Promise(resolve=>setTimeout(resolve,700));}finally{ui.close();}
});

test('frame picker overlays same-frame people and labels, clears during seek and never invents detections',async()=>{
 const ui=await workflowDOM();try{
  const {$}=ui;await demo(ui);const overlay=$('wfFrameOverlay');assert.equal(overlay.hidden,false);
  assert.equal(overlay.paintCalls.some(c=>c.method==='strokeRect'),false);assert.equal(overlay.paintCalls.some(c=>c.method==='fillText'&&/^T/.test(c.args[0])),false,'raw labels hidden by default');
  assert.equal(state(ui).frames.length,0);overlay.paintCalls=[];
  $('wfVideo').seeking=true;$('wfVideo').onseeking();assert.equal(overlay.paintCalls.some(c=>c.method==='strokeRect'),false);
  $('wfVideo').seeking=false;$('wfSeekTime').value='.2';$('wfSeek').click();$('wfVideo').onseeked();assert.match($('wfFrameStatus').textContent,/Nessuna persona rilevata/);
  overlay.paintCalls=[];$('wfVideo').paused=false;$('wfVideo').onplay();assert.equal(overlay.paintCalls.some(c=>c.method==='strokeRect'),false);$('wfVideo').pause();
  $('wfNext').click();await settle();$('wfNext').click();ui.photoClick([.5,.7]);toIdentity($);$('wfJersey').value='24';$('wfPositionUnknown').click();
  $('wfOtherFrame').click();overlay.paintCalls=[];$('wfVideo').onseeked();assert.ok(overlay.paintCalls.some(c=>c.method==='fillText'&&/A #24/.test(c.args[0])));
  assert.equal(state(ui).frames.length,1);assert.equal(ui.saved().analysis.frames.length,6);
 await new Promise(resolve=>setTimeout(resolve,700));}finally{ui.close();}
});
test('after identifying players sequence review shows ordered annotated frames, supports correction and resumes',async()=>{
 const storage=new Map();let ui=await workflowDOM(storage);try{
  let {$}=ui;await demo(ui);$('wfNext').click();await settle();$('wfNext').click();ui.photoClick([.5,.75]);toIdentity($);$('wfJersey').value='7';$('wfPositionUnknown').click();
  $('wfOtherFrame').click();$('wfSeekTime').value='.2';$('wfSeek').click();$('wfVideo').onseeked();$('wfNext').click();await settle();$('wfNext').click();ui.photoClick([.5,.7]);toIdentity($);$('wfJersey').value='8';$('wfSaveNextPerson').click();await settle();
  $('wfNext').click();assert.equal(ui.phase(),'ball');$('wfNext').click();assert.equal(ui.phase(),'review');assert.equal($('wfReviewTime').textContent,'2 / 2');assert.match($('wfReviewSummary').textContent,/2 persone controllate/);assert.equal($('wfMapPanel').hidden,false);
  $('wfReviewPrevious').click();$('wfVideo').onseeked();assert.equal(state(ui).time,132);assert.equal($('wfReviewTime').textContent,'1 / 2');assert.equal($('wfReviewPrevious').disabled,true);
  const paints=$('wfPhoto').paintCalls;assert.ok(!paints.some(c=>c.method==='fillText'&&/#7/.test(c.args[0])),'toggle off: non-selected label hidden');assert.ok(paints.some(c=>c.method==='fillText'&&/#8/.test(c.args[0])),'toggle off: selected complete label shown');
  const out=await ui.exported();assert.equal(out.review_wizard.workflow.phase,'review');
  await new Promise(resolve=>setTimeout(resolve,700));ui.close();ui=await workflowDOM(storage);$=ui.$;await $('wfRestore').click();$('wfVideo').onseeked();assert.equal(ui.phase(),'review');assert.equal(state(ui).time,132);
  $('wfReviewNext').click();$('wfVideo').onseeked();assert.equal(state(ui).time,132.2);assert.equal($('wfReviewNext').disabled,true);
  ui.mapClick(state(ui).frames[1].people[0].placement.world);assert.equal(ui.phase(),'review','Controlla tutto: stessa scheda, nessuna interfaccia diversa');assert.equal(Number($('wfJersey').value),8);
  $('wfNext').click();assert.equal(ui.phase(),'review','Salva e prossima persona resta in Controlla tutto');
 await new Promise(resolve=>setTimeout(resolve,700));}finally{ui.close();}
});

test('position confirmation keeps the selected person locked while zoomed and panned map clicks retain true court coordinates',async()=>{
 const ui=await workflowDOM();try{
  const {$}=ui;await demo(ui);$('wfNext').click();await settle();$('wfNext').click();ui.photoClick([.5,.75]);toIdentity($);$('wfJersey').value='24';
  const selected=state(ui).selected,photoView=structuredClone(state(ui).camera),before=structuredClone(state(ui).positionDraft),original=core(ui.saved().analysis);
  assert.equal($('wfMapTools').hidden,false);assert.equal($('wfMapActions').hidden,false);assert.match($('wfPhotoTitle').textContent,/sincronizzate/);
  ui.photoClick([.5,.75]);assert.equal(state(ui).selected,selected);assert.deepEqual(state(ui).positionDraft,before);assert.equal(ui.phase(),'person');
  $('wfMapZoomIn').click();$('wfMapZoomIn').click();assert.equal($('wfMapZoom').textContent,'2×');
  assert.deepEqual(state(ui).camera,photoView);assert.deepEqual(state(ui).positionDraft,before);
  const map=$('wfMap'),start=ui.mapEvent([4.5,9]),end={...start,clientX:start.clientX+75,clientY:start.clientY+25};
  map.onpointerdown(start);map.onpointermove(end);map.onpointerup(end);map.onclick(end);
  assert.notEqual(state(ui).mapView.cx,.5);assert.deepEqual(state(ui).positionDraft,before);assert.equal(state(ui).selected,selected);
  ui.mapClick([3,6]);const draft=state(ui).positionDraft;
  draft.world.forEach((v,i)=>assert.ok(Math.abs(v-[3,6][i])<1e-8));project(frame(ui).calibration.matrix,draft.image).forEach((v,i)=>assert.ok(Math.abs(v-[3,6][i])<1e-8));
  assert.equal(state(ui).selected,selected);assert.deepEqual(state(ui).camera,photoView);assert.deepEqual(core(ui.saved().analysis),original);
  const moved=structuredClone(draft);$('wfMapFocus').click();assert.ok(state(ui).mapView.zoom>=2);assert.deepEqual(state(ui).positionDraft,moved);
  $('wfVideo').seeking=true;const view=structuredClone(state(ui).mapView);map.onwheel({...ui.mapEvent([3,6]),deltaY:-1});ui.mapClick([4,7]);assert.deepEqual(state(ui).mapView,view);assert.deepEqual(state(ui).positionDraft,moved);$('wfVideo').seeking=false;
  $('wfSaveNextPerson').click();assert.equal(ui.phase(),'person');assert.equal(frame(ui).people.find(p=>p.id===selected).placement.source,'human_map');assert.equal($('wfMapTools').hidden,false);
 await new Promise(resolve=>setTimeout(resolve,700));}finally{ui.close();}
});
test('map zoom anchors the pointer, supports keyboard precision and restores the pending placement independently from the photo',async()=>{
 const storage=new Map();let ui=await workflowDOM(storage);try{
  let {$}=ui;await demo(ui);$('wfNext').click();await settle();$('wfNext').click();ui.photoClick([.5,.75]);toIdentity($);$('wfJersey').value='12';ui.mapClick([1,1]);
  const event=ui.mapEvent([1,1]);$('wfMap').onwheel({...event,deltaY:-1});assert.equal($('wfMapZoom').textContent,'1.5×');
  const anchored=ui.mapEvent([1,1]);assert.ok(Math.abs(anchored.clientX-event.clientX)<1e-8);assert.ok(Math.abs(anchored.clientY-event.clientY)<1e-8);
  $('wfMap').onkeydown({...event,key:'ArrowRight'});assert.ok(Math.abs(state(ui).positionDraft.world[0]-1.05)<1e-8);
  const before=await ui.exported(),pending=structuredClone(state(ui).positionDraft),view=structuredClone(state(ui).mapView),camera=structuredClone(state(ui).camera);
  $('wfImport').files=[{text:async()=>JSON.stringify(before)}];await $('wfImport').onchange();$('wfVideo').onseeked();assert.deepEqual(state(ui).mapView,view);assert.deepEqual(state(ui).positionDraft,pending);
  await new Promise(resolve=>setTimeout(resolve,700));ui.close();ui=await workflowDOM(storage);$=ui.$;await $('wfRestore').click();$('wfVideo').onseeked();assert.equal(ui.phase(),'person');assert.deepEqual(state(ui).mapView,view);assert.deepEqual(state(ui).camera,camera);assert.deepEqual(state(ui).positionDraft,pending);
  $('wfMap').onkeydown({...event,key:'0'});assert.equal($('wfMapZoom').textContent,'1×');assert.deepEqual(state(ui).positionDraft,pending);assert.deepEqual(state(ui).camera,camera);
  $('wfMapZoomIn').click();$('wfMapFit').click();assert.equal($('wfMapZoom').textContent,'1×');$('wfMapZoomOut').click();assert.equal($('wfMapZoom').textContent,'1×');
 await new Promise(resolve=>setTimeout(resolve,700));}finally{ui.close();}
});

// Guided navigation UI path: applyGuided must honour the personQuestion
// step (position/comparison never collapse to identity), and advancing
// from position reaches comparison only with dubious associations.
test('guided UI: already identified person opens comparison, then position on reopen, never identity again',async()=>{
 const ui=await workflowDOM();try{
  const {$}=ui;await demo(ui);$('wfNext').click();await settle();$('wfNext').click();
  const detection=ui.saved().analysis.frames[0].detections[0];
  ui.photoClick([(detection.bbox[0]+detection.bbox[2])/2,(detection.bbox[1]+detection.bbox[3])/2]);
  const selected=person(ui).id;
  $('wfJersey').value='24';$('wfRole').value='unknown';ui.mapClick([3,6]);$('wfSaveNextPerson').click();
  assert.equal(frame(ui).people.find(p=>p.id===selected).placement.source,'human_map');
  // Reselecting the saved person: participation and identity are already
  // answered, placement is confirmed, tracker associations are proposed,
  // so the open question is the comparison, not identity.
  $('wfPeople').children.find(b=>b.textContent.startsWith(selected)).click();
  assert.equal(person(ui).id,selected);
  assert.equal($('wfPanelComparison').open,true);
  assert.equal($('wfPanelIdentity').open,false);
  assert.equal($('wfPanelParticipation').open,false);
  assert.equal($('wfPanelPosition').open,false);
  assert.match($('wfGuidedQuestion').textContent,/stessa persona degli altri fotogrammi/);
  assert.equal(String($('wfJersey').value),'24','saved identity answer preserved');
  // Reopen the same saved work with only the placement removed
  // (identity and card preserved), visit another person, come back:
  // the open question is now the position, still not identity.
  const reopened=await ui.exported();
  delete reopened.review_wizard.workflow.frames[0].people.find(p=>p.id===selected).placement;
  $('wfImport').files=[{text:async()=>JSON.stringify(reopened)}];await $('wfImport').onchange();$('wfVideo').onseeked();
  assert.equal(person(ui).placement,undefined);
  assert.equal(String($('wfJersey').value),'24','identity preserved on reopen');
  $('wfPeople').children.find(b=>!b.textContent.startsWith(selected)).click();
  assert.notEqual(person(ui).id,selected);
  $('wfPeople').children.find(b=>b.textContent.startsWith(selected)).click();
  assert.equal($('wfPanelPosition').open,true);
  assert.equal($('wfPanelIdentity').open,false);
  assert.equal($('wfPanelParticipation').open,false);
  assert.match($('wfGuidedQuestion').textContent,/la posizione è giusta/);
  // Dubious tracker associations exist, so Avanti from position does
  // reach the comparison.
  $('wfGuidedNext').click();
  assert.equal($('wfPanelComparison').open,true);
  assert.match($('wfGuidedQuestion').textContent,/stessa persona degli altri fotogrammi/);
 await new Promise(resolve=>setTimeout(resolve,700));}finally{ui.close();}
});

test('guided UI: advancing from position without associations ends the card, skipping comparison',async()=>{
 const ui=await workflowDOM();try{
  const {$}=ui;const file=Object.assign(new Blob(['manual-video']),{name:'personal.mp4'});
  $('wfVideoFile').files=[file];$('wfVideoFile').onchange();$('wfVideo').onloadedmetadata();
  $('wfSeekTime').value='.4';$('wfSeek').click();$('wfVideo').onseeked();$('wfNext').click();await settle();$('wfNext').click();
  ui.photoClick([.5,.7]);assert.equal(person(ui).source,'human_point');
  assert.equal($('wfPanelParticipation').open,true);
  $('wfPartAthlete').click();
  assert.equal($('wfPanelIdentity').open,true);
  $('wfJersey').value='7';$('wfRole').value='libero';
  $('wfGuidedNext').click();
  assert.equal($('wfPanelPosition').open,true,'identity advances to the unverified position');
  assert.equal($('wfPanelComparison').open,false);
  // Manual person, no tracker/identity associations: Avanti from
  // position concludes the card instead of opening an empty comparison.
  $('wfGuidedNext').click();
  assert.equal($('wfPanelComparison').open,false);
  assert.equal($('wfPanelPosition').open,false);
  assert.equal($('wfPanelIdentity').open,false);
  assert.match($('wfGuidedQuestion').textContent,/nessuna domanda aperta/);
  assert.equal($('wfGuidedNext').textContent,'Avanti: salva →');
  assert.equal(String($('wfJersey').value),'7','saved answers preserved through guided advance');
  // Indietro from the conclusion returns to position, not participation.
  $('wfGuidedBack').click();
  assert.equal($('wfPanelPosition').open,true);
  assert.equal($('wfPanelParticipation').open,false);
 await new Promise(resolve=>setTimeout(resolve,700));}finally{ui.close();}
});
