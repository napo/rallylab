import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {inspectDataset,exportTraining} from '../scripts/dataset.mjs';
import {initializeReview} from '../web/tracking.mjs';
import {ensureAthletes,annotate,completeReference} from '../web/athletes.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
test('bundled evaluation sample hashes are correct and cannot be exported as training data',async()=>{const p=fileURLToPath(new URL('../web/examples/reference/dataset.json',import.meta.url)),d=await inspectDataset(p);assert.equal(d.records.length,3);assert.equal(d.records.filter(r=>r.complete).length,0);await assert.rejects(exportTraining(p,path.join(tmpdir(),'must-not-create-rallylab')),/distinct train and validation/);});
test('dataset guards against cross-split source leakage and exports only reviewed training groups',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'rallylab-dataset-')),groups=[];
 for(const [j,split] of ['train','validation','evaluation'].entries()){
  const source=Buffer.from('fixture source '+j),image=await readFile(new URL('../web/examples/reference/frame-01.png',import.meta.url));
  // Use real PNG bytes with an ancillary trailer to make the tiny test fixtures distinct.
  const bytes=Buffer.concat([image,Buffer.from(String(j))]);
  await writeFile(path.join(dir,`source-${j}`),source);await writeFile(path.join(dir,`image-${j}.png`),bytes);
  const a=initializeReview({schema:'rallylab-detections/1',video_name:'fixture',video_size:1,start:0,end:1,fps:3,frames:[{t:0,detections:[]}]});ensureAthletes(a);for(const p of a.athletes.players)annotate(a,0,p.id,'out_of_frame');annotate(a,0,'near-1','visible',[.1,.2,.3,.6]);completeReference(a,0);await writeFile(path.join(dir,`review-${j}.json`),JSON.stringify(a));
  groups.push({id:`recording-${j}`,recording_id:`recording-${j}`,capture_session:`session-${j}`,split,source_video:`source-${j}`,source_sha256:hash(source),analysis:`review-${j}.json`,frames:[{frame:0,t:0,image:`image-${j}.png`,sha256:hash(bytes)}]});
 }
 const manifest=path.join(dir,'dataset.json'),data={schema:'rallylab-dataset/1',version:'test',groups};await writeFile(manifest,JSON.stringify(data));const dest=path.join(dir,'export');const result=await exportTraining(manifest,dest);assert.deepEqual([result.train,result.validation,result.evaluation_held_out],[1,1,1]);const snapshot=JSON.parse(await readFile(path.join(dest,'snapshot.json')));assert.equal(snapshot.exported_files.length,5);assert.ok(snapshot.records.every(r=>r.split!=='evaluation'));assert.ok(snapshot.records.every(r=>r.review.schema==='rallylab-workflow-report/1'));assert.ok(snapshot.records.every(r=>r.review.initial_lineup.length===12));assert.equal(snapshot.held_out.length,1);const yaml=await readFile(path.join(dest,'data.yaml'),'utf8');assert.ok(!yaml.includes('evaluation'));await assert.rejects(exportTraining(manifest,dest),/Destination exists/);
 data.groups[1].capture_session=data.groups[0].capture_session;await writeFile(manifest,JSON.stringify(data));await assert.rejects(inspectDataset(manifest),/Capture session crosses splits/);data.groups[1].capture_session='session-1';data.groups[1].source_sha256=data.groups[0].source_sha256;await writeFile(manifest,JSON.stringify(data));await assert.rejects(inspectDataset(manifest),/duplicated across groups/);
});
