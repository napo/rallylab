import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createJobIsolation} from '../web/job-isolation.mjs';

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
});
