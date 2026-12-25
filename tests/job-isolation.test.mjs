import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createJobIsolation,createJobUiState} from '../web/job-isolation.mjs';

test('regression A/B: job started on A completes after B opens, B unchanged',()=>{
 const isolation=createJobIsolation();
 const projectA={video_name:'a.mp4',video_size:10,ball:null,people:[]};
 const projectB={video_name:'b.mp4',video_size:20,ball:null,people:[]};
 const beforeB=structuredClone(projectB);
 // Person and ball jobs both start on project A / its video.
 for(const kind of ['person','ball']){
  const job=isolation.begin(kind,projectA,{name:'a.mp4',size:10,offset:0});
  // User opens project B before A finishes: previous job invalidated.
  isolation.invalidate();
  let applied=false;
  const ok=isolation.apply(job,projectB,{name:'b.mp4',size:20,offset:0},()=>{
   applied=true;projectB.ball={points:[1]};projectB.people.push('late');
  });
  assert.equal(ok,false,kind);
  assert.equal(applied,false,kind);
  assert.deepEqual(projectB,beforeB,kind);
 }
});

test('same project but different video is stale; current job applies once',()=>{
 const isolation=createJobIsolation();
 const project={video_name:'a.mp4',video_size:10};
 const job=isolation.begin('ball',project,{name:'a.mp4',size:10,offset:0});
 assert.equal(isolation.isCurrent(job,project,{name:'other.mp4',size:10,offset:0}),false);
 assert.equal(isolation.isCurrent(job,project,{name:'a.mp4',size:10,offset:132}),false);
 let count=0;
 assert.equal(isolation.apply(job,project,{name:'a.mp4',size:10,offset:0},()=>count++),true);
 assert.equal(count,1);
 isolation.finish(job);
 assert.equal(isolation.isCurrent(job,project,{name:'a.mp4',size:10,offset:0}),false);
});

test('wizard wires isolation into person, ball and project change',async()=>{
 const ui=await readFile(new URL('../web/tracking-workflow-ui.mjs',import.meta.url),'utf8');
 assert.match(ui,/createJobIsolation/);
 assert.match(ui,/function invalidateJobs\(\)/);
 assert.match(ui,/jobIsolation\.begin\(kind,analysis,currentVideo\(\)\)/);
 assert.match(ui,/jobIsolation\.begin\('ball',analysis,currentVideo\(\)\)/);
 assert.match(ui,/jobIsolation\.apply\(job,analysis,currentVideo\(\),\(\)=>apply\(out\)\)/);
 assert.match(ui,/if\(!jobCurrent\(job\)\)return; \/\/ late result from another project\/video: ignore/);
 assert.match(ui,/const invalidated=jobUi\.invalidate\(\);/);
 assert.match(ui,/jobUi\.begin\(jobIsolation\.begin\(kind,analysis,currentVideo\(\)\)\)/);
 assert.match(ui,/jobUi\.begin\(jobIsolation\.begin\('ball',analysis,currentVideo\(\)\)\)/);
 assert.equal((ui.match(/jobUi\.finish\(job\)/g)||[]).length,2,'finally persona e palla identity-guarded');
});

test('regression A/B UI: invalidate restores controls, old finally cannot disturb new job',()=>{
 const runPerson={disabled:false},runBall={disabled:false};
 const cancel={hidden:true},cancel2={hidden:true},feedbackCancel={hidden:true};
 const feedback={visible:false};
 const statuses=[];
 const ui=createJobUiState({
  runButtons:[runPerson,runBall],
  cancelButtons:[cancel,cancel2,feedbackCancel],
  hideFeedback:()=>{feedback.visible=false;},
  resetStatus:kind=>statuses.push(kind),
 });
 const isolation=createJobIsolation();
 const projectA={video_name:'a.mp4',video_size:10};
 const projectB={video_name:'b.mp4',video_size:20};

 // Job A (ball) running: buttons disabled, Annulla visible, feedback on.
 const jobA=ui.begin(isolation.begin('ball',projectA,{name:'a.mp4',size:10,offset:0}));
 feedback.visible=true;
 assert.equal(runPerson.disabled,true);assert.equal(runBall.disabled,true);
 assert.equal(cancel.hidden,false);assert.equal(cancel2.hidden,false);assert.equal(feedbackCancel.hidden,false);

 // Project B opens before A finishes: invalidate restores everything.
 isolation.invalidate();
 assert.equal(ui.invalidate(),jobA);
 assert.equal(runPerson.disabled,false,'pulsanti nuovamente utilizzabili');
 assert.equal(runBall.disabled,false,'pulsanti nuovamente utilizzabili');
 assert.equal(cancel.hidden,true,'Annulla nascosto');
 assert.equal(cancel2.hidden,true,'Annulla nascosto');
 assert.equal(feedbackCancel.hidden,true,'Annulla feedback nascosto');
 assert.equal(feedback.visible,false,'feedback attivo rimosso');
 assert.deepEqual(statuses,['ball'],'stato passo ripristinato, feedback coerente');

 // New job B starts immediately; late finally of A must not interfere.
 const jobB=ui.begin(isolation.begin('ball',projectB,{name:'b.mp4',size:20,offset:0}));
 feedback.visible=true;
 assert.equal(ui.finish(jobA),false,'finally vecchio job ignorato');
 assert.equal(runPerson.disabled,true,'nuovo job: pulsanti restano disabilitati');
 assert.equal(runBall.disabled,true);
 assert.equal(cancel.hidden,false,'nuovo job: Annulla resta visibile');
 assert.equal(feedbackCancel.hidden,false);
 assert.equal(feedback.visible,true,'nuovo job: feedback resta');
 assert.deepEqual(statuses,['ball'],'nessun reset dal vecchio job');

 // B finishes normally: controls restored, terminal feedback stays.
 assert.equal(ui.finish(jobB),true);
 assert.equal(runPerson.disabled,false);assert.equal(runBall.disabled,false);
 assert.equal(cancel.hidden,true);assert.equal(cancel2.hidden,true);assert.equal(feedbackCancel.hidden,true);
 assert.equal(feedback.visible,true,'feedback terminale coerente resta visibile');
});
