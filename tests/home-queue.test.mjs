import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRallyQueue,rallyRequestDecision,jobLabel} from '../web/rally-queue.mjs';
import {workflowDOM} from './support/workflow-dom.mjs';

function fakeQueue(){
 let busy='models',tick=null;const runs=[],statuses=[];
 const queue=createRallyQueue({
  isBusy:()=>busy,
  run:request=>runs.push(request),
  onStatus:(state,request)=>statuses.push([state,request.waitingFor]),
  setIntervalFn:fn=>{tick=fn;return 1;},
  clearIntervalFn:()=>{tick=null;},
 });
 return {queue,runs,statuses,setBusy:v=>{busy=v;},tick:()=>tick?.(),hasTimer:()=>!!tick};
}

test('rally request decision: run, queue, never duplicate',()=>{
 assert.equal(rallyRequestDecision({}),'run');
 assert.equal(rallyRequestDecision({activeJob:'models'}),'queue');
 assert.equal(rallyRequestDecision({activeJob:'models',queued:true}),'already-queued');
 assert.equal(rallyRequestDecision({activeJob:'ball',rallyRunning:true}),'already-running');
 assert.match(jobLabel('models'),/modelli/);
 assert.match(jobLabel('person'),/persone/);
 assert.match(jobLabel('ball'),/palla/);
});

test('queued rally analysis really starts when the active job completes',()=>{
 const f=fakeQueue();
 assert.equal(f.queue.request({start:60,end:75,waitingFor:'models'}),true);
 assert.equal(f.queue.request({start:60,end:75,waitingFor:'models'}),false); // no duplicate
 f.tick();assert.equal(f.runs.length,0); // waiting is not running
 f.setBusy('person');f.tick(); // another job grabbed the slot: label follows
 assert.deepEqual(f.statuses.at(-1),['waiting','person']);
 assert.equal(f.runs.length,0);
 f.setBusy(null);f.tick(); // active job completed: queued analysis starts
 assert.equal(f.runs.length,1);
 assert.equal(f.runs[0].start,60);
 assert.equal(f.queue.pending(),null);
 assert.equal(f.hasTimer(),false);
});

test('queued rally analysis starts after cancellation or error releases busy, and can be cancelled while waiting',()=>{
 for(const outcome of ['cancelled','error']){
  const f=fakeQueue();
  f.queue.request({start:10,end:20,waitingFor:'ball'});
  f.tick();assert.equal(f.runs.length,0,outcome);
  f.setBusy(null); // cancelled/error job finally cleared the busy state
  f.tick();assert.equal(f.runs.length,1,outcome);
 }
 const f=fakeQueue();
 f.queue.request({start:10,end:20,waitingFor:'models'});
 assert.equal(f.queue.cancel(),true);
 f.setBusy(null);f.tick();
 assert.equal(f.runs.length,0);
 assert.deepEqual(f.statuses.at(-1),['cancelled','models']);
 const g=fakeQueue();
 g.queue.request({start:10,end:20,waitingFor:'models'});
 assert.equal(g.queue.drop(),true); // project changed
 g.setBusy(null);g.tick();
 assert.equal(g.runs.length,0);
});

const rallyReady=saved=>{
 saved.review_wizard.workflow.phase='rally';
 saved.ball={schema:'rallylab-ball/1',start:132,end:134,observed:6,estimated:1,net_touch:0,
  points:[132.1,132.4,132.7,133,133.3,133.6].map(t=>({t,x:.5,y:.5,estimated:false,net_touch:false,score:.9}))};
 saved.person_proposals={schema:'rallylab-person-proposals/1',
  frames:[132.1,132.4,132.7,133].map(t=>({t,people:[{id:'R1',bbox:[.45,.4,.55,.8]}]}))};
 saved.rally_review={start:132,end:134,contacts:[{id:'c1',t:132.4,start:132.15,end:132.65,team:'',jersey:null,
  athlete_id:null,action:'contact',action_status:'uncertain',contact_status:'uncertain',review_state:'proposed',
  source:'contact_proposal',score:.8,evidence:{ball:'observed',ball_score:.9,estimated_points_nearby:1,
  proximity_image:.02,trajectory_angle_deg:60,text:'Indizi osservati.'}}]};
 return saved;
};

test('home screen first, continue shows video/save/step, Home is non-destructive, rally completes to first touch',async()=>{
 const html=await readFile(new URL('../web/tracking.html',import.meta.url),'utf8');
 for(const label of ['Nuova analisi da video','Apri lavoro JSON','Continua l’ultimo lavoro','⌂ Home'])
  assert.ok(html.includes(label),label);
 const uiSource=await readFile(new URL('../web/tracking-workflow-ui.mjs',import.meta.url),'utf8');
 assert.ok(!uiSource.includes('Aspetto la fine dell’elaborazione in corso, poi'));
 assert.ok(!/\nrefreshModels\(\);\nasync function runJob/.test(uiSource)); // no elaboration before choice
 const storage=new Map();let ui=await workflowDOM(storage);
 try{
  let {$}=ui;
  assert.equal(ui.phase(),'home');
  assert.equal($('wfHomeScreen').hidden,false);
  assert.equal($('wfSource').hidden,true);
  assert.equal($('wfWorkspace').hidden,true);
  assert.equal($('wfHomeContinue').disabled,true);
  assert.match($('wfHomeContinueInfo').textContent,/Nessun lavoro salvato/);
  await $('wfHomeDemo').click();$('wfVideo').onloadedmetadata();$('wfVideo').onloadeddata();
  assert.equal(ui.phase(),'frame');
  $('wfNext').click();await new Promise(r=>setTimeout(r,20));$('wfNext').click();assert.equal(ui.phase(),'person');
  const saved=rallyReady(await ui.exported());
  $('wfImport').files=[{text:async()=>JSON.stringify(saved)}];await $('wfImport').onchange();$('wfVideo').onseeked();
  assert.equal(ui.phase(),'rally');
  // Home keeps everything; Continue names video, last save and step.
  $('wfHome').click();
  assert.equal(ui.phase(),'home');
  assert.match($('wfHomeContinueInfo').textContent,/Video: .+ultimo salvataggio: .+passo raggiunto: Scelta scambio/);
  assert.equal($('wfHomeContinue').disabled,false);
  await $('wfHomeContinue').click();
  assert.equal(ui.phase(),'rally');
  assert.equal(ui.saved().analysis.rally_review.contacts.length,1);
  $('wfAnalyzeRally').click();
  assert.equal(ui.phase(),'touches');
  assert.equal($('wfRallyJobStatus').dataset.state,'done');
  assert.match($('wfRallyJobStatus').textContent,/completata/);
  assert.match($('wfTouchQuestion').textContent,/contatto con la palla/);
  await new Promise(r=>setTimeout(r,700));
 }finally{ui.close();}
});

test('reopen JSON asks for the same video, keeps annotations, then rally analysis reaches first touch',async()=>{
 const storage=new Map();let ui=await workflowDOM(storage);
 try{
  let {$}=ui;
  await $('wfDemo').click();$('wfVideo').onloadedmetadata();$('wfVideo').onloadeddata();
  $('wfNext').click();await new Promise(r=>setTimeout(r,20));$('wfNext').click();
  const saved=rallyReady(await ui.exported());
  const file=Object.assign(new Blob(['personal-video-bytes']),{name:'personal.mp4'});
  saved.video_name='personal.mp4';saved.video_size=file.size;
  saved.ball.start=0;saved.ball.end=2;
  saved.ball.points=saved.ball.points.map((p,i)=>({...p,t:.1+i*.3}));
  saved.person_proposals.frames=saved.person_proposals.frames.map((f,i)=>({...f,t:.1+i*.4}));
  saved.rally_review={...saved.rally_review,start:0,end:2,
   contacts:[{...saved.rally_review.contacts[0],t:.4,start:.15,end:.65}]};
  $('wfImport').files=[{text:async()=>JSON.stringify(saved)}];await $('wfImport').onchange();
  assert.equal(ui.phase(),'video');
  assert.match($('wfMessage').textContent,/personal\.mp4/);
  assert.equal(ui.saved().analysis.rally_review.contacts.length,1); // annotations kept
  $('wfVideoFile').files=[file];$('wfVideoFile').onchange();
  $('wfVideo').onloadedmetadata();$('wfVideo').onseeked();
  assert.equal(ui.phase(),'rally');
  $('wfAnalyzeRally').click();
  assert.equal(ui.phase(),'touches');
  assert.equal($('wfRallyJobStatus').dataset.state,'done');
  await new Promise(r=>setTimeout(r,700));
 }finally{ui.close();}
});
