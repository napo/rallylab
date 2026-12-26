import {courtLayout,courtPeople,halfPoint,calibrateCourt,assignShirt,fieldOverlay,initialField,moveFieldCorner,teamName,renameTeam} from './court-setup.mjs';
import {frameReady,metadata} from './review-wizard.mjs';
const $=id=>typeof document==='undefined'?{textContent:'',hidden:true,disabled:false,dataset:{},style:{},children:[],firstChild:null,parentElement:null,setAttribute(){},append(){},replaceChildren(){},insertBefore(){},addEventListener(){},removeEventListener(){},getBoundingClientRect:()=>({left:0,top:0,width:0,height:0}),getContext:()=>new Proxy({},{get:()=>()=>({width:0})})}:document.getElementById(id);

export function mountCourtSetup({state,view,change,refresh,seek,notice,persist,focus,screenPoint,screenGeometry,redraw,enterSetup}){
 let draft=null,drag=null,editingKey=null,editingAnalysis=null;
 const handles=[0,1,2,3].map(i=>$('courtCorner'+i));
 function clearDraft(){$('reviewWizard').dataset.calibrating='false';$('courtFullscreenHeader').hidden=true;draft=null;drag=null;delete view().courtPlacement;for(const h of handles)h.hidden=true;$('courtPlacementActions').hidden=true;$('courtConfirmCalibration').hidden=true;$('courtCancelCalibration').hidden=true;}
 function rememberDraft(){if(draft)view().courtPlacement={frame:draft.frame,points:structuredClone(draft.points)};}
 function validDraft(){try{fieldOverlay(draft.points);return true;}catch{return false;}}
 function placementControls(){
  const valid=!draft||validDraft(),busy=!ready();
  $('courtConfirmCalibration').hidden=!draft;$('courtConfirmCalibration').disabled=busy||!valid;
  $('reviewWizard').dataset.calibrating=String(!!draft&&!busy);$('courtFullscreenHeader').hidden=!draft||busy;
  $('courtFullscreenFrame').textContent=`Fotogramma ${state().index+1} · ${state().analysis.frames[state().index].t.toFixed(3)} s`;
  $('courtPlacementActions').hidden=!draft;
  $('courtPlacementStatus').hidden=!draft;
  $('courtPlacementStatus').textContent=valid?'Allinea il bordo, la rete e le due linee dei 3 metri. Poi premi “Conferma campo”.':'Gli angoli si incrociano o sono allineati: spostali seguendo il perimetro del campo.';
  $('courtPlacementStatus').dataset.state=valid?'draft':'error';
 }

 function ready(){const s=state();return frameReady(s.analysis,s.index,s.offset,s.video,s.matched);}
 function selectTrack(track){
  if(!ready()){notice('Attendi il fotogramma corrispondente prima di scegliere una persona.');return;}
  const v=view();v.boardTrack=track;v.track=track;v.numberDraft=null;focus(track);refresh();$('courtJersey').focus?.();
 }
 function frame(i){
  const s=state();if(i<0||i>=s.analysis.frames.length)return;
  clearDraft();const v=view();v.frame=i;v.lineupPreview={zoom:1,cx:.5,cy:.5};v.boardTrack=null;v.track=null;v.numberDraft=null;v.mode='lineup';seek(i);
 }
 function updateEntry(){
  const s=state(),layout=courtLayout(s.analysis),busy=!ready();
  $('courtCalibrate').hidden=false;$('courtCalibrate').disabled=busy;
  for(const id of ['courtCalibrate','courtCalibrateEmpty']){$(id).textContent='Posiziona il campo';$(id).disabled=busy;}
  $('courtEntryStatus').textContent=busy?'Per posizionare il campo, apri il video corrispondente e attendi il fotogramma.':draft?'Sposta i quattro angoli sulla foto, poi premi “Conferma campo”.':layout.ready?'Campo confermato. Puoi correggerlo con “Posiziona il campo”.':'Inizia da qui: premi “Posiziona il campo” per vedere il rettangolo da sistemare.';
 }
 function show(){
  const s=state(),a=s.analysis,v=view(),layout=courtLayout(a);v.boardTeam??='near';
  if(editingAnalysis!==a){editingKey=null;editingAnalysis=a;}
  if(draft&&(draft.frame!==s.index||draft.analysis!==a))clearDraft();
  const saved=v.courtPlacement;
  if(!draft&&saved?.frame===s.index&&Array.isArray(saved.points)&&saved.points.length===4&&saved.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<=1)))draft={analysis:a,frame:s.index,points:structuredClone(saved.points)};

  const busy=!ready();
  for(const [id,team] of [['courtNear','near'],['courtFar','far']]){
   $(id).textContent=teamName(a,team);$(id).title=layout.labels[team];$(id).setAttribute('aria-selected',String(v.boardTeam===team));$(id).tabIndex=v.boardTeam===team?0:-1;
  }
  $('courtPanel').setAttribute('aria-labelledby',v.boardTeam==='near'?'courtNear':'courtFar');
  $('courtTeamName').value=v.teamNameDraft?.team===v.boardTeam?v.teamNameDraft.value:teamName(a,v.boardTeam);
  $('courtSideDescription').textContent=layout.ready?layout.labels[v.boardTeam]:'';
  $('courtSetupHelp').textContent=draft?'Trascina i quattro angoli del campo sulla foto. Puoi usare zoom, rotellina e pan mentre li sistemi.':layout.ready?'Clicca un pallino e indica la maglia. Le posizioni sono stime dai piedi, non posti di rotazione.':'Il comando per sistemare il campo si trova sopra la foto.';
  updateEntry();$('courtCancelCalibration').hidden=!draft;
  for(const h of handles)h.hidden=!draft||busy;
  placementControls();
  $('courtSwap').hidden=!layout.ready;$('courtFramePrevious').disabled=s.index<=0;$('courtFrameNext').disabled=s.index>=a.frames.length-1;
  const selector=$('courtFrameSelect');selector.replaceChildren();
  a.frames.forEach((f,i)=>{const o=document.createElement('option');o.value=String(i);o.textContent=`${i+1} · ${f.t.toFixed(3)} s`;selector.append(o);});selector.value=String(s.index);
  const half=v.boardTeam==='near'?layout.nearHalf:layout.farHalf,all=courtPeople(a,s.index),people=all.filter(p=>p.half===half);
  const pins=$('courtPins');pins.replaceChildren();let outside=0;
  for(const person of people){
   const pos=halfPoint(person);if(pos.left<0||pos.left>100||pos.top<0||pos.top>100){outside++;continue;}
   const b=document.createElement('button');b.type='button';b.className='court-pin '+person.status+(v.boardTrack===person.track?' selected':'');b.dataset.track=String(person.track);
   b.textContent=person.player?.jersey!==null&&person.player?.jersey!==undefined?'#'+person.player.jersey:'T'+person.track;
   b.style.left=pos.left+'%';b.style.top=pos.top+'%';b.disabled=busy||!!draft;
   b.setAttribute('aria-label',`Persona T${person.track}${person.player?.jersey?' · maglia '+person.player.jersey:''} · ${person.status==='observed'?'confermata':person.status==='proposed'?'proposta da confermare':'da riconoscere'}`);
   b.onclick=()=>selectTrack(person.track);pins.append(b);
  }
  $('courtEmptyState').hidden=layout.ready&&people.length>outside&&!busy;
  $('courtCalibrateEmpty').hidden=layout.ready||!!draft;
  $('courtNoPeople').hidden=!layout.ready&&!busy&&!draft;
  $('courtNoPeople').textContent=busy?'Attendo il fotogramma del video corrispondente.':!layout.ready?(draft?'Sistema gli angoli nella foto e conferma il campo.':''):people.length===0?'Nessuna persona proiettata in questa metà del campo.':'Le persone di questa metà sono fuori dall’area mostrata: controlla la foto e gli angoli.';
  $('courtProjectionStatus').textContent=layout.ready?`${people.length-outside} persone in questa metà${outside?' · '+outside+' fuori pianta':''}. Pallino pieno: conferma; tratteggio: proposta. La metà del campo non conferma la squadra.`:'';
  const selected=all.find(p=>p.track===v.boardTrack),bound=a.athletes.observations.find(o=>o.frame===s.index&&o.track_id===v.boardTrack),player=bound&&a.athletes.players.find(p=>p.id===bound.athlete_id);
  $('courtNumberEditor').hidden=!selected||selected.half!==half||busy||!!draft;
  $('courtSelected').textContent=selected?`Persona T${selected.track} · ${teamName(a,v.boardTeam)}`:'Scegli una persona';
  const key=`${s.index}:${v.boardTrack}:${v.boardTeam}:${player?.id??''}`;
  if(key!==editingKey){
   editingKey=key;const saved=v.numberDraft?.key===key?v.numberDraft:null;
   $('courtJersey').value=saved?.jersey??player?.jersey??'';$('courtRole').value=saved?.role??(player?.is_libero?'libero':player?.role??'unknown');
  }
  $('courtSaveNumber').disabled=busy||!!draft;
 }
 function numberDraft(){view().numberDraft={key:editingKey,jersey:$('courtJersey').value,role:$('courtRole').value};persist();}
 $('courtJersey').oninput=numberDraft;$('courtRole').onchange=numberDraft;
 function submit(){
  if(!ready()||draft){notice('Attendi il fotogramma corrispondente.');return;}
  change(a=>{const s=state(),v=view(),p=assignShirt(a,s.index,v.boardTrack,v.boardTeam,$('courtJersey').value===''?null:Number($('courtJersey').value),$('courtRole').value);v.lastAssigned={frame:s.index,athlete_id:p.id,track_id:v.boardTrack};v.numberDraft=null;});
 }
 $('courtSaveNumber').onclick=submit;$('courtNumberEditor').onsubmit=e=>{e.preventDefault();submit();};
 for(const [id,team] of [['courtNear','near'],['courtFar','far']]){
  const activate=()=>{view().boardTeam=team;view().numberDraft=null;editingKey=null;refresh();};$(id).onclick=activate;
  $(id).onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const target=(e.key==='Home'||e.key==='ArrowLeft'&&team==='far'||e.key==='ArrowRight'&&team==='far')?'courtNear':'courtFar';$(target).onclick();$(target).focus?.();}};
 }
 $('courtTeamName').oninput=()=>{view().teamNameDraft={team:view().boardTeam,value:$('courtTeamName').value};persist();};
 function saveName(){change(a=>{renameTeam(a,view().boardTeam,$('courtTeamName').value,state().index);view().teamNameDraft=null;});}
 $('courtSaveTeamName').onclick=saveName;$('courtTeamNameForm').onsubmit=e=>{e.preventDefault();saveName();};
 $('courtTeamName').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();saveName();}};
 const startPlacement=()=>{
  if(!ready()){notice('Apri il video corrispondente e attendi il fotogramma.');return;}
  if(draft){notice('Il campo è già sulla foto: sposta gli angoli e poi premi “Conferma campo”.');return;}
  if(view().mode!=='lineup')enterSetup();
  state().video.pause();view().frameMove=true;view().lineupPreview={zoom:1,cx:.5,cy:.5};draft={analysis:state().analysis,frame:state().index,points:initialField(state().analysis)};drag=null;
  rememberDraft();refresh();handles.find(h=>!h.hidden)?.focus?.();notice('Trascina gli angoli del campo sulle linee della foto. Zoom e pan restano disponibili. Alla fine premi “Conferma campo”.');
 };
 $('courtCalibrate').onclick=startPlacement;$('courtCalibrateEmpty').onclick=startPlacement;
 $('courtCancelCalibration').onclick=()=>{clearDraft();refresh();notice('Modifiche al campo annullate.');$('courtCalibrate').focus?.();};
 $('courtConfirmCalibration').onclick=()=>{
  if(!draft||!ready()||draft.frame!==state().index)return;
  if(!validDraft()){placementControls();notice('Sistema gli angoli senza incrociare il perimetro.');return;}
  const points=structuredClone(draft.points);change(a=>{calibrateCourt(a,points,state().index);clearDraft();});
  if(!draft){notice('Campo confermato. Ora clicca un pallino e indica la maglia.');$('courtCalibrate').focus?.();}
 };
 function move(i,point){draft.points=moveFieldCorner(draft.points,i,point);rememberDraft();placementControls();redraw();}
 handles.forEach((h,i)=>{
  h.onpointerdown=e=>{
   if(!draft||!ready()||e.button!==undefined&&e.button!==0)return;
   e.preventDefault();e.stopPropagation();const point=screenPoint(e);
   drag={index:i,offset:draft.points[i].map((n,j)=>n-point[j]),before:[...draft.points[i]]};h.setPointerCapture(e.pointerId);
  };
  h.onpointermove=e=>{if(!draft||!drag||drag.index!==i||!ready())return;e.preventDefault();e.stopPropagation();move(i,screenPoint(e).map((n,j)=>n+drag.offset[j]));};
  h.onpointerup=e=>{if(!drag||drag.index!==i)return;e.stopPropagation();drag=null;rememberDraft();persist();redraw();};
  h.onpointercancel=()=>{if(draft&&drag?.index===i){move(i,drag.before);drag=null;persist();}};
  h.onkeydown=e=>{
   const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
   if(!delta||!draft||!ready())return;e.preventDefault();e.stopPropagation();
   const {video:r,camera:c}=screenGeometry(),step=e.shiftKey?10:1;
   move(i,[draft.points[i][0]+delta[0]*step*c.width/r.width,draft.points[i][1]+delta[1]*step*c.height/r.height]);persist();
  };
 });
 $('courtSwap').onclick=()=>change(a=>{const m=metadata(a);m.court_setup??={};m.court_setup.swapped=!m.court_setup.swapped;view().boardTrack=null;});
 $('courtFramePrevious').onclick=()=>frame(state().index-1);$('courtFrameNext').onclick=()=>frame(state().index+1);$('courtFrameSelect').onchange=()=>frame(Number($('courtFrameSelect').value));
 return {
  show,updateEntry,cancel:clearDraft,calibrating:()=>!!draft,
  drawCorners(ctx,g,camera){
   if(!draft)return;
   const xy=([x,y])=>[g.x+(x-camera.x)/camera.width*g.width,g.y+(y-camera.y)/camera.height*g.height];
   ctx.save();ctx.beginPath();ctx.rect(g.x,g.y,g.width,g.height);ctx.clip();ctx.beginPath();
   draft.points.forEach((p,i)=>{const [x,y]=xy(p);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});ctx.closePath();
   ctx.fillStyle='#70e1c41a';ctx.fill();ctx.strokeStyle=validDraft()?'#70e1c4':'#ffb19b';ctx.lineWidth=2;ctx.stroke();
   try{for(const line of fieldOverlay(draft.points).lines){ctx.beginPath();ctx.moveTo(...xy(line.points[0]));ctx.lineTo(...xy(line.points[1]));ctx.lineWidth=line.kind==='net'?3:2;ctx.strokeStyle=line.kind==='net'?'#ffdc91':'#e5fff7';ctx.setLineDash(line.kind==='net'?[5,4]:[]);ctx.stroke();const mid=line.points[0].map((n,j)=>(n+line.points[1][j])/2),[x,y]=xy(mid);ctx.fillStyle=ctx.strokeStyle;ctx.font='bold 12px system-ui';ctx.fillText(line.kind==='net'?'RETE':'3 m',x+5,y-6);}}catch{/* Keep the perimeter editable until it becomes valid. */}
   ctx.restore();
   const {video:r,container,camera:c}=screenGeometry();
   if(container.width<=0||container.height<=0)return;
   draft.points.forEach((p,i)=>{
    const left=(r.left-container.left+(p[0]-c.x)/c.width*r.width)/container.width*100,top=(r.top-container.top+(p[1]-c.y)/c.height*r.height)/container.height*100;
    handles[i].style.left=left+'%';handles[i].style.top=top+'%';handles[i].hidden=!(drag?.index===i)&&(left<0||left>100||top<0||top>100);
   });
  },
 };
}
