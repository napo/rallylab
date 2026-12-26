import {teamName} from './court-setup.mjs';
import {mountCourtSetup} from './court-setup-ui.mjs';
import {SAVE_KEY,ROTATION_ORDER,cropRectangle,previewWindow,personPreview,zoomPreview,videoTime,frameReady,personAt,metadata,summary,proposals,classifyPerson,confirmPerson,markUnlocated,readSaved} from './review-wizard.mjs';
import {prepareReview,shirt,pendingLibero,chooseLibero,pendingPeople,frameIssues,resumeCursor,acknowledgeDraft,draftConflicts} from './review-flow.mjs';
const $=id=>typeof document==='undefined'?{textContent:'',hidden:true,disabled:false,dataset:{},style:{},children:[],firstChild:null,parentElement:null,setAttribute(){},append(){},replaceChildren(){},insertBefore(){},addEventListener(){},removeEventListener(){},getBoundingClientRect:()=>({left:0,top:0,width:0,height:0}),getContext:()=>new Proxy({},{get:()=>()=>({width:0})})}:document.getElementById(id);
function node(tag,text,className){const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el;}
function button(text,action,parent,className){const el=node('button',text,className);el.type='button';el.onclick=action;parent.append(el);return el;}
const playerLabel=(a,p)=>shirt(p).replace(/^(?:Vicina|Lontana)/,teamName(a,p.team));
const modeStep={lineup:0,libero:2,person:1,issues:3,summary:4};

export function mountReviewWizard({state,refresh,seek,select,edit,status,replace,restore,exportJSON,storage}){
 let view={},history=[],loaded=null,last=null,lastView=null,color=null,savedPayload=null,saved=null,autosaveBlocked=false;
 const archiveKey=SAVE_KEY+'.previous';
 const crop=$('personCrop'),context=$('framePreview');
 let frameDrag=null,wheelSave=null,courtSetup;
 const dataString=a=>{const copy={...a,review_wizard:{...metadata(a)}};delete copy.review_wizard.cursor;delete copy.review_wizard.media;return JSON.stringify(copy);};
 try{saved=readSaved(storage);}catch(e){$('status').textContent='Ripristino locale non disponibile: '+e.message;}
 $('restoreNotice').hidden=!saved;
 if(saved)$('restoreDescription').textContent=`Lavoro del ${new Date(saved.saved_at).toLocaleString('it-IT')} · immagine ${saved.view.frame+1}.`;
 function notice(text){$('wizardMessage').textContent=text;status(text);}
 function snapshot(){return {data:JSON.stringify(state().analysis),view:structuredClone(view)};}
 function persist(){
  clearTimeout(wheelSave);wheelSave=null;
  const {analysis:a,index,media}=state();if(!a)return;
  if(index>=0)view.frame=index;view.flow=2;view.step=modeStep[view.mode]??1;
  metadata(a).cursor=structuredClone(view);metadata(a).media={...media};
  try{
   if(!storage)throw Error('Archiviazione locale non disponibile.');
   if(autosaveBlocked)throw Error('La copia del lavoro precedente non è riuscita: resta conservato. Esporta il nuovo lavoro in JSON.');
   const payload=JSON.stringify({analysis:a,view,media});
   if(payload!==savedPayload){storage.setItem(SAVE_KEY,JSON.stringify({schema:'rallylab-review-save/1',saved_at:new Date().toISOString(),analysis:a,view,media}));savedPayload=payload;}
   $('autosaveStatus').textContent='Salvato su questo dispositivo';$('autosaveStatus').dataset.state='saved';
  }catch(e){$('autosaveStatus').textContent='Salvataggio locale non riuscito: esporta il JSON. '+e.message;$('autosaveStatus').dataset.state='error';}
 }
 function sync(){const a=state().analysis,text=dataString(a);if(a!==loaded){loaded=a;last=text;}if(last!==text&&last!==null){history.push({data:last,view:lastView??structuredClone(view)});if(history.length>25)history.shift();}last=text;lastView=structuredClone(view);persist();}
 function change(fn){
  const before=snapshot();try{fn(state().analysis);prepareReview(state().analysis);if(dataString(state().analysis)!==dataString(JSON.parse(before.data))){history.push(before);if(history.length>25)history.shift();}loaded=state().analysis;last=dataString(loaded);lastView=structuredClone(view);refresh();}
  catch(e){replace(JSON.parse(before.data));view=before.view;loaded=state().analysis;last=dataString(loaded);refresh();notice(e.message);}
 }
 function position(){const {back,...rest}=view;return structuredClone(rest);}
 function remember(){view.back??=[];view.back.push(position());if(view.back.length>50)view.back.shift();}
 function jump(mode,{track=view.track,target=null,proposalsOnly=false}={}){$('reviewTools').open=false;remember();view.mode=mode;view.track=track;view.target=target;view.manualTarget=false;view.proposalsOnly=proposalsOnly;refresh();}
 function back(){if(!view.back?.length)return;const trail=[...view.back],previous=trail.pop();view={...previous,back:trail};if(state().index!==view.frame)seek(view.frame);else refresh();}
 function askLibero(){const team=pendingLibero(state().analysis);if(!team)return false;view.returnAfterLibero={mode:view.mode,track:view.track,target:view.target,proposalsOnly:view.proposalsOnly};view.mode='libero';view.liberoTeam=team;return true;}
 function finishLibero(){const team=pendingLibero(state().analysis);if(team){view.liberoTeam=team;return;}Object.assign(view,view.returnAfterLibero??{mode:'person'});delete view.returnAfterLibero;}
 function roster(){courtSetup.show();}

 function people(a,index){return a.frames[index]?.detections.filter(d=>d.class_id===0)??[];}
 function current(){const {analysis:a,index}=state();return a?.frames[index]?.detections.find(d=>d.track_id===view.track&&d.class_id===0);}
 function previewGeometry(){
  const {video}=state(),s=Math.min(context.width/(video.videoWidth||16),context.height/(video.videoHeight||9));
  const width=(video.videoWidth||16)*s,height=(video.videoHeight||9)*s;
  return {x:(context.width-width)/2,y:(context.height-height)/2,width,height};
 }
 function frameScreen(){
  const box=context.getBoundingClientRect(),g=previewGeometry(),s=Math.min(box.width/context.width,box.height/context.height);
  return {left:box.left+(box.width-context.width*s)/2+g.x*s,top:box.top+(box.height-context.height*s)/2+g.y*s,width:g.width*s,height:g.height*s};
 }
 function activePreview(){return view.mode==='lineup'?view.lineupPreview:view.preview;}
 function drawPreview(){
  const camera=previewWindow(activePreview()),{analysis:a,index,offset,video,matched}=state(),d=view.mode==='lineup'&&!view.boardTrack||courtSetup?.calibrating()?null:current(),full=context.getContext('2d');
  const cameraKey=view.mode==='lineup'?'lineupPreview':'preview';view[cameraKey]={zoom:camera.zoom,cx:camera.cx,cy:camera.cy};
  $('frameZoomLevel').textContent=camera.zoom.toFixed(camera.zoom%1?1:0)+'×';
  $('frameZoomIn').disabled=camera.zoom>=6;$('frameZoomOut').disabled=camera.zoom<=1;
  for(const id of ['framePanLeft','framePanRight','framePanUp','framePanDown'])$(id).disabled=camera.zoom<=1;
  $('frameCenterPerson').disabled=!d;
  $('frameMove').setAttribute('aria-pressed',String(view.frameMove!==false));
  context.style.cursor=camera.zoom>1&&view.frameMove!==false?(frameDrag?'grabbing':'grab'):'default';
  context.style.touchAction=camera.zoom>1&&view.frameMove!==false?'none':'auto';
  full.clearRect(0,0,context.width,context.height);
  if(!frameReady(a,index,offset,video,matched))return;
  const g=previewGeometry();
  full.drawImage(video,camera.x*video.videoWidth,camera.y*video.videoHeight,camera.width*video.videoWidth,camera.height*video.videoHeight,g.x,g.y,g.width,g.height);
  courtSetup?.drawCorners(full,g,camera);
  if(d){full.strokeStyle='#ffdc91';full.lineWidth=3;full.strokeRect(g.x+(d.bbox[0]-camera.x)/camera.width*g.width,g.y+(d.bbox[1]-camera.y)/camera.height*g.height,(d.bbox[2]-d.bbox[0])/camera.width*g.width,(d.bbox[3]-d.bbox[1])/camera.height*g.height);}
 }
 function setPreview(camera,save=true){view[view.mode==='lineup'?'lineupPreview':'preview']=camera;drawPreview();if(save)persist();}
 function zoomFrame(delta,anchor=[.5,.5]){setPreview(zoomPreview(activePreview(),previewWindow(activePreview()).zoom+delta,anchor));}
 function panFrame(dx,dy){const c=previewWindow(activePreview());setPreview({...c,cx:c.cx+dx*c.width,cy:c.cy+dy*c.height});}
 function capture(){
  const {analysis:a,index,offset,video,matched}=state(),d=current();color=null;
  $('personHeading').textContent=d?`Persona ${people(a,index).findIndex(p=>p.track_id===d.track_id)+1} di ${people(a,index).length}`:'Identità senza riquadro: controlla il campo completo';
  for(const c of [crop,context])c.getContext('2d').clearRect(0,0,c.width,c.height);
  const personKey=`${index}:${view.track}`;
  if(view.mode==='person'&&d&&view.previewPerson!==personKey){view.preview=personPreview(d.bbox);view.previewPerson=personKey;}
  drawPreview();
  if(!frameReady(a,index,offset,video,matched)){$('cropStatus').textContent=matched?'Attendo il fotogramma del video aperto…':'Apri il video corrispondente per vedere la persona.';$('lineupPhotoStatus').textContent=matched?'Attendo il fotogramma del video aperto…':'Apri il video corrispondente per vedere il campo e compilare la formazione.';return;}
  $('lineupPhotoStatus').textContent='Scegli il fotogramma più leggibile. Clicca un pallino nella pianta per evidenziare la stessa persona nella foto.';
  if(d){
   const r=cropRectangle(d.bbox,video.videoWidth,video.videoHeight),ctx=crop.getContext('2d'),scale=Math.min(crop.width/r.width,crop.height/r.height),w=r.width*scale,h=r.height*scale;
   ctx.drawImage(video,r.x,r.y,r.width,r.height,(crop.width-w)/2,(crop.height-h)/2,w,h);
   try{const sample=document.createElement('canvas');sample.width=12;sample.height=12;const c=sample.getContext('2d',{willReadFrequently:true}),[x1,y1,x2,y2]=d.bbox;
    c.drawImage(video,(x1+(x2-x1)*.25)*video.videoWidth,(y1+(y2-y1)*.2)*video.videoHeight,(x2-x1)*.5*video.videoWidth,(y2-y1)*.3*video.videoHeight,0,0,12,12);
    const pixels=c.getImageData(0,0,12,12).data;color=[0,1,2].map(channel=>{const values=[];for(let i=channel;i<pixels.length;i+=4)values.push(pixels[i]);values.sort((a,b)=>a-b);return values[Math.floor(values.length/2)];});
   }catch{/* Color is optional; never infer an identity or libero from it. */}
  }
  $('cropStatus').textContent=`${videoTime(a,index,offset).toFixed(3)} s nella clip · ${a.frames[index].t.toFixed(3)} s nella ripresa${d?'':' · nessun riquadro per questa identità'}`;
 }
 function advancePerson(){
  const {analysis:a,index}=state();remember();view.skipped??=[];
  const pending=pendingPeople(a,index,{proposalsOnly:view.proposalsOnly}).filter(d=>!view.skipped.includes(`${index}:${d.track_id}`));
  const list=people(a,index),at=list.findIndex(d=>d.track_id===view.track),next=pending.find(d=>list.findIndex(x=>x.track_id===d.track_id)>at)??pending[0];
  view.track=next?.track_id??null;if(!next)view.mode='issues';
 }
 function assign(id){change(a=>{const track=view.track,index=state().index;confirmPerson(a,index,track,id,color);view.target=null;view.manualTarget=false;view.lastAssigned={frame:index,athlete_id:id,track_id:track};advancePerson();});}
 function assignmentButtons(a,index){
  const root=$('recognitionChoices');root.replaceChildren();const rows=summary(a,index),suggestions=proposals(a,index,view.track,color);
  const currentRows=rows.filter(p=>p.track_id===view.track);
  $('assignmentFeedback').textContent=view.lastAssigned?`Ultima scelta salvata: ${playerLabel(a,a.athletes.players.find(p=>p.id===view.lastAssigned.athlete_id))}.`:'';
  for(const team of ['near','far']){
   const group=node('div',undefined,'answer-team');group.append(node('h3',teamName(a,team)));group.append(node('small','Posti iniziali: 1 → 6 → 5 → 4 → 3 → 2'));
   const court=node('div',undefined,'answer-grid');
   const choices=[...ROTATION_ORDER.map(zone=>rows.find(p=>p.team===team&&p.rotation_slot===zone)),...rows.filter(p=>p.team===team&&p.identity_basis==='visible_jersey')].filter(p=>p&&(metadata(a).input_mode!=='court_numbers'||p.jersey!==null));
   for(const p of choices){const zone=p.rotation_slot,isCurrent=currentRows.some(x=>x.id===p.id),just=view.lastAssigned?.frame===index&&view.lastAssigned.athlete_id===p.id;
    const b=button(p.jersey===null?'Posto '+zone+' · ?':'#'+p.jersey,()=>assign(p.id),court,'direct-athlete '+p.status+(just?' just-assigned':''));b.dataset.athleteId=p.id;b.setAttribute('aria-pressed',String(isCurrent));b.setAttribute('aria-label',`${playerLabel(a,p)} · ${p.label}${just?' · ultima scelta':''}`);
    b.disabled=p.status==='observed'&&p.track_id!==view.track;
    if(b.disabled)b.title='Conferma umana già salvata per un’altra persona. Per correggerla, apri il riepilogo e libera esplicitamente il collegamento.';
    if(p.is_libero)b.append(node('small','Libero confermato'));
    if(p.status!=='unknown')b.append(node('small',p.status==='observed'?'Confermata':'Da confermare'));else if(suggestions.some(c=>c.athlete_id===p.id))b.append(node('small','Da verificare'));
   }group.append(court);root.append(group);
  }
 }
 function renderPerson(a,index){
  const d=current(),list=people(a,index);$('personHeading').textContent=d?`Persona ${list.findIndex(x=>x.track_id===d.track_id)+1} di ${list.length}`:'Nessuna persona da riconoscere';
  $('personActions').hidden=!d;$('recognitionChoices').hidden=!d;
  assignmentButtons(a,index);
  const bound=a.athletes.observations.find(o=>o.frame===index&&o.track_id===view.track),hint=$('personProposal');
  hint.textContent=bound?.source==='human'?`Confermata da te: ${playerLabel(a,a.athletes.players.find(p=>p.id===bound.athlete_id))}.`:
   bound?.source==='iou_proposal'?`Proposta di tracking, non confermata: ${playerLabel(a,a.athletes.players.find(p=>p.id===bound.athlete_id))}. Indizio: continuità recente del riquadro.`:'Scegli direttamente squadra e maglia. Non assegniamo l’ultima identità per esclusione.';
  const picker=$('personPicker');picker.replaceChildren();for(const [i,p] of list.entries())button(String(i+1),()=>jump('person',{track:p.track_id}),picker);
 }
 function renderLibero(a){
  const team=view.liberoTeam,root=$('liberoChoices');root.replaceChildren();$('liberoQuestion').textContent=`${a.review_wizard?.team_names?.[team]??(team==='near'?'Squadra vicina':'Squadra lontana')}: quale atleta è il libero già in campo?`;
  for(const p of a.athletes.players.filter(p=>p.team===team)){const b=button(playerLabel(a,p),()=>answerLibero(p.id),root);b.dataset.athleteId=p.id;}
 }
 function answerLibero(id){change(a=>{chooseLibero(a,view.liberoTeam,id,$('liberoReplacement').value===''?null:Number($('liberoReplacement').value));remember();finishLibero();});}
 function pendingIssues(a,index){return frameIssues(a,index).filter(i=>!view.skipped?.includes(i.id));}
 function renderIssue(a,index){
  const issue=view.manualTarget?null:pendingIssues(a,index)[0];view.issue=issue?.id??null;view.track=issue?.track_id??null;if(!view.manualTarget)view.target=issue?.athlete_id??null;
  $('draftConflictTask').hidden=issue?.kind!=='draft';$('lossTask').hidden=!issue||issue.kind==='draft';$('frameDoneTask').hidden=!!issue;
  if(issue?.kind==='draft'){
   const chosen=a.athletes.players.find(p=>p.id===issue.chosen_athlete_id),old=a.athletes.players.find(p=>p.id===issue.draft_athlete_id);
   $('referenceConflictDescription').textContent=`La vecchia bozza manual_visual_draft indica ${playerLabel(a,old)} (${old.id}); ${issue.chosen_source==='human'?'la tua conferma indica':'la continuità della tua conferma propone'} ${playerLabel(a,chosen)} (${chosen.id}) per la stessa persona. La scelta umana resta conservata. La bozza è da rivedere e non è ground truth.`;
  }else if(issue){const p=a.athletes.players.find(p=>p.id===issue.athlete_id);$('exceptionTarget').textContent=`${issue.kind==='lost'?'Persa':'Collegamento in conflitto'}: ${playerLabel(a,p)}`;}
  else{$('frameDoneDescription').textContent=`Nessuna altra perdita o conflitto da esaminare in questa immagine. ${a.athletes.observations.filter(o=>o.frame===index&&o.source==='iou_proposal'&&o.track_id!==null).length} associazioni restano proposte, non conferme. Puoi proseguire senza ripetere tutte le scelte.`;}
  const root=$('missingIdentities');root.replaceChildren();for(const p of summary(a,index).filter(p=>p.status==='unknown'))button(playerLabel(a,p),()=>{remember();view.mode='issues';view.target=p.id;view.manualTarget=true;refresh();},root);
  if(view.manualTarget&&view.target){$('lossTask').hidden=false;$('frameDoneTask').hidden=true;$('exceptionTarget').textContent='Da cercare: '+playerLabel(a,a.athletes.players.find(p=>p.id===view.target));}
 }
 function renderSummary(a,index){
  const root=$('identitySummary');root.replaceChildren();for(const team of ['near','far']){const group=node('div');group.append(node('h3',teamName(a,team)));
   for(const p of summary(a,index).filter(p=>p.team===team)){const card=node('div',undefined,'summary-card '+p.status);card.append(node('strong',playerLabel(a,p)),node('p',p.label+(p.track_id?' · T'+p.track_id:'')));
    if(p.track_id)button('Rivedi',()=>jump('person',{track:p.track_id}),card);if(p.track_id)button('Libera collegamento',()=>change(()=>markUnlocated(a,index,p.id,'da rivedere')),card);group.append(card);
   }root.append(group);}
  const count=draftConflicts(a).length;$('wizardConflicts').textContent=count?`${count} conflitti con bozze conservati per la revisione dei riferimenti. Nessuna bozza è stata promossa a ground truth.`:'Le proposte restano distinte dalle conferme. Non occorrono dodici riquadri.';
 }
 function frameChange(i){
  const {analysis:a,index}=state();if(i<0||i>=a.frames.length)return;remember();view.frame=i;view.mode='issues';view.track=null;view.target=null;view.manualTarget=false;view.skipped=[];seek(i);
 }
 function show(){
  const {analysis:a,index}=state();$('reviewWizard').hidden=!a;if(!a)return;if(view.mode!=='lineup')courtSetup.cancel();prepareReview(a);$('startStep').hidden=true;courtSetup.updateEntry();
  if(index>=0&&view.frame!==index){remember();view.frame=index;view.mode=view.mode==='lineup'?'lineup':'issues';view.boardTrack=null;view.numberDraft=null;view.track=null;view.target=null;view.manualTarget=false;view.skipped=[];}
  $('wizardUnavailable').hidden=index>=0;if(index<0){$('wizardMedia').hidden=true;for(let i=0;i<5;i++)$('wizardPanel'+i).hidden=true;persist();return;}
  if(view.mode==='person'&&!current()){view.track=pendingPeople(a,index,{proposalsOnly:view.proposalsOnly})[0]?.track_id??null;if(view.track===null)view.mode='issues';}
  view.step=modeStep[view.mode]??1;for(let i=0;i<5;i++)$('wizardPanel'+i).hidden=i!==view.step;
  $('reviewWizard').dataset.mode=view.mode;
  const phase=['lineup','libero'].includes(view.mode)?0:view.mode==='person'?1:2;
  for(let i=0;i<3;i++){const item=$('reviewPhase'+i);item.dataset.state=i===phase?'current':i<phase?'previous':'upcoming';item.setAttribute('aria-current',i===phase?'step':'false');}
  if(view.mode==='lineup')roster(a);if(view.mode==='libero')renderLibero(a);if(view.mode==='person')renderPerson(a,index);if(view.mode==='issues')renderIssue(a,index);if(view.mode==='summary')renderSummary(a,index);
  $('wizardMedia').hidden=!(view.mode==='lineup'||view.mode==='person'||view.mode==='issues'&&(view.track!==null||view.target!==null));
  $('framePreviewHeading').textContent=view.mode==='lineup'?'Fotogramma di riferimento':'Nel campo';
  $('courtFrameNavigation').hidden=view.mode!=='lineup';
  $('lineupPhotoStatus').hidden=view.mode!=='lineup';$('choosePersonDetails').hidden=view.mode!=='person';$('expandFrame').hidden=view.mode==='lineup';
  $('cropLayout').hidden=false;$('personPicker').hidden=view.mode!=='person';if(view.mode==='person')select(view.track);capture();
  const titles={lineup:'Riconosci le maglie sul campo',libero:'Indica esplicitamente il libero',person:'Chi è questa persona?',issues:view.issue?'Risolvi questa eccezione':'Immagine controllata: puoi proseguire',summary:'Riepilogo delle identità'};
  $('wizardTitle').textContent=titles[view.mode];$('wizardFrame').textContent=`Immagine ${index+1} di ${a.frames.length} · ${a.frames[index].t.toFixed(3)} s`;
  $('wizardBack').disabled=!view.back?.length;$('wizardNext').hidden=!['lineup','issues','summary'].includes(view.mode)||view.mode==='issues'&&(!!view.issue||view.manualTarget);
  $('wizardNext').textContent=view.mode==='lineup'?'Inizia la revisione →':'Immagine successiva →';$('wizardNext').disabled=view.mode!=='lineup'&&index>=a.frames.length-1;
  $('nextReviewFrame').disabled=index>=a.frames.length-1;$('previousReviewFrame').disabled=index===0;
  $('reviewLibero').hidden=metadata(a).input_mode==='court_numbers';
  $('wizardSkip').hidden=view.mode==='summary';$('reviewIssueCount').textContent=`${draftConflicts(a).length} conflitti con bozze · ${summary(a,index).filter(p=>p.status==='proposed').length} proposte`;
  sync();$('wizardUndo').disabled=history.length===0;
  try{$('restorePreviousWork').disabled=!storage?.getItem(archiveKey);}catch{$('restorePreviousWork').disabled=true;}
 }
 const screenGeometry=()=>({video:frameScreen(),container:$('frameMapSurface').getBoundingClientRect(),camera:previewWindow(activePreview())});
 const screenPoint=e=>{const {video:r,camera:c}=screenGeometry();return [c.x+(e.clientX-r.left)/r.width*c.width,c.y+(e.clientY-r.top)/r.height*c.height];};
 courtSetup=mountCourtSetup({state,view:()=>view,change,refresh,seek,notice,persist,screenPoint,screenGeometry,redraw:drawPreview,enterSetup:()=>jump('lineup'),focus:track=>{view.track=track;const d=current();if(d)view.lineupPreview=personPreview(d.bbox);select(track);}});
 new ResizeObserver(drawPreview).observe(context);
 $('reviewWizard').onkeydown=e=>{if(e.key==='Escape'&&courtSetup.calibrating()){e.preventDefault();$('courtCancelCalibration').click();}};
 $('wizardBack').onclick=back;
 $('wizardUndo').onclick=()=>{const before=history.pop();if(!before)return;replace(JSON.parse(before.data));view=before.view;loaded=state().analysis;last=dataString(loaded);if(state().index!==view.frame)seek(view.frame);else refresh();notice('Ultima operazione annullata; sei tornato alla scelta precedente.');};
 $('wizardNext').onclick=()=>{if(view.mode==='lineup'){courtSetup.cancel();remember();view.mode='person';askLibero();refresh();}else frameChange(state().index+1);};
 $('wizardSkip').onclick=()=>{if(view.mode==='libero'){answerLibero('unknown');return;}if(view.mode==='person'){view.skipped??=[];view.skipped.push(`${state().index}:${view.track}`);advancePerson();refresh();}else if(view.mode==='issues'&&view.issue){view.skipped??=[];view.skipped.push(view.issue);view.manualTarget=false;refresh();}else if(view.mode==='lineup'){$('wizardNext').onclick();}else frameChange(state().index+1);};
 for(const [id,kind] of [['classOutside','outside'],['classUnclear','unclear']])$(id).onclick=()=>change(a=>{classifyPerson(a,state().index,view.track,kind);advancePerson();});
 $('keepHumanChoice').onclick=()=>change(a=>{acknowledgeDraft(a,view.issue);remember();});
 $('liberoNone').onclick=()=>answerLibero(null);$('liberoUnknown').onclick=()=>answerLibero('unknown');
 $('findPerson').onclick=()=>edit('wizard-pick');$('manualFallback').onclick=()=>edit('wizard-add');
 for(const [id,reason] of [['hiddenPerson','nascosta'],['offscreenPerson','fuori immagine'],['unknownPerson','posizione sconosciuta']])$(id).onclick=()=>change(a=>{markUnlocated(a,state().index,view.target,reason);remember();view.target=null;view.manualTarget=false;});
 $('nextReviewFrame').onclick=()=>frameChange(state().index+1);$('previousReviewFrame').onclick=()=>frameChange(state().index-1);
 $('reviewAllPeople').onclick=()=>jump('person',{track:(pendingPeople(state().analysis,state().index)[0]??people(state().analysis,state().index)[0])?.track_id??null});
 $('reviewProposals').onclick=()=>jump('person',{track:pendingPeople(state().analysis,state().index,{proposalsOnly:true})[0]?.track_id??null,proposalsOnly:true});
 $('openCourtNumbers').onclick=()=>{const track=view.track;jump('lineup',{track});view.boardTrack=track;const d=current();if(d)view.lineupPreview=personPreview(d.bbox);refresh();};
 $('reviewLibero').onclick=()=>{$('reviewTools').open=false;remember();view.returnAfterLibero={mode:view.mode,track:view.track};view.liberoTeam='near';view.mode='libero';refresh();};
 for(const [id,mode] of [['wizardStep0','lineup'],['wizardStep1','person'],['wizardStep2','person'],['wizardStep3','issues'],['wizardStep4','summary']])$(id).onclick=()=>jump(mode,{proposalsOnly:id==='wizardStep2'});
 $('expandFrame').onclick=()=>{const expanded=$('framePreviewWrap').classList.toggle('expanded');$('expandFrame').setAttribute('aria-expanded',String(expanded));$('expandFrame').textContent=expanded?'Riduci campo':'Espandi campo';};
 $('frameZoomIn').onclick=()=>zoomFrame(.5);$('frameZoomOut').onclick=()=>zoomFrame(-.5);
 $('frameFit').onclick=()=>setPreview({zoom:1,cx:.5,cy:.5});
 $('frameCenterPerson').onclick=()=>{const d=current();if(d)setPreview(personPreview(d.bbox));};
 $('framePanLeft').onclick=()=>panFrame(-.2,0);$('framePanRight').onclick=()=>panFrame(.2,0);
 $('framePanUp').onclick=()=>panFrame(0,-.2);$('framePanDown').onclick=()=>panFrame(0,.2);
 $('frameMove').onclick=()=>{view.frameMove=view.frameMove===false;frameDrag=null;drawPreview();persist();};
 context.onpointerdown=e=>{if(view.frameMove===false||previewWindow(activePreview()).zoom<=1||e.button!==undefined&&e.button!==0)return;
  const r=frameScreen();if(e.clientX<r.left||e.clientX>r.left+r.width||e.clientY<r.top||e.clientY>r.top+r.height)return;
  frameDrag={x:e.clientX,y:e.clientY,camera:previewWindow(activePreview()),rect:r};context.setPointerCapture(e.pointerId);drawPreview();};
 context.onpointermove=e=>{if(!frameDrag)return;const {x,y,camera:c,rect:r}=frameDrag;setPreview({...c,cx:c.cx-(e.clientX-x)/r.width*c.width,cy:c.cy-(e.clientY-y)/r.height*c.height},false);};
 const stopFrameDrag=()=>{if(frameDrag){frameDrag=null;drawPreview();persist();}};
 context.onpointerup=stopFrameDrag;context.onpointercancel=stopFrameDrag;
 context.onwheel=e=>{const r=frameScreen(),anchor=[(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height];if(anchor.some(v=>!Number.isFinite(v)||v<0||v>1)||!e.deltaY)return;
  e.preventDefault();setPreview(zoomPreview(activePreview(),previewWindow(activePreview()).zoom+(e.deltaY<0?.5:-.5),anchor),false);clearTimeout(wheelSave);wheelSave=setTimeout(persist,180);};
 context.ondblclick=e=>{const r=frameScreen();e.preventDefault();zoomFrame(.5,[(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height]);};
 context.onkeydown=e=>{const keys={'+':()=>zoomFrame(.5),'=':()=>zoomFrame(.5),'-':()=>zoomFrame(-.5),'0':()=>$('frameFit').onclick(),ArrowLeft:()=>panFrame(-.2,0),ArrowRight:()=>panFrame(.2,0),ArrowUp:()=>panFrame(0,-.2),ArrowDown:()=>panFrame(0,.2)};if(keys[e.key]){e.preventDefault();keys[e.key]();}};
 $('wizardExport').onclick=()=>{persist();return exportJSON();};
 $('restoreWork').onclick=()=>{try{const work=readSaved(storage);if(work)restore(work);}catch(e){notice('Ripristino non riuscito: '+e.message);}};
 $('restorePreviousWork').onclick=()=>{try{const work=readSaved({getItem:()=>storage.getItem(archiveKey)});if(!work)return;const current=storage.getItem(SAVE_KEY);if(current)storage.setItem(archiveKey,current);restore(work);}catch(e){notice('Ripristino precedente non riuscito: '+e.message);}};
 $('changeSource').onclick=()=>{$('startStep').hidden=false;$('reviewWizard').hidden=true;};
 return {
  show,
  selectPerson(track){view.track=track;view.mode='person';},
  open(resume=null){const a=state().analysis;prepareReview(a);autosaveBlocked=false;
   if(!resume&&storage)try{const old=storage.getItem(SAVE_KEY);if(old&&dataString(JSON.parse(old).analysis)!==dataString(a))storage.setItem(archiveKey,old);}catch{autosaveBlocked=true;}
   view=resume?.flow===2?structuredClone(resume):resumeCursor(a);
   if(resume&&resume.flow!==2){view.frame=resume.frame;view.track=resume.track??view.track;view.mode=({0:'lineup',1:'person',2:'person',3:'issues',4:'summary'})[resume.step]??view.mode;}
   view.back??=[];view.skipped??=[];if(view.mode!=='lineup'&&view.mode!=='libero')askLibero();metadata(a).media={...state().media};history=[];loaded=a;last=dataString(a);lastView=structuredClone(view);$('restoreNotice').hidden=true;return view;},
  ready(){if(state().analysis)show();},
  pick(point){const {analysis:a,index,offset,video,matched}=state();if(!frameReady(a,index,offset,video,matched)){notice('Attendi il fotogramma corrispondente.');return;}const d=personAt(a,index,point);if(d)jump('person',{track:d.track_id,target:view.target});else notice('Nessun rilevamento in questo punto: il clic non segmenta. Usa il fallback manuale se necessario.');},
  added(track){const {analysis:a,index}=state();if(view.target)confirmPerson(a,index,track,view.target,null);view.lastAssigned=view.target?{frame:index,athlete_id:view.target,track_id:track}:null;view.target=null;view.manualTarget=false;view.track=null;view.mode='issues';},
 };
}
