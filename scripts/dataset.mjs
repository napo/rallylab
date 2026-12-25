import {readFile,mkdir,writeFile,copyFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {initializeReview} from '../web/tracking.mjs';
import {ensureAthletes} from '../web/athletes.mjs';
import {reviewReport} from '../web/review-data.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
export async function inspectDataset(manifestPath){
 const bytes=await readFile(manifestPath),m=JSON.parse(bytes),base=path.dirname(path.resolve(manifestPath));
 if(m.schema!=='rallylab-dataset/1'||typeof m.version!=='string'||!m.version||!Array.isArray(m.groups)||!m.groups.length)throw Error('Invalid dataset manifest');
 const ids=new Set(),sources=new Map(),images=new Map(),recordings=new Set(),sessions=new Map(),records=[];
 for(const g of m.groups){
  if(typeof g.id!=='string'||!g.id||ids.has(g.id)||!['train','validation','evaluation'].includes(g.split)||!Array.isArray(g.frames)||!g.frames.length||!/^[a-f0-9]{64}$/.test(g.source_sha256))throw Error('Invalid or duplicate recording group');ids.add(g.id);
  if(typeof g.recording_id!=='string'||!g.recording_id||recordings.has(g.recording_id)||typeof g.capture_session!=='string'||!g.capture_session)throw Error('Whole recording identity and capture session required');recordings.add(g.recording_id);if(sessions.has(g.capture_session)&&sessions.get(g.capture_session)!==g.split)throw Error('Capture session crosses splits: nearly identical frames must stay together');sessions.set(g.capture_session,g.split);
  if(sources.has(g.source_sha256))throw Error('Recording/clip duplicated across groups; adjacent frames must stay together');sources.set(g.source_sha256,g.id);
  const source=await readFile(path.resolve(base,g.source_video));if(hash(source)!==g.source_sha256)throw Error('Source checksum mismatch: '+g.id);
  const analysisPath=path.resolve(base,g.analysis),analysisBytes=await readFile(analysisPath),a=initializeReview(JSON.parse(analysisBytes));ensureAthletes(a);
  const seen=new Set();for(const f of g.frames){
   if(!Number.isInteger(f.frame)||!a.frames[f.frame]||seen.has(f.frame)||Math.abs(a.frames[f.frame].t-f.t)>.00001||typeof f.image!=='string')throw Error('Invalid reference frame');seen.add(f.frame);
   const imagePath=path.resolve(base,f.image),image=await readFile(imagePath),digest=hash(image);if(digest!==f.sha256)throw Error('Image checksum mismatch: '+f.image);
   if(images.has(digest)&&images.get(digest)!==g.id)throw Error('Same image occurs in separate recording groups');images.set(digest,g.id);
   const reference=a.athletes.references.find(r=>r.frame===f.frame);records.push({group:g.id,split:g.split,frame:f.frame,t:f.t,imagePath,image_sha256:digest,reference:reference??null,complete:!!reference?.complete&&!reference.labels.some(l=>l.source==='manual_visual_draft'),review:reviewReport(a),provenance:structuredClone(a.provenance??null),analysis_sha256:hash(analysisBytes)});
  }
 }
 return {manifest:m,manifest_sha256:hash(bytes),records};
}
export async function exportTraining(manifestPath,destination){
 const dataset=await inspectDataset(manifestPath),records=dataset.records.filter(r=>r.split!=='evaluation');
 if(!records.some(r=>r.split==='train')||!records.some(r=>r.split==='validation'))throw Error('Need distinct train and validation recordings. Evaluation is never used for training or validation.');
 if(records.some(r=>!r.complete))throw Error('All train/validation frames must have twelve reviewed visibility states');
 const exported_files=[];const track=async relative=>exported_files.push({path:relative,sha256:hash(await readFile(path.join(dest,relative)))});
 const dest=path.resolve(destination);try{await stat(dest);throw Error('Destination exists; use a fresh directory');}catch(e){if(e.code!=='ENOENT')throw e;}
 await mkdir(dest,{recursive:true});
 for(const r of records){const split=r.split==='validation'?'val':'train';const key=`${r.group.replace(/[^a-zA-Z0-9_-]/g,'_')}-${r.frame}-${r.image_sha256.slice(0,12)}`;await mkdir(path.join(dest,'images',split),{recursive:true});await mkdir(path.join(dest,'labels',split),{recursive:true});await copyFile(r.imagePath,path.join(dest,'images',split,key+'.png'));const lines=r.reference.labels.filter(l=>l.visibility==='visible').map(l=>{const [x1,y1,x2,y2]=l.bbox;return `0 ${(x1+x2)/2} ${(y1+y2)/2} ${x2-x1} ${y2-y1}`;});await writeFile(path.join(dest,'labels',split,key+'.txt'),lines.join('\n')+'\n');await track(`images/${split}/${key}.png`);await track(`labels/${split}/${key}.txt`);}
 await writeFile(path.join(dest,'data.yaml'),`path: ${JSON.stringify(dest)}\ntrain: images/train\nval: images/val\nnames:\n  0: athlete\n`);
 await track('data.yaml');const snapshot={...dataset,records,held_out:dataset.records.filter(r=>r.split==='evaluation').map(r=>({group:r.group,frame:r.frame,image_sha256:r.image_sha256,analysis_sha256:r.analysis_sha256})),exported_files};await writeFile(path.join(dest,'snapshot.json'),JSON.stringify(snapshot,null,2)+'\n');return {destination:dest,train:records.filter(r=>r.split==='train').length,validation:records.filter(r=>r.split==='validation').length,evaluation_held_out:dataset.records.filter(r=>r.split==='evaluation').length};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [command,manifest,dest]=process.argv.slice(2);if(!manifest||!['check','export'].includes(command)||command==='export'&&!dest)throw Error('Usage: node scripts/dataset.mjs check MANIFEST | export MANIFEST NEW_DIRECTORY');
 if(command==='export')console.log(JSON.stringify(await exportTraining(manifest,dest),null,2));else{const d=await inspectDataset(manifest);console.log(JSON.stringify({version:d.manifest.version,manifest_sha256:d.manifest_sha256,frames:d.records.length,complete:d.records.filter(r=>r.complete).length,splits:Object.fromEntries(['train','validation','evaluation'].map(s=>[s,d.records.filter(r=>r.split===s).length]))},null,2));}
}
