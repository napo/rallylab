// SPDX-License-Identifier: AGPL-3.0-or-later
// node scripts/review-export.mjs session.json --out output [--review reviewed.json] [--dvw --home near --set 1]
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const base=existsSync(resolve(root,'web/evidence.mjs'))?'web':'dist';
const {seedEvidence,validateEvidence,toCSV,countConfirmed}=await import(pathToFileURL(resolve(root,base,'evidence.mjs')));
const {exportEvidenceToDVW}=await import(pathToFileURL(resolve(root,base,'dvw-export.mjs')));
const args=process.argv.slice(2),file=args[0],option=name=>{const i=args.indexOf(name);return i>=0?args[i+1]:undefined};
try{
 if(!file||file.startsWith('--'))throw new Error('Usage: node scripts/review-export.mjs session.json --out directory [--review reviewed.json] [--dvw --home near --set 1]');
 const session=JSON.parse(readFileSync(file,'utf8')),meta=session.metadata;
 if(!meta||!Array.isArray(session.events))throw new Error('Expected a RallyLab session with metadata and events.');
 let review=session.evidence||null;
 if(option('--review')){const loaded=JSON.parse(readFileSync(option('--review'),'utf8'));review=loaded.evidence||loaded;}
 if(review&&(review.schema!=='rallylab-review/1'||review.source!==meta.source||review.source_interval?.[0]!==meta.sourceStart||review.source_interval?.[1]!==meta.sourceEnd))throw new Error('Review does not match the source video and selected interval.');
 const rows=validateEvidence(review?.rows||seedEvidence(session.events,meta),meta),out=resolve(option('--out')||'review-export');mkdirSync(out,{recursive:true});
 const saved={schema:'rallylab-review/1',source:meta.source,source_interval:[meta.sourceStart,meta.sourceEnd],rows,settings:review?.settings||{},history:review?.history||[]};
 writeFileSync(resolve(out,'rallylab-revisione.json'),JSON.stringify(saved,null,2));writeFileSync(resolve(out,'rallylab-evidenze.csv'),toCSV(rows,meta));writeFileSync(resolve(out,'riepilogo.json'),JSON.stringify(countConfirmed(rows),null,2));
 if(args.includes('--dvw')){const result=exportEvidenceToDVW(rows,meta,{...review?.settings,homeHalf:option('--home')||review?.settings?.homeHalf,setNumber:option('--set')||review?.settings?.setNumber});writeFileSync(resolve(out,'rallylab.dvw'),result.text);writeFileSync(resolve(out,'rallylab-dvw-manifest.json'),JSON.stringify(result.manifest,null,2));}
 process.stdout.write('Exported review to '+out+'\n');
}catch(err){process.stderr.write(err.message+'\n');process.exitCode=1;}
