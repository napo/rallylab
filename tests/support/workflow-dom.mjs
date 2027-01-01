// DOM event/canvas harness; does not claim real browser layout or video decoding.
import {readFile} from 'node:fs/promises';
let counter=0;
export async function workflowDOM(storage=new Map()){
 const elements=new Map();let exported;
 class Element{
  constructor(tag='div',id=''){Object.assign(this,{tagName:tag,id,children:[],style:{},dataset:{},value:'',checked:false,files:[],clientWidth:960,clientHeight:540,videoWidth:960,videoHeight:540,duration:2,_currentTime:0,readyState:2,seeking:false,width:960,height:540,drawCalls:[],paintCalls:[],paused:true,listeners:new Map(),_classes:new Set()});this.classList={toggle:(name,force)=>{const on=force===undefined?!this._classes.has(name):!!force;on?this._classes.add(name):this._classes.delete(name);return on;},contains:name=>this._classes.has(name),add:name=>this._classes.add(name),remove:name=>this._classes.delete(name)};}
  append(...children){for(const c of children){c.parentElement?.children.splice(c.parentElement.children.indexOf(c),1);c.parentElement=this;this.children.push(c);if(c.id)elements.set(c.id,c);}if(this.tagName==='select'&&this.value===''&&this.children.length)this.value=this.children[0].value;}
  insertBefore(child,before){child.parentElement?.children.splice(child.parentElement.children.indexOf(child),1);child.parentElement=this;const at=before?this.children.indexOf(before):-1;if(at<0)this.children.push(child);else this.children.splice(at,0,child);if(child.id)elements.set(child.id,child);return child;}
  get currentTime(){return this._currentTime;}
  set currentTime(value){this._currentTime=value;this.dispatchEvent({type:'seeked'});}
  get firstChild(){return this.children[0]??null;}
  replaceChildren(...children){this.children=[];this.append(...children);}
  setAttribute(name,value){this[name]=value;} removeAttribute(name){delete this[name];}
  pause(){this.paused=true;}
  addEventListener(type,fn,opts){if(!this.listeners.has(type))this.listeners.set(type,new Set());this.listeners.get(type).add(fn);if(opts?.once){const wrap=ev=>{this.removeEventListener(type,wrap);fn(ev);};this.listeners.get(type).delete(fn);this.listeners.get(type).add(wrap);}}
  removeEventListener(type,fn){this.listeners.get(type)?.delete(fn);}
  dispatchEvent(event){const type=typeof event==='string'?event:event.type;for(const fn of [...(this.listeners.get(type)??[])])fn(event);const handler=this['on'+type];if(typeof handler==='function')handler(event);return true;}
  load(){this.dispatchEvent({type:'loadedmetadata'});}
  play(){this.paused=false;return Promise.resolve();}
  focus(){}
  setPointerCapture(){}
  getBoundingClientRect(){return {left:0,top:0,width:960,height:540};}
  getContext(){return new Proxy({drawImage:(...args)=>this.drawCalls.push(args),measureText:text=>({width:String(text).length*7}),getImageData:(x,y,width=this.width,height=this.height)=>({width,height,data:Uint8ClampedArray.from({length:width*height*4},(_,i)=>[70,140,200,255][i%4])})},{get:(target,key)=>target[key]??((...args)=>this.paintCalls.push({method:key,args}))});}
  click(){if(this.tagName==='a')exported=this.href;else if(!this.disabled)return this.onclick?.();}
 }
 const html=await readFile(new URL('../../web/index.html',import.meta.url),'utf8');for(const m of html.matchAll(/<([\w]+)[^>]*\bid="([^"]+)"[^>]*>/g)){const el=new Element(m[1],m[2]);for(const prop of ['width','height']){const value=m[0].match(new RegExp(prop+'="(\\d+)"'));if(value)el[prop]=Number(value[1]);}elements.set(m[2],el);}
 const prior={document:globalThis.document,window:globalThis.window,ResizeObserver:globalThis.ResizeObserver,fetch:globalThis.fetch},nativeFetch=prior.fetch;
 globalThis.document={getElementById:id=>{if(!elements.has(id))throw Error('Missing element '+id);return elements.get(id);},createElement:tag=>new Element(tag),createTextNode:text=>({textContent:String(text),children:[]})};
 globalThis.window={localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)}};globalThis.ResizeObserver=class{observe(){}};
 globalThis.fetch=async url=>typeof url==='string'&&url.startsWith('examples/')?new Response(await readFile(new URL('../../web/'+url,import.meta.url))):nativeFetch(url);
 await import(`../../web/tracking-workflow-ui.mjs?workflow-test-${counter++}`);
 const $=id=>elements.get(id),saved=()=>JSON.parse(storage.get('rallylab-tracking-workflow-v1'));
 const event=(x,y)=>({clientX:x,clientY:y,pointerId:1,button:0,preventDefault(){},stopPropagation(){}});
 const mapEvent=world=>{
  const m=$('wfMap'),state=saved().analysis.review_wizard.workflow,v=['person','identity','map'].includes(state.phase)&&state.mapView?.person===state.selected&&state.mapView?.time===state.time?state.mapView:{zoom:1,cx:.5,cy:.5};
  const base=Math.min((m.width-32)/15,(m.height-32)/24),z=v.zoom,size=1/z,scale=base*z;
  const x=(m.width-15*base)/2+((world[0]+3)/15-(v.cx-size/2))*15*scale,y=(m.height-24*base)/2+((21-world[1])/24-(v.cy-size/2))*24*scale;
  const css=Math.min(960/m.width,540/m.height),left=(960-m.width*css)/2,top=(540-m.height*css)/2;return event(left+x*css,top+y*css);
 };
 return {$,storage,saved,phase:()=>$('workflowRoot').dataset.step,
  photoClick(point){const view=saved().analysis.review_wizard.workflow,c=view.camera,z=c.zoom??1,size=1/z,cx=Math.max(size/2,Math.min(1-size/2,c.cx)),cy=Math.max(size/2,Math.min(1-size/2,c.cy));const x=(point[0]-(cx-size/2))/size*960,y=(point[1]-(cy-size/2))/size*540;$('wfPhoto').onpointerdown(event(x,y));$('wfPhoto').onpointerup(event(x,y));},
  mapEvent(world){return mapEvent(world);},
  mapClick(world){const m=$('wfMap'),e=mapEvent(world);m.onpointerdown(e);m.onpointerup(e);m.onclick(e);},
  exported:async()=>{await $('wfExport').click();return (await nativeFetch(exported)).json();},
  close:()=>Object.assign(globalThis,prior)};
}
