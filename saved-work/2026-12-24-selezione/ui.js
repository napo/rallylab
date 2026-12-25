'use strict'
const $=id=>document.getElementById(id)
const canvas=$('photo'),ctx=canvas.getContext('2d')
let cfg=structuredClone(initial),idx=6,picked=null,draw=false,drag=null,current,photo
const colors={court:'#32ff95',margin:'#27ddff',outside:'#b99aff',unknown:'#b99aff',uncertain_fragment:'#ff9812',merged:'#aab8ca',excluded:'#ff324f'}
const names={court:'campo',margin:'fascia esterna',outside:'esterna',unknown:'proiezione incerta',uncertain_fragment:'frammento incerto',merged:'già fusa',excluded:'postazione',candidate:'candidata'}
const reason={crop_boundary:'bordo interno',fusion_overlap:'fusione',station:'postazione arbitrale',station_review:'sovrapposizione da verificare',manual_restore:'confermata manualmente'}
const stamp=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+(t%60).toFixed(3).padStart(6,'0')
const color=r=>colors[r.status==='candidate'?r.zone:r.status]
const groups=[]
framesData.forEach((f,i)=>{
 if(!i||f.t-framesData[i-1].t>1){
  groups.push(i);$('clip').add(new Option((f.group==='evaluation'?'V1':'Bozza')+' · '+stamp(f.t),i))
 }
})
const pass=()=>$('pass').value
function visible(r){return r.status!=='merged'||$('merged').checked||picked===r.key}
function rect([l,t,r,b],stroke,width=3,dash=[]){
 ctx.setLineDash(dash);ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.strokeRect(l,t,r-l,b-t);ctx.setLineDash([])
}
function paint(){
 if(!photo?.naturalWidth)return
 const [w,h]=cfg.size;ctx.drawImage(photo,0,0,w,h)
 if($('clean').checked)return
 ctx.beginPath();cfg.calibration.points.forEach(([x,y])=>ctx.lineTo(x*w,y*h));ctx.closePath()
 ctx.lineWidth=2;ctx.strokeStyle='white';ctx.stroke()
 if(pass()!=='full'){
  const [x,y,a,b]=cfg.regions[pass()];rect([x,y,x+a,y+b],'#c895ff',2,[9,6])
 }
 if(cfg.station.enabled)rect(cfg.station.xyxy,'#ff4960',3,[6,3])
 for(const d of current.all.filter(visible)){
  rect(d.box,color(d),d.key===picked?5:2.5,d.status==='merged'?[3,3]:[])
  const [l,t,r,b]=d.box;ctx.fillStyle=color(d);ctx.fillRect((l+r)/2-3,b-3,6,6)
 }
 const sel=current.all.find(r=>r.key===picked)
 if(sel)rect(sel.box,'#fff',2,[4,4])
 if(drag)rect([...drag.from,...drag.to],'#ffff49')
}
function render(){
 const f=framesData[idx],start=groups.filter(i=>i<=idx).at(-1)
 $('clip').value=start;$('time').replaceChildren()
 for(let i=start;i<(groups[groups.indexOf(start)+1]??framesData.length);i++)$('time').add(new Option(stamp(framesData[i].t),i))
 $('time').value=idx
 current=selection.select(f,pass(),cfg)
 if(!current.all.some(x=>x.key===picked))picked=null
 if(photo?.dataset.src!==f.image){
  canvas.width=cfg.size[0];canvas.height=cfg.size[1]
  photo=new Image();photo.dataset.src=f.image;photo.onload=paint;photo.src=f.image
 }
 $('enabled').checked=cfg.station.enabled
 $('draw').textContent=draw?'Annulla disegno':'Disegna postazione'
 $('zone').textContent='Postazione in pixel [x₁, y₁, x₂, y₂] = '+cfg.station.xyxy.join(', ')+' · copertura minima '+Math.round(cfg.station.coverage*100)+'%'
 $('source').textContent=cfg.station.source+' Calibrazione da '+cfg.calibrationFile+' a '+stamp(cfg.calibration.frame_t)+'.'
 $('rules').textContent=cfg.rules+' Fascia di '+cfg.marginMetres+' m. Tolleranza sul bordo di '+cfg.edgeTolerancePx+' px.'
 $('counts').textContent=[
  current.summary.candidates===1?'1 candidata certa':current.summary.candidates+' candidate certe',
  current.summary.uncertainFragments===1?'1 frammento incerto':current.summary.uncertainFragments+' frammenti incerti',
  current.summary.exclusions===1?'1 esclusa':current.summary.exclusions+' escluse'
 ].join(' · ')
 $('title').textContent='Rilevazioni originali · '+current.all.length
 const list=$('list');list.replaceChildren()
 const sorted=current.all.slice().sort((a,b)=>a.priority-b.priority)
 for(const r of sorted.filter(visible)){
  const el=document.createElement('button');el.textContent=r.key+' · '+names[r.status==='candidate'?r.zone:r.status]+' · '+r.det.confidence.toFixed(2)
  el.style.setProperty('--color',color(r));el.classList.toggle('active',r.key===picked)
  el.onclick=()=>{picked=r.key;$('clean').checked=false;render()};list.append(el)
 }
 const x=current.all.find(d=>d.key===picked)
 $('info').textContent=x?[x.key+' · '+names[x.status],x.foot?'Piedi (m) '+x.foot.map(n=>n.toFixed(2)).join(', '):'Piedi non proiettabili','Copertura postazione '+Math.round(x.coverage*100)+'%',x.reasons.map(y=>reason[y]).join(', '),x.edge.join(', '),x.status==='uncertain_fragment'?'Evidenza disponibile, da verificare. Nessun conteggio separato.':'',x.blocker?'Sovrapposizione nella fusione con '+x.blocker:'',x.links.length?'Sovrapposizione possibile con '+x.links.map(y=>y.key).join(', '):'',x.decision?.note].filter(Boolean).join(' · '):'Scegli una rilevazione per controllarne la provenienza.'
 $('restore').hidden=x?.automatic!=='uncertain_fragment'||!!x?.blocker||x?.reasons.includes('station')||x?.reasons.includes('station_review')
 $('restore').textContent=x?.decision?'Torna a frammento incerto':'Conferma come candidata distinta'
 paint()
}
function go(i){idx=(i+framesData.length)%framesData.length;picked=null;draw=false;drag=null;$('notice').textContent='';render()}
$('prev').onclick=()=>go(idx-1);$('next').onclick=()=>go(idx+1)
for(const k of ['time','clip'])$(k).onchange=e=>go(+e.target.value)
$('pass').onchange=()=>go(idx)
$('risk').onclick=()=>{
 $('pass').value='net';$('clean').checked=false
 const i=framesData.findIndex(f=>f.image===focusCase.image)
 if(i<0)return
 go(i);picked=focusCase.key;render()
 $('notice').textContent='Bozza incerta · controlla il bordo sinistro e le foto adiacenti prima di decidere.'
}
$('enabled').onchange=e=>{cfg.station.enabled=e.target.checked;cfg.station.updated=new Date().toISOString();render()}
$('reset').onclick=()=>{cfg.station=structuredClone(initial.station);draw=false;render()}
$('merged').onchange=render;$('clean').onchange=paint
$('draw').onclick=()=>{draw=!draw;$('clean').checked=false;render()}
function point(e){
 const b=canvas.getBoundingClientRect()
 return [(e.clientX-b.left)/b.width,(e.clientY-b.top)/b.height].map((x,i)=>Math.round(Math.min(1,Math.max(0,x))*cfg.size[i]))
}
canvas.onpointerdown=e=>{
 if(drag||e.button!==0)return
 const [x,y]=point(e)
 if(draw){drag={from:[x,y],to:[x,y]};canvas.setPointerCapture(e.pointerId);return}
 const options=current.all.filter(visible).filter(({box:[l,t,r,b]})=>x>=l&&x<=r&&y>=t&&y<=b)
 picked=options.length?options[(options.findIndex(r=>r.key===picked)+1)%options.length].key:null
 render()
}
canvas.onpointermove=e=>{if(drag){drag.to=point(e);paint()}}
canvas.onpointercancel=()=>{drag=null;paint()}
canvas.onpointerup=e=>{
 if(!drag)return
 const [x,y]=drag.from,[a,b]=point(e);drag=null
 if(x===a||y===b){paint();return}
 cfg.station={...cfg.station,enabled:true,xyxy:[Math.min(x,a),Math.min(y,b),Math.max(x,a),Math.max(y,b)],source:'Disegno manuale · '+framesData[idx].image,updated:new Date().toISOString()}
 draw=false;render()
}
$('restore').onclick=()=>{
 const r=current.all.find(x=>x.key===picked),id=framesData[idx].imageSHA256+'/'+r.key
 cfg.manual??={}
 if(r.decision)delete cfg.manual[id]
 else{
  const note=prompt('Perché il frammento va considerato una candidata distinta?')
  if(!note?.trim())return
  cfg.manual[id]={action:'restore',note,source:'manual_review',updated:new Date().toISOString(),detFingerprint:JSON.stringify(r.det)}
 }
 render()
}
function download(name,data){
 const el=document.createElement('a');el.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));el.download=name;el.click();setTimeout(()=>URL.revokeObjectURL(el.href),5000)
}
$('save').onclick=()=>download('regole.json',cfg)
$('audit').onclick=()=>download('registro.json',{config:cfg,frames:framesData.map(({passes,...meta})=>({...meta,variants:Object.fromEntries(Object.keys(passes).map(p=>[p,selection.select({...meta,passes},p,cfg)]))}))})
$('import').onchange=async e=>{
 try{
  const v=JSON.parse(await e.target.files[0].text())
  for(const key of ['videoSHA256','modelSHA256','size','calibration','regions','schema'])if(JSON.stringify(v[key])!==JSON.stringify(initial[key]))throw Error('Dati di origine incompatibili')
  selection.validate(v);cfg=v;go(idx)
 }catch(err){alert(err.message)}
 e.target.value=''
}
render()
