import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {initializeReview} from '../web/tracking.mjs';
import {ensureAthletes,referenceFrame,annotate} from '../web/athletes.mjs';
const out='web/examples/reference';
await mkdir(out,{recursive:true});
// 60 fps source. Exact source frames at t=0, 1, 5/3 seconds, matching analysis indices 0,3,5.
execFileSync('ffmpeg',['-nostdin','-y','-v','error','-i','web/examples/clip-132-134.mp4','-vf','select=eq(n\\,0)+eq(n\\,60)+eq(n\\,100)','-fps_mode','vfr','-frames:v','3',`${out}/frame-%02d.png`]);
const a=initializeReview(JSON.parse(await readFile('web/examples/detections-132-134.json','utf8')));
ensureAthletes(a);
// Draft drawn from the three images, independently of detector boxes. Only the clearly
// identifiable rightmost player is linked across frames. No jersey or rotation inferred.
const boxes=[[781,229,814,332],[782,232,812,331],[790,234,825,327]];
for(const [j,i] of [0,3,5].entries()){
 referenceFrame(a,i);annotate(a,i,'near-1','visible',boxes[j].map((n,k)=>n/(k%2?540:960)),'manual_visual_draft');
}
a.corrections=a.corrections.map(c=>({...c,time:null}));
a.athletes.notes='Bozza parziale: near-1 è un identificatore temporaneo della giocatrice più a destra, non una posizione di rotazione verificata. Maglie e formazione da assegnare; altre undici identità non revisionate. Nessun riferimento completo e nessuna accuratezza globale misurata.';
await writeFile(`${out}/sample.json`,JSON.stringify(a,null,2)+'\n');
const digest=async path=>createHash('sha256').update(await readFile(path)).digest('hex');
const frames=[];
for(const [j,i] of [0,3,5].entries()){
 const image=`frame-0${j+1}.png`;frames.push({frame:i,t:a.frames[i].t,image,sha256:await digest(`${out}/${image}`)});
}
await writeFile(`${out}/dataset.json`,JSON.stringify({schema:'rallylab-dataset/1',version:'reference-1',description:'Partial draft; complete and independently review before evaluation.',separation:'Whole recording/session groups only, never individual adjacent frames.',groups:[{id:'compresso-recording',recording_id:'compresso',capture_session:'compresso-match-camera',split:'evaluation',source_video:'../clip-132-134.mp4',source_sha256:await digest('web/examples/clip-132-134.mp4'),source_offset:132,analysis:'sample.json',frames}]},null,2)+'\n');
console.log('Prepared three images and partial draft in '+out+'; no complete reference, no accuracy claim.');
