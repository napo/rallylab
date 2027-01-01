import assert from 'node:assert/strict';
import {once} from 'node:events';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createStaticServer} from './serve.mjs';

// Real HTTP requests against a subpath-mounted static tree, without executing a browser.
export async function checkPages(root='dist'){
 const server=createStaticServer({root:path.resolve(root),basePath:'/rallylab/'});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const origin=`http://127.0.0.1:${server.address().port}`,base=origin+'/rallylab/';
 const queue=['','index.html','tracking.html','replay.html','examples/reference/dataset.json'].map(p=>new URL(p,base).href),seen=new Set();
 let modules=0,videos=0,json=0,rootHtml='',trackingHtml='';
 function enqueue(value,relativeTo){
  if(!value||value.startsWith('#')||/^(?:https?:|data:|blob:|mailto:)/.test(value))return;
  const url=new URL(value,relativeTo);
  assert.ok(url.href.startsWith(base),`Asset escapes /rallylab/: ${value} from ${relativeTo}`);
  if(!seen.has(url.href))queue.push(url.href);
 }
 try{
  while(queue.length){const url=queue.shift();if(seen.has(url))continue;seen.add(url);const p=new URL(url).pathname;
   const response=await fetch(url,{headers:p.endsWith('.mp4')?{Range:'bytes=0-31'}:{}});
   assert.equal(response.status,p.endsWith('.mp4')?206:200,`Missing ${url}`);
   if(p.endsWith('.mp4')){videos++;assert.match(response.headers.get('content-type'),/^video\/mp4/);assert.match(response.headers.get('content-range'),/^bytes 0-31\/\d+$/);const bytes=Buffer.from(await response.arrayBuffer());assert.equal(bytes.length,32);assert.equal(bytes.toString('ascii',4,8),'ftyp');continue;}
   const type=response.headers.get('content-type');
   if(p.endsWith('.png')){assert.match(type,/^image\/png/);await response.arrayBuffer();continue;}
   const text=await response.text();
   if(p.endsWith('.html')||p==='/rallylab/'){assert.match(type,/^text\/html/);if(p==='/rallylab/')rootHtml=text;if(p.endsWith('/tracking.html'))trackingHtml=text;for(const m of text.matchAll(/\b(?:src|href)=["']([^"']+)["']/g))enqueue(m[1],url);}
   if(/\.(mjs|js)$/.test(p)){
    modules++;assert.match(type,/^(text|application)\/javascript/);
    for(const m of text.matchAll(/(?:\bfrom\s+|\bimport\s+|\bimport\(\s*)["']([^"']+)["']/g))enqueue(m[1],url);
    for(const m of text.matchAll(/\bfetch\(\s*["']([^"']+)["']/g))enqueue(m[1],base);
    for(const m of text.matchAll(/["']((?:examples|media)\/[^"']+\.(?:mp4|json))["']/g))enqueue(m[1],base);
   }
   if(p.endsWith('.json')){json++;const data=JSON.parse(text);if(p.endsWith('detections-132-134.json')){assert.equal(data.schema,'rallylab-detections/1');assert.equal(data.frames.length,6);}if(data.schema==='rallylab-dataset/1')for(const g of data.groups){enqueue(g.analysis,url);enqueue(g.source_video,url);for(const f of g.frames)enqueue(f.image,url);}}
  }
  assert.ok(modules>=10);assert.equal(videos,7,'Six replay segments plus tracking clip must remain accessible');assert.ok(json>=3);
  // Real entry check: the app root under /rallylab/ is the Home screen
  // itself, not the old landing; tracking.html only redirects to ./.
  for(const label of ['Nuova analisi da video','Apri lavoro JSON','Continua l’ultimo lavoro','⌂ Home','id="wfBrand"'])
   assert.ok(rootHtml.includes(label),`Root entry missing ${label}`);
  assert.ok(!rootHtml.includes('Inizia il wizard'),'Root entry must not show the old landing');
  assert.match(trackingHtml,/location\.replace\('\.\/'/);
  assert.ok(!trackingHtml.includes('wfHomeScreen'),'tracking.html must not be a second entry');
  assert.equal((await fetch(origin+'/tracking.html')).status,404,'The test server must actually require /rallylab/');
  assert.equal((await fetch(origin+'/')).status,404,'The test server must actually require /rallylab/');
  return {prefix:'/rallylab/',entry:'root-home',pages:['','index.html','tracking.html','replay.html'],resources:seen.size,modules,videos,json,browser_playback_verified:false};
 }finally{await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(JSON.stringify(await checkPages(process.argv[2]||'dist'),null,2));
