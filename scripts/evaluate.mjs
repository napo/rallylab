import {readFile,writeFile} from 'node:fs/promises';
import {initializeReview} from '../web/tracking.mjs';
import {evaluate} from '../web/athletes.mjs';
const [reference,...candidates]=process.argv.slice(2);
if(!reference||!candidates.length)throw Error('Usage: node scripts/evaluate.mjs REVIEWED_REFERENCE.json CANDIDATE.json [CANDIDATE2.json ...]');
const a=initializeReview(JSON.parse(await readFile(reference,'utf8'))),results=[];
for(const path of candidates){const c=initializeReview(JSON.parse(await readFile(path,'utf8')));if(c.video_name!==a.video_name||c.video_size!==a.video_size||c.frames.length!==a.frames.length||c.frames.some((f,i)=>Math.abs(f.t-a.frames[i].t)>.00001))throw Error('Candidates must use the same video and sampled timestamps: '+path);
 const comparison=structuredClone(a);comparison.raw_frames=structuredClone(c.raw_frames);const result=evaluate(comparison);results.push({candidate:path,provenance:c.provenance??{model_sha256:c.model_sha256??null,engine_version:'unrecorded_legacy'},...result});}
console.log(JSON.stringify({reference,results},null,2));
if(results.some(r=>r.reviewed_frames===0)){console.error('No complete reviewed reference: no model ranking or accuracy can be inferred.');process.exitCode=2;}
