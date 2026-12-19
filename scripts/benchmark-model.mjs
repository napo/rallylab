import {readFile,mkdir,writeFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {performance} from 'node:perf_hooks';
import {inspectDataset} from './dataset.mjs';
import {initializeReview} from '../web/tracking.mjs';
import {evaluate} from '../web/athletes.mjs';
const [manifestPath,model,output]=process.argv.slice(2);
if(!manifestPath||!model||!output)throw Error('Usage: node scripts/benchmark-model.mjs DATASET.json MODEL.onnx NEW_OUTPUT_DIRECTORY');
const dataset=await inspectDataset(manifestPath);
if(dataset.manifest.groups.length!==1||dataset.manifest.groups[0].split!=='evaluation')throw Error('Benchmark one held-out recording at a time; training/validation forbidden here');
const g=dataset.manifest.groups[0],base=path.dirname(path.resolve(manifestPath)),reference=initializeReview(JSON.parse(await readFile(path.resolve(base,g.analysis))));
if(!Number.isFinite(g.source_offset)||reference.start<g.source_offset)throw Error('Explicit source clip offset required');
try{await stat(output);throw Error('Use a new output directory');}catch(e){if(e.code!=='ENOENT')throw e;}
await mkdir(output,{recursive:true});
const out=path.resolve(output,'detections.clip.json'),started=performance.now();
const {stderr}=await promisify(execFile)('cargo',['run','--locked','--manifest-path','engine/Cargo.toml','--',path.resolve(base,g.source_video),path.resolve(model),String(reference.start-g.source_offset),String(reference.end-g.source_offset),String(reference.fps),out],{maxBuffer:4*1024*1024});
const elapsed=(performance.now()-started)/1000,candidate=initializeReview(JSON.parse(await readFile(out)));
if(candidate.frames.length!==reference.frames.length||candidate.frames.some((f,i)=>Math.abs(f.t+g.source_offset-reference.frames[i].t)>.00001))throw Error('Candidate timestamp sampling differs from reference');
const comparison=structuredClone(reference);comparison.raw_frames=candidate.raw_frames.map(f=>({...f,t:f.t+g.source_offset}));
const report={schema:'rallylab-benchmark/1',dataset_manifest_sha256:dataset.manifest_sha256,reference_analysis_sha256:dataset.records[0].analysis_sha256,group:g.id,source_sha256:g.source_sha256,source_offset:g.source_offset,model:path.resolve(model),provenance:candidate.provenance,scope:'Inference on included resized/reencoded clip. Original full-video detections are a separate historical run.',elapsed_seconds_including_cargo_startup_and_model_loading:elapsed,person_counts:candidate.frames.map(f=>f.detections.filter(d=>d.class_id===0).length),evaluation:evaluate(comparison)};
await writeFile(path.resolve(output,'report.json'),JSON.stringify(report,null,2)+'\n');await writeFile(path.resolve(output,'engine.log'),stderr);console.log(JSON.stringify(report,null,2));
if(report.evaluation.reviewed_frames===0){console.error('Smoke test only: no complete reference, no accuracy or model ranking.');process.exitCode=2;}
