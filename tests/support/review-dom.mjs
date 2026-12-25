// A handler/canvas-call harness. It does not claim browser layout or video decoding.
import {readFile} from 'node:fs/promises';
let counter=0;
export const text=el=>[el.textContent??'',...el.children.map(text)].join(' ');
export const buttons=el=>el.children.flatMap(c=>[...(c.tagName==='button'?[c]:[]),...buttons(c)]);
export async function reviewDOM(storage=new Map()){
 const elements=new Map();let exported;
 class Element{
  constructor(tag='div',id=''){Object.assign(this,{tagName:tag,id,children:[],style:{},dataset:{},value:'',checked:['labels','referenceOverlay','detectionsOverlay'].includes(id),files:[],clientWidth:960,clientHeight:540,videoWidth:960,videoHeight:540,currentTime:0,readyState:2,width:640,height:360,drawCalls:[]});const classes=new Set();this.classList={toggle:name=>{if(classes.has(name)){classes.delete(name);return false;}classes.add(name);return true;}};}
  append(...children){for(const c of children){this.children.push(c);if(c.id)elements.set(c.id,c);}if(this.tagName==='select'&&this.value===''&&this.children.length)this.value=this.children[0].value;}
  replaceChildren(...children){this.children=[];this.append(...children);}
  setAttribute(name,value){this[name]=value;}
  pause(){}
  focus(){}
  scrollIntoView(){}
  getBoundingClientRect(){return {left:0,top:0,width:960,height:540};}
  setPointerCapture(){}
  getContext(){return new Proxy({drawImage:(...args)=>this.drawCalls.push(args),measureText:t=>({width:t.length*8}),getImageData:()=>({data:Uint8ClampedArray.from({length:576},(_,i)=>[60,90,160,255][i%4])})},{get:(target,key)=>target[key]??(()=>{})});}
  click(){if(this.tagName==='a')exported=this.href;else if(!this.disabled)return this.onclick?.();}
 }
 const html=await readFile(new URL('../../web/tracking-legacy.html',import.meta.url),'utf8');for(const m of html.matchAll(/<([\w]+)[^>]*\bid="([^"]+)"[^>]*>/g)){const el=new Element(m[1],m[2]);for(const prop of ['width','height']){const v=m[0].match(new RegExp(prop+'="(\\d+)"'));if(v)el[prop]=Number(v[1]);}elements.set(m[2],el);}
 const prior={document:globalThis.document,window:globalThis.window,ResizeObserver:globalThis.ResizeObserver,fetch:globalThis.fetch};const nativeFetch=prior.fetch;
 globalThis.document={getElementById:id=>{if(!elements.has(id))throw Error('Missing element '+id);return elements.get(id);},createElement:tag=>new Element(tag)};
 globalThis.window={localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)}};globalThis.ResizeObserver=class{observe(){}};
 globalThis.fetch=async url=>typeof url==='string'&&url.startsWith('examples/')?new Response(await readFile(new URL('../../web/'+url,import.meta.url))):nativeFetch(url);
 await import(`../../web/tracking-ui.mjs?wizard-dom-${counter++}`);
 return {$:id=>elements.get(id),storage,saved:()=>JSON.parse(storage.get('rallylab-athlete-review-v1')),exported:async()=>{await elements.get('wizardExport').click();return (await nativeFetch(exported)).json();},close:()=>Object.assign(globalThis,prior)};
}
