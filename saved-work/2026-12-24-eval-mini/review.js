'use strict'
const $=id=>document.getElementById(id), frames=data.frames, key='review-'+data.id
const names={draft:'Bozza',player:'Atleta',unknown:'ID ignota',other:'Staff / fuori',empty:'Vuoto',duplicate:'Doppione',unsure:'Incerto'}
const idOK=/^[A-Z0-9][A-Z0-9_-]{0,23}$/
let state={dataset:data.id,frames:frames.map(f=>({complete:false,items:f.candidates.map(c=>({box:c.box,state:'draft',id:''}))}))}
let index=0, selected=0, adding=false, hide=false, drag=null, area, stack=[]
const frame=()=>state.frames[index], item=()=>frame().items[selected]
const pending=x=>['draft','unsure'].includes(x.state)
const images=frames.map(f=>{let im=new Image();im.onload=()=>draw();im.onerror=()=>alert('Manca '+f.path);im.src=f.path;return im})
function validate(s){
 if(s.dataset!==data.id||s.frames.length!==frames.length)throw Error('Dataset diverso')
 s.frames.forEach((f,i)=>{
  if((f.source_frame!==undefined&&f.source_frame!==frames[i].source_frame)||typeof f.complete!=='boolean'||f.items.length<frames[i].candidates.length)throw Error('Fotogramma incompleto')
  const ids=new Set()
  for(const x of f.items){
   const [l,t,r,b]=x.box
   if(x.box.length!==4||!x.box.every(Number.isInteger)||l<0||t<0||r>1280||b>720||r-l<3||b-t<3||
      !Object.hasOwn(names,x.state)||(x.state==='player'?(!idOK.test(x.id)||ids.has(x.id)):x.id!=='')||
      (f.complete&&pending(x)))throw Error('Decisione non valida o codice duplicato')
   if(x.id)ids.add(x.id)
  }
 })
}
try{const saved=localStorage.getItem(key);if(saved){const s=JSON.parse(saved);validate(s);state=s;$('save').textContent='Ripristinato'}}catch{$('save').textContent='Ripristino non disponibile'}
function snapshot(){stack.push([structuredClone(state),index,selected]);if(stack.length>60)stack.shift()}
function persist(){
 try{localStorage.setItem(key,JSON.stringify(state));$('save').textContent='Salvato in locale'}
 catch{$('save').textContent='Esporta per salvare'}
}
function change(){frame().complete=false;persist();render()}
function go(i,j=0){index=i;selected=j;adding=hide=false;render()}
function sameArea(i){
 const [x,y,r,b]=item().box
 const distances=state.frames[i].items.map(({box:[l,t,u,v]})=>Math.hypot(x+r-l-u,y+b-t-v))
 go(i,distances.indexOf(Math.min(...distances)))
}
function box(ctx,coords,color,width=2){
 const [x,y,r,b]=coords
 ctx.strokeStyle=color;ctx.lineWidth=width;ctx.strokeRect(x,y,r-x,b-y)
 if(color==='#ffdf48'){ctx.fillStyle=color;for(const u of [x,r])for(const v of [y,b])ctx.fillRect(u-3,v-3,6,6)}
}
function draw(){
 const img=images[index]
 if(!img.naturalWidth)return
 const ctx=$('scene').getContext('2d')
 ctx.drawImage(img,0,0)
 if(!hide){
  frame().items.forEach((x,j)=>{if(j!==selected)box(ctx,x.box,pending(x)?'#b7efff':x.state==='player'?'#38f0ac':'#aaa')})
  box(ctx,item().box,'#ffdf48',3)
 }
 const [l,t,r,b]=item().box
 const w=Math.min(1280,Math.max(112,(r-l)*1.6,(b-t)*1.75)), h=w*.8
 if(!drag)area=[(l+r-w)/2,(t+b-h)/2,w,h]
 const [x,y,cw,ch]=area
 const crop=$('crop').getContext('2d')
 crop.clearRect(0,0,400,320);crop.drawImage(img,x,y,cw,ch,0,0,400,320)
 if(!hide)box(crop,[(l-x)*400/cw,(t-y)*320/ch,(r-x)*400/cw,(b-y)*320/ch],'#ffdf48')
 const width=Math.max(210,w*1.25)
 for(const canvas of $('strip').querySelectorAll('canvas')){
  const pic=images[+canvas.dataset.i],c=canvas.getContext('2d')
  c.clearRect(0,0,180,180)
  if(pic.naturalWidth)c.drawImage(pic,(l+r-width)/2,(t+b-width)/2,width,width,0,0,180,180)
 }
}
function button(parent,text,action,active=false){
 const el=document.createElement('button');el.textContent=text;el.onclick=action;el.classList.toggle('active',active);$(parent).append(el)
 return el
}
const stamp=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+(t%60).toFixed(3).padStart(6,'0')
function render(){
 const f=frames[index], start=index-f.i, x=item()
 $('status').textContent=''
 $('progress').textContent=state.frames.filter(f=>f.complete).length+'/18 chiusi'
 $('time').textContent=stamp(f.t)+' ('+stamp(f.pts)+')'
 $('clip').value=start;$('prev').disabled=!index;$('next').disabled=index===17
 $('label').textContent='Riquadro '+(selected+1)+' · '+names[x.state]+(x.id?' · '+x.id:'')
 $('notes').textContent=f.candidates[selected]?.notes.join(' ')||''
 $('identity').value=x.id
 $('undo').disabled=!stack.length
 $('add').textContent=adding?'Annulla aggiunta':'+ Persona mancante'
 $('hide').textContent=hide?'Mostra riquadri':'Nascondi riquadri'
 $('tip').textContent=adding?'Trascina sulla foto per disegnare.':''
 for(const id of ['strip','people','quick'])$(id).replaceChildren()
 for(let i=start;i<start+6;i++){
  const el=button('strip',stamp(frames[i].t),()=>sameArea(i),i===index)
  const c=document.createElement('canvas');c.width=c.height=180;c.dataset.i=i;el.prepend(c)
 }
 frame().items.forEach((v,j)=>button('people',(j+1)+' '+(v.id||names[v.state]),()=>go(index,j),selected===j))
 const ids=new Set(state.frames.slice(start,start+6).flatMap(f=>f.items.map(v=>v.id)).filter(Boolean))
 for(const id of ids)if(!frame().items.some(z=>z.id===id))button('quick',id,()=>{$('identity').value=id;$('identity').focus()})
 const left=frame().items.filter(pending).length
 $('complete').disabled=!!left
 $('complete').textContent=frame().complete?'✓ Chiuso · riapri':left?left+' riquadri da verificare':'Confermo tutte le atlete visibili'
 draw()
}
function decide(kind){
 const id=kind==='player'?$('identity').value.trim().toUpperCase():''
 if(kind==='player'&&(!idOK.test(id)||frame().items.some(z=>z!==item()&&z.id===id))){
  $('status').textContent='Usa un codice univoco nella foto, con lettere, numeri, - o _.';return
 }
 snapshot();Object.assign(item(),{state:kind,id,reviewed_at:kind==="draft"?null:new Date().toISOString()});change()
}
for(const k of Object.keys(names))$(k==='player'?'confirm':k==='draft'?'reset':k).onclick=()=>decide(k)
$('identity').onkeydown=e=>{if(e.key==='Enter')decide('player')}
$('complete').onclick=()=>{
 if(!frame().complete&&!confirm('Hai controllato l’intera foto e incluso tutte le atlete in gioco visibili, anche parzialmente?'))return
 snapshot();frame().complete=!frame().complete;persist();render()
}
$('prev').onclick=()=>go(index-1);$('next').onclick=()=>go(index+1)
$('clip').onchange=e=>go(+e.target.value);$('libero').onclick=()=>go(4,3)
$('todo').onclick=()=>{
 const list=state.frames.flatMap((f,i)=>f.items.flatMap((v,j)=>v.state==='draft'?[[i,j]]:[]))
 const next=list.find(([i,j])=>i>index||i===index&&j>selected)||list[0]
 if(next)go(...next);else $('status').textContent='Bozze esaurite. Controlla gli incerti e chiudi le immagini complete.'
}
$('undo').onclick=()=>{const [s,i,j]=stack.pop();state=s;persist();go(i,j)}
$('add').onclick=()=>{adding=!adding;hide=false;render()}
$('hide').onclick=()=>{hide=!hide;adding=false;render()}
function point(e){
 const rect=e.currentTarget.getBoundingClientRect()
 const [x,y,w,h]=e.currentTarget===$('crop')?area:[0,0,1280,720]
 return [Math.round(x+w*(e.clientX-rect.left)/rect.width),Math.round(y+h*(e.clientY-rect.top)/rect.height)]
}
const clamp=(v,l,r)=>Math.max(l,Math.min(v,r))
for(const el of [$('scene'),$('crop')]){
 el.onpointerdown=e=>{
  if(hide||drag||!area||e.button!==0||adding&&el===$('crop'))return
  const [x,y]=point(e),[l,t,r,b]=item().box
  const tol=(el===$('crop')?area[2]:1280)*7/el.getBoundingClientRect().width
  const u=Math.abs(x-l)<Math.abs(x-r)?0:2,v=Math.abs(y-t)<Math.abs(y-b)?1:3
  const corner=Math.abs(item().box[u]-x)<tol&&Math.abs(item().box[v]-y)<tol
  if(!adding&&!corner&&!(x>=l&&x<=r&&y>=t&&y<=b)){
   const j=frame().items.findIndex(({box:[a,b,c,d]})=>x>=a&&x<=c&&y>=b&&y<=d)
   if(j>=0)go(index,j)
   return
  }
  drag={x,y,corner,u,v,original:item().box,pointer:e.pointerId}
  el.setPointerCapture(e.pointerId)
 }
 el.onpointermove=e=>{
  if(!drag||drag.pointer!==e.pointerId)return
  const [x,y]=point(e),{x:a,y:b,corner,u,v,original:o}=drag
  if(!drag.changed){
   if(Math.abs(x-a)+Math.abs(y-b)<3)return
   snapshot();drag.changed=true
   if(adding){selected=frame().items.length;frame().items.push({box:o,state:'draft',id:''})}
  }
  if(adding){
   const l=clamp(Math.min(a,x),0,1277),t=clamp(Math.min(b,y),0,717)
   item().box=[l,t,clamp(Math.max(a,x),l+3,1280),clamp(Math.max(b,y),t+3,720)]
  }else if(corner){
   const q=o.slice();q[u]=u===0?clamp(x,0,o[2]-3):clamp(x,o[0]+3,1280)
   q[v]=v===1?clamp(y,0,o[3]-3):clamp(y,o[1]+3,720);item().box=q
  }else{
   const dx=clamp(x-a,-o[0],1280-o[2]),dy=clamp(y-b,-o[1],720-o[3])
   item().box=[o[0]+dx,o[1]+dy,o[2]+dx,o[3]+dy]
  }
  draw()
 }
 el.onlostpointercapture=()=>{
  const changed=drag?.changed;drag=null
  if(changed){adding=false;item().state='draft';item().id='';item().reviewed_at=null;change()}
 }
}
$('export').onclick=()=>{
 validate(state)
 const output={schema:'rallylab-mini-review/1',dataset:data.id,exported_at:new Date().toISOString(),
  frames:state.frames.map((f,i)=>({complete:f.complete,t:frames[i].t,source_frame:frames[i].source_frame,
   items:f.items.map((v,j)=>({box:v.box,state:v.state,id:v.id,reviewed_at:v.reviewed_at||null,
    origin:frames[i].candidates[j]?.origin||'manual_addition',source:v.state==='draft'?'unreviewed':'human_review'}))}))}
 const a=document.createElement('a');a.download='rallylab-revisione.json'
 a.href=URL.createObjectURL(new Blob([JSON.stringify(output,null,2)],{type:'application/json'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
$('file').onchange=async e=>{
 try{
  const s=JSON.parse(await e.target.files[0].text());validate(s)
  snapshot();state=s;persist();go(0)
 }catch(err){alert('Importazione non riuscita. '+err.message)}
 e.target.value=''
}
render()
