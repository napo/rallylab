// DOM handler integration harness, not a browser/codec or native-dialog test.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('tracking page opens sample, annotates, binds, tracks and exports/reimports without losing originals',async()=>{
 const elements=new Map();let exported;
 class Element {
  constructor(tag='div',id=''){this.tagName=tag;this.id=id;this.children=[];this.style={};this.dataset={};this.value='';this.checked=['labels','referenceOverlay','detectionsOverlay'].includes(id);this.files=[];this.clientWidth=960;this.clientHeight=540;this.videoWidth=960;this.videoHeight=540;this.currentTime=0;this.readyState=2;this.width=640;this.height=360;this.classList={toggle:()=>true};}
  setAttribute(name,value){this[name]=value;}
  append(...children){for(const c of children){this.children.push(c);if(c.id)elements.set(c.id,c);}if(this.tagName==='select'&&this.value===''&&this.children.length)this.value=this.children[0].value;}
  replaceChildren(...children){this.children=[];this.append(...children);}
  pause(){}
  getContext(){return new Proxy({measureText:t=>({width:t.length*8})},{get:(target,key)=>target[key]??(()=>{})});}
  getBoundingClientRect(){return {left:0,top:0,width:960,height:540};}
  setPointerCapture(){}
  click(){if(this.tagName==='a')exported=this.href;else this.onclick?.();}
 }
 const html=await readFile(new URL('../web/tracking-legacy.html',import.meta.url),'utf8');for(const m of html.matchAll(/<([\w]+)[^>]*\bid="([^"]+)"/g))elements.set(m[2],new Element(m[1],m[2]));
 const prior={document:globalThis.document,window:globalThis.window,ResizeObserver:globalThis.ResizeObserver,fetch:globalThis.fetch};
 globalThis.document={getElementById:id=>{if(!elements.has(id))throw Error('Missing element '+id);return elements.get(id);},createElement:tag=>new Element(tag)};globalThis.window={};globalThis.ResizeObserver=class{observe(){}};
 const nativeFetch=prior.fetch;globalThis.fetch=async url=>typeof url==='string'&&url.startsWith('examples/')?new Response(await readFile(new URL('../web/'+url,import.meta.url))):nativeFetch(url);
 try{
  await import('../web/tracking-ui.mjs?handler-integration');const $=id=>elements.get(id);
  assert.equal($('run').disabled,true);assert.match($('analysisMode').textContent,/versione web/);assert.equal($('add').disabled,true);assert.equal($('export').disabled,true);
  await $('openSample').onclick();assert.match($('status').textContent,/Bozza parziale/);assert.equal($('add').disabled,false);assert.equal($('export').disabled,false);assert.equal($('previous').disabled,true);assert.equal($('bindAthlete').disabled,true);assert.equal($('athleteStates').children.length,12);assert.equal($('roster').children.length,2);
  $('video').currentTime=2;$('video').ontimeupdate();assert.equal($('add').disabled,true);assert.equal($('next').disabled,false);assert.equal($('timeline').disabled,false);$('next').onclick();assert.equal($('video').currentTime,0);
  $('evaluate').onclick();assert.equal(JSON.parse($('metrics').textContent).reviewed_frames,0);assert.match($('metricsSummary').textContent,/Non ci sono ancora immagini controllate/);
  $('rows').children[0].onclick();assert.equal($('bindAthlete').disabled,false);$('bindAthlete').onclick();assert.match($('status').textContent,/Collegamento confermato/);
  $('trackAthletes').onclick();$('next').onclick();assert.match($('frameInfo').textContent,/2\/6/);
  $('visibility').value='occluded';$('saveVisibility').onclick();
  $('add').onclick();$('overlay').onpointerdown({clientX:200,clientY:200,pointerId:1});$('overlay').onpointerup({clientX:250,clientY:350});
  $('export').onclick();assert.ok(exported?.startsWith('blob:'));const saved=await (await nativeFetch(exported)).json();assert.equal(saved.athletes.players.length,12);assert.equal(saved.athletes.references.find(r=>r.frame===1).labels.find(l=>l.athlete_id==='near-1').visibility,'occluded');assert.equal(saved.frames[1].detections.length,saved.raw_frames[1].detections.length+1);
  $('import').files=[{text:async()=>JSON.stringify(saved)}];await $('import').onchange();assert.match($('status').textContent,/Risultati caricati/);assert.ok(Math.abs($('video').currentTime-1/3)<1e-10);
  $('next').onclick();$('export').onclick();const reopened=await (await nativeFetch(exported)).json();assert.deepEqual(reopened.athletes,saved.athletes);assert.deepEqual(reopened.raw_frames,saved.raw_frames);
  globalThis.window.__TAURI__={};await import('../web/tracking-ui.mjs?desktop-guidance');assert.equal($('run').disabled,false);assert.match($('analysisMode').textContent,/app desktop/);assert.equal($('run').textContent,'Analizza lo scambio');
 }finally{Object.assign(globalThis,prior);}
});
