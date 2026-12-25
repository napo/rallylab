import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initializeReview} from '../web/tracking.mjs';
import {athleteState} from '../web/athletes.mjs';
import {COURT_LAYOUT,ROTATION_ORDER,SAVE_KEY,cropRectangle,personPreview,videoTime,frameReady,personAt,classifyPerson,confirmPerson,markUnlocated,summary,proposals,applyLineup,readSaved} from '../web/review-wizard.mjs';
const sample=async()=>initializeReview(JSON.parse(await readFile(new URL('../web/examples/reference/sample.json',import.meta.url))));

test('demo crops use the opened video at clip time, include context and stay within the source',async()=>{
 const a=await sample();assert.equal(videoTime(a,0,132),0);assert.ok(Math.abs(videoTime(a,1,132)-1/3)<1e-10);
 const v={readyState:2,seeking:false,videoWidth:960,currentTime:0};assert.ok(frameReady(a,0,132,v,true));
 assert.equal(frameReady(a,0,132,{...v,currentTime:132},true),false);assert.equal(frameReady(a,0,132,{...v,seeking:true},true),false);assert.equal(frameReady(a,0,132,v,false),false);
 const c=cropRectangle([.2,.3,.4,.7],960,540);assert.ok(c.x<192&&c.y<162&&c.width>192&&c.height>216);
 const edge=cropRectangle([0,0,1,1],960,540);assert.deepEqual(edge,{x:0,y:0,width:960,height:540});
 const d=a.frames[0].detections[0];assert.equal(personAt(a,0,[(d.bbox[0]+d.bbox[2])/2,(d.bbox[1]+d.bbox[3])/2]).track_id,d.track_id);assert.equal(personAt(a,0,[0,0]),null);
});
test('lineup separates the player rotation path from the court layout, accepts unknown jerseys and records a libero',async()=>{
 const a=await sample(),draft=structuredClone(a.athletes.players);assert.deepEqual(COURT_LAYOUT,[4,3,2,5,6,1]);assert.deepEqual(ROTATION_ORDER,[1,6,5,4,3,2]);
 Object.assign(draft[0],{is_libero:true,jersey:7,starter_jersey:12});applyLineup(a,draft,2);
 assert.equal(a.athletes.set,2);assert.equal(a.athletes.players[0].starter_jersey,12);assert.equal(a.athletes.players[1].jersey,null);
 const duplicate=structuredClone(a.athletes.players);duplicate[1].jersey=7;assert.throws(()=>applyLineup(a,duplicate,2),/duplicata/);
});
test('color narrows teams but never allocates the last athlete or reports an invented confidence',async()=>{
 const a=await sample(),raw=structuredClone(a.raw_frames),refs=structuredClone(a.athletes.references);
 for(let i=0;i<5;i++)confirmPerson(a,0,a.frames[0].detections[i].track_id,`near-${i+1}`,[60,100,180]);
 const track=a.frames[0].detections[5].track_id;classifyPerson(a,0,track,'near');
 const candidates=proposals(a,0,track,[62,99,179]);assert.equal(candidates.length,6);assert.ok(candidates.every(c=>c.needs_confirmation&&!('confidence' in c)));
 assert.ok(candidates.some(c=>c.clues.some(s=>s.includes('Colore'))));assert.equal(athleteState(a,0,'near-6').status,'unknown');
 assert.deepEqual(a.raw_frames,raw);assert.deepEqual(a.athletes.references,refs);
});
test('tracking is a proposal until a human confirms it; unknown stops propagation without a made-up box',async()=>{
 const a=await sample();confirmPerson(a,0,1,'near-1',[80,100,180]);
 assert.equal(athleteState(a,0,'near-1').status,'observed');assert.equal(athleteState(a,1,'near-1').status,'proposed');
 const track=athleteState(a,1,'near-1').track_id;assert.ok(proposals(a,1,track).some(p=>p.clues.some(c=>c.includes('Continuità'))));
 markUnlocated(a,1,'near-1','nascosta');assert.equal(athleteState(a,1,'near-1').bbox,null);assert.equal(summary(a,1).find(p=>p.id==='near-1').reason,'nascosta');
 assert.equal(a.athletes.observations.find(o=>o.frame===1&&o.athlete_id==='near-1').source,'human');
});
test('outside-game classification and duplicate bindings do not silently relabel a confirmed athlete',async()=>{
 const a=await sample();classifyPerson(a,0,1,'outside');assert.deepEqual(proposals(a,0,1,[1,2,3]),[]);
 confirmPerson(a,0,2,'near-1');assert.throws(()=>confirmPerson(a,0,2,'far-1'),/già associata/);
 assert.throws(()=>classifyPerson(a,0,2,'far'),/già confermata/);assert.equal(summary(a,0).filter(p=>p.status==='observed').length,1);
});
test('saved review reopens without losing originals, references, corrections or provenance',async()=>{
 const a=await sample();a.provenance={...a.provenance,test_marker:'preserve'};confirmPerson(a,0,1,'near-1');
 const saved={schema:'rallylab-review-save/1',analysis:a,view:{step:4,frame:0,track:1},media:{kind:'demo',offset:132}};
 const storage={getItem:key=>key===SAVE_KEY?JSON.stringify(saved):null};const restored=readSaved(storage);
 assert.deepEqual(restored.analysis,a);assert.equal(restored.view.step,4);assert.equal(restored.media.offset,132);
 assert.throws(()=>readSaved({getItem:()=>JSON.stringify({...saved,view:{step:8,frame:0}})}),/Posizione/);
});


test('automatic photo framing keeps the full person visible even at the edge, with bounded zoom',()=>{
 for(const bbox of [[.42,.3,.5,.5],[0,.1,.06,.25],[.92,.8,1,1],[0,0,1,1],[.5,.5,.5001,.5001]]){
  const c=personPreview(bbox);assert.ok(c.zoom>=1&&c.zoom<=6);
  assert.ok(c.x>=0&&c.y>=0&&c.x+c.width<=1+1e-12&&c.y+c.height<=1+1e-12);
  assert.ok(c.x<=bbox[0]+1e-12&&c.y<=bbox[1]+1e-12);
  assert.ok(c.x+c.width>=bbox[2]-1e-12&&c.y+c.height>=bbox[3]-1e-12);
 }
});
