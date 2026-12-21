import {readFile,mkdir,writeFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {createHash} from 'node:crypto';
import {cachedInference,inferenceKey} from './inference-cache.mjs';
import {performance} from 'node:perf_hooks';
import {inspectDataset} from './dataset.mjs';
import {initializeReview} from '../web/tracking.mjs';
import {evaluate} from '../web/athletes.mjs';
const [manifestPath,model,output,cacheDirectory]=process.argv.slice(2);
if(!manifestPath||!model||!output)throw Error('Usage: node scripts/benchmark-model.mjs DATASET.json MODEL.onnx NEW_OUTPUT_DIRECTORY [INFERENCE_CACHE_DIRECTORY]');
const dataset=await inspectDataset(manifestPath);
if(dataset.manifest.groups.length!==1||dataset.manifest.groups[0].split!=='evaluation')throw Error('Benchmark one held-out recording at a time; training/validation forbidden here');
const g=dataset.manifest.groups[0],base=path.dirname(path.resolve(manifestPath)),reference=initializeReview(JSON.parse(await readFile(path.resolve(base,g.analysis))));
if(!Number.isFinite(g.source_offset)||reference.start<g.source_offset)throw Error('Explicit source clip offset required');
try{await stat(output);throw Error('Use a new output directory');}catch(e){if(e.code!=='ENOENT')throw e;}
await mkdir(output,{recursive:true});
const out=path.resolve(output,'detections.clip.json'),started=performance.now();
const execute=promisify(execFile);
let cacheHit=false,inferenceSeconds=null,stderr='',candidate;
async function calculate(){
 const began=performance.now();
 const run=await execute('cargo',['run','--locked','--manifest-path','engine/Cargo.toml','--',path.resolve(base,g.source_video),path.resolve(model),String(reference.start-g.source_offset),String(reference.end-g.source_offset),String(reference.fps),out],{maxBuffer:4*1024*1024});
 return {analysis:JSON.parse(await readFile(out)),stderr:run.stderr,elapsed_seconds_including_cargo_startup_and_model_loading:(performance.now()-began)/1000};
}
if(cacheDirectory){
 const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
 const {readdir}=await import('node:fs/promises');
 async function sourceFiles(dir){const entries=await readdir(dir,{withFileTypes:true}),files=[];for(const e of entries){const p=path.join(dir,e.name);if(e.isDirectory())files.push(...await sourceFiles(p));else if(e.isFile())files.push(p);}return files.sort();}
 const files=['engine/Cargo.toml','engine/Cargo.lock',...await sourceFiles('engine/src')];
 const engine=[];for(const file of files)engine.push([file,hash(await readFile(file))]);
 const version=async bin=>(await execute(bin,[bin==='rustc'?'--version':'-version'])).stdout.trim();
 const key=inferenceKey({schema:'rallylab-benchmark-input/1',source_sha256:g.source_sha256,model_sha256:hash(await readFile(model)),manifest_sha256:hash(await readFile(path.join(path.dirname(model),'manifest.json'))),engine,platform:process.platform,arch:process.arch,rustc:await version('rustc'),ffmpeg:await version('ffmpeg'),start:reference.start-g.source_offset,end:reference.end-g.source_offset,fps:reference.fps,confidence:0.3});
 const cached=await cachedInference(path.resolve(cacheDirectory),key,calculate);cacheHit=cached.hit;candidate=initializeReview(structuredClone(cached.result.analysis));stderr=cached.result.stderr;inferenceSeconds=cached.result.elapsed_seconds_including_cargo_startup_and_model_loading;
 if(cacheHit)await writeFile(out,JSON.stringify(candidate,null,2)+'\n');
}else{const computed=await calculate();candidate=initializeReview(computed.analysis);stderr=computed.stderr;inferenceSeconds=computed.elapsed_seconds_including_cargo_startup_and_model_loading;}
const elapsed=(performance.now()-started)/1000;
if(candidate.frames.length!==reference.frames.length||candidate.frames.some((f,i)=>Math.abs(f.t+g.source_offset-reference.frames[i].t)>.00001))throw Error('Candidate timestamp sampling differs from reference');
const comparison=structuredClone(reference);comparison.raw_frames=candidate.raw_frames.map(f=>({...f,t:f.t+g.source_offset}));
const report={schema:'rallylab-benchmark/1',dataset_manifest_sha256:dataset.manifest_sha256,reference_analysis_sha256:dataset.records[0].analysis_sha256,group:g.id,source_sha256:g.source_sha256,source_offset:g.source_offset,model:path.resolve(model),provenance:candidate.provenance,cache:{enabled:!!cacheDirectory,hit:cacheHit},inference_seconds_including_cargo_startup_and_model_loading:inferenceSeconds,scope:'Inference on included resized/reencoded clip. Original full-video detections are a separate historical run.',elapsed_seconds_including_cargo_startup_and_model_loading:inferenceSeconds,request_elapsed_seconds:elapsed,person_counts:candidate.frames.map(f=>f.detections.filter(d=>d.class_id===0).length),evaluation:evaluate(comparison)};
await writeFile(path.resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');await writeFile(path.resolve(output,'engine.log'),stderr);console.log(JSON.stringify(report,null,2));
if(report.evaluation.reviewed_frames===0){console.error('Smoke test only: no complete reference, no accuracy or model ranking.');process.exitCode=2;}
