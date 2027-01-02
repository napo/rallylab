import {compactLabels} from './compact-labels.mjs';
import {proposeWorkflowTracking,trackingQueue,markTrackingMissing} from './workflow-tracking.mjs';
import {previewLineup,recoverLineup} from './lineup-recovery.mjs';
import {initializeReview} from './tracking.mjs';
import {ensureAthletes} from './athletes.mjs';
import {previewWindow,zoomPreview,personPreview} from './review-wizard.mjs';
import {fieldOverlay,moveFieldCorner} from './court-setup.mjs';
import {proposeCourt,netPosts,courtLines,netGeometry,detectNet,clipSegment,netDrawSegments} from './court-proposal.mjs';
import {parseBall,ballAt,ballTrail,ballLabel,ballChunks,mergeBall,ballSegments,ballProgress,ballResumePlan} from './ball.mjs';
import {parsePersonProposals,proposalsAt,applyPersonProposals} from './person-proposals.mjs';
import {proposeContacts,mergeContactProposals,manualContact,applyContactReview,retimeContact,contactsToCSV,contactsToDVW,CONTACT_ACTIONS,REVIEW_STATES} from './contact-proposals.mjs';
import {enrichContacts,normalizeDirection} from './touch-direction.mjs';
import {proposeTouchSkills} from './touch-skills.mjs';
import {canReplayTouch,touchReplayAt,paintTouchReplay} from './touch-replay.mjs';
import {ACTIONS,RATINGS,SKILLS} from './evidence.mjs';
import {evaluationOptions,evaluationInfo,ZONE_SEMANTICS,contextWindow,rallyRows} from './scouting-profile.mjs';
import {makeTimeReference} from './time-reference.mjs';
import {defaultRallyRange,clampRallyRange} from './rally-range.mjs';
import {STEP_TARGETS,reachableSteps,touchShortcut,friendlyJobError} from './step-navigation.mjs';
import {describeVideoError,verifiedDecodeFailure,createProxyAttemptTracker,isBlankImageData} from './video-open.mjs';
import {createJobIsolation,createJobUiState} from './job-isolation.mjs';
import {createJobFeedback,modelFeedback,jobFeedback,courtFeedback,createEtaTracker,MODEL_NAMES} from './job-feedback.mjs';
import {frameSampleTimes,grayscaleFromImage,isBlankSample,rankFrameSuggestions,frameScanFeedback,formatFrameTime,FRAME_SCAN_SECONDS} from './frame-suggestions.mjs';
import {reviewReport} from './review-data.mjs';
import {runBrowserBall,runBrowserPerson,cancelBrowserModels} from './browser-models.mjs';
import {exportTracking} from './tracking-workflow.mjs';
import {personReviewLayout} from './person-review-layout.mjs';
import {nextPlaybackTime,playbackLimitReached,NATIVE_PLAY_TICK_MS} from './media-playback.mjs';
import {createRallyQueue,rallyRequestDecision,jobLabel} from './rally-queue.mjs';
import {courtOrientationProposal,resolveCourtOrientation,mapViewTransform,rotateMapRotation,mapTeamPositions} from './court-orientation.mjs';
import {WORKFLOW_KEY,PHASES,TITLES,visibleStep,newManualVideo,workflow,currentFrame,currentPerson,currentIdentity,identityList,framePreview,frameProgress,reviewFrame,chooseFrame,calibrationDraft,confirmCalibration,selectPerson,identify,markNonPlayer,restorePerson,markUnrecognizable,positionDraft,placeOnMap,placeOnPhoto,confirmPosition,savePersonReview,framePeopleReview,unprojectablePeople,mappedPeople,record,personCard,jerseySuggestions,adjacentPerson,associationCandidates,decidePersonLink,personQuestion,identityUsage,peopleReviewCompletion,nextPendingPersonAcrossFrames,personReviewed} from './tracking-workflow.mjs';

const $=id=>typeof document==='undefined'?{textContent:'',hidden:true,disabled:false,dataset:{},style:{},children:[],firstChild:null,parentElement:null,setAttribute(){},append(){},replaceChildren(){},insertBefore(){},addEventListener(){},removeEventListener(){},getBoundingClientRect:()=>({left:0,top:0,width:0,height:0})}:document.getElementById(id),video=$('wfVideo'),photo=$('wfPhoto'),map=$('wfMap'),frameOverlay=$('wfFrameOverlay');
let trackingIssue=null,guidedStep=null,guidedKey=null,touchDecision=null,touchFormKey=null,touchPlayUntil=null,mediaRate=1,playToken=0,touchPlayTimer=null,touchContextStart=null,touchHighlight=false,touchHighlightTimer=null;
let touchSkillsCache=null,touchDraftFromProposal=false;
let replayTouchId=null,replayReviewDirty=false;
let courtProposalFor=null,lastMedianImage=null,courtBackground=null;
let frameSuggestions=[],frameScanFor=null,frameScanRunning=false,frameScanCancel=false,frameScanToken=0;
let videoBroken=false,pendingNative=null,nativeFrame=null,nativeLoadToken=0,nativePlayTimer=null,nativeSeekTimer=null,frameCacheStatus=null;
// Conversion isolation + one-attempt guard: a conversion job belongs to
// the project/video it started from; changing project/video invalidates
// it and late results are ignored. Applying the result never resets the
// single automatic attempt for that file.
const proxyAttempts=createProxyAttemptTracker();let videoJobToken=0,blackProbe=null;
let explicitPersonSelection=false;
let ballAutoKey=null,ballAutoAttempted=null,ballCancelRequested=false,ballPauseRequested=false,ballRetryTimer=null,browserAbort=null;
let personAutoKey=null,personRetryTimer=null,personAutoToken=0;
let lineupCandidate=null,selectedCrop=null,cropToken=0;const cropImageCache=new Map();
let analysis=null,media=null,file=null,objectURL=null,storage=null,history=[],saveBlocked=false,drag=null,formKey=null,team='near',participation='undetermined',restorable=null,restorableSavedAt=null,wheelTimer=null,touchPanelCollapsed=false,mapDrag=null,suppressMapClick=false;
// Home screen first: no elaboration (models included) starts before
// the user chooses new video / open JSON / continue last work.
let homeVisible=true,modelsStarted=false,rallyRunning=false,rallyStage=null;
try{storage=window.localStorage;}catch{}
const w=()=>analysis?workflow(analysis):null;
// Net is optional and OFF by default: only an explicit toggle enables
// detection/drawing. Court, people and ball work without it; ball
// bridges then run without a net constraint, declared in the UI.
const netEnabled=()=>w()?.net_enabled===true;
function syncNetToggle(){const on=netEnabled(),box=$('wfNetEnabled');if(box)box.checked=on;const controls=$('wfNetControls');if(controls)controls.hidden=!on;(typeof document==='undefined'?[]:document.querySelectorAll?.('.net-legend')??[])?.forEach(el=>el.hidden=!on);if(!on)for(const id of ['wfNet0','wfNet1','wfPost0','wfPost1']){const h=$(id);if(h)h.hidden=true;}}
const matched=()=>!!analysis&&(media?.kind==='demo'||!!file&&file.name===analysis.video_name&&file.size===analysis.video_size);
const phase=()=>!analysis||!matched()?'video':w().phase;
// Desktop no-full-copy preview: if WebKitGTK renders the original black,
// nativeFrame holds one FFmpeg JPEG still at a time (small capped cache).
// Models always read the original file; no whole-video proxy is created.
const mediaDuration=()=>nativeFrame?.duration??pendingNative?.duration??video.duration;
const mediaWidth=()=>nativeFrame?.width??pendingNative?.width??video.videoWidth;
const mediaHeight=()=>nativeFrame?.height??pendingNative?.height??video.videoHeight;
const mediaTime=()=>nativeFrame?nativeFrame.time:video.currentTime;
const mediaPaused=()=>nativeFrame?nativeFrame.paused:video.paused;
const mediaSeeking=()=>nativeFrame?nativeFrame.loading:video.seeking;
const mediaSource=()=>nativeFrame?.image||video;
// Canvas diagnostics: report phase + source kind only, never base64.
// Asset-protocol video/images taint the canvas on Linux WebKitGTK;
// data-URL stills and blob video are same-origin and readable.
function canvasSourceKind(source){
 const src=source?.currentSrc||source?.src||'';
 const tag=source?.tagName?.toLowerCase()||'unknown';
 const kind=src.startsWith('data:')?'data-url':src.startsWith('blob:')?'blob':/^(asset:|https?:\/\/asset\.localhost)/.test(src)?'asset-url':src?'other-url':'no-src';
 return `${tag}:${kind}`;
}
function readCanvasPixels(ctx,width,height,phase,source){
 try{return ctx.getImageData(0,0,width,height);}
 catch(e){
  const kind=canvasSourceKind(source);
  console.error('[rallylab canvas]',phase,kind,e?.stack||e);
  const err=new Error(`${e.message||e} [fase=${phase}, sorgente canvas=${kind}]`);
  err.cause=e;err.canvasPhase=phase;err.canvasSourceKind=kind;throw err;
 }
}
const decoded=()=>nativeFrame?!!nativeFrame.image&&!nativeFrame.loading:!videoBroken&&!video.error&&video.readyState>=2&&mediaWidth()>0&&!mediaSeeking();
const ready=()=>matched()&&decoded()&&currentFrame(analysis)&&Math.abs(mediaTime()+media.offset-w().time)<.075;
// Zoom/pan readiness: in rally/touches the media sits at the rally or
// contact time, not at the person-frame time ready() checks, so wheel
// and drag must not be gated on that frame. Matched+decoded is enough;
// zooming never changes timestamp, calibration or annotations.
const photoReady=()=>matched()&&decoded()&&(['rally','touches'].includes(phase())||ready());
const formatBytes=n=>!Number.isFinite(n)?'—':n<1024?`${n} B`:n<1024**2?`${(n/1024).toFixed(0)} KiB`:`${(n/1024**2).toFixed(1).replace('.',',')} MiB`;
function renderFrameCache(){
 const el=$('wfFrameCache'),button=$('wfClearFrameCache');if(!el)return;
 const desktop=!!window.__TAURI__;el.hidden=!desktop;if(button)button.hidden=!desktop;
 if(!desktop)return;
 const st=frameCacheStatus;
 el.textContent=st?`Cache fotogrammi desktop: ${formatBytes(st.bytes)} in ${st.files} JPEG (tetto ${formatBytes(st.limit_bytes)}). Nessuna copia intera del video.${st.legacy_proxy_bytes?` Vecchie copie intere da versioni precedenti: ${formatBytes(st.legacy_proxy_bytes)}.` : ''}`:'Cache fotogrammi desktop: solo JPEG su richiesta, tetto 64 MiB. Nessuna copia intera del video.';
}
async function refreshFrameCache(){if(!window.__TAURI__)return;try{frameCacheStatus=await window.__TAURI__.core.invoke('video_frame_cache_status');}catch{}renderFrameCache();}
// One playback controller for <video> and the native FFmpeg stills
// preview: same rate, same stop limit (touchPlayUntil). Pause, moment
// change and screen change bump playToken and clear every timer, so a
// late timer or still load can never restart playback on its own.
function stopPlayback(){
 playToken++;touchPlayUntil=null;
 clearInterval(nativePlayTimer);nativePlayTimer=null;
 clearTimeout(touchPlayTimer);touchPlayTimer=null;
 if(nativeFrame)nativeFrame.paused=true;else video.pause?.();
}
function pauseMedia(){stopPlayback();}
function playMedia(rate=1){
 mediaRate=Number.isFinite(rate)&&rate>0?rate:1;
 video.playbackRate=mediaRate;
 const token=++playToken;
 if(!nativeFrame){video.play?.();return;}
 nativeFrame.paused=false;clearInterval(nativePlayTimer);
 // Honest stills preview (about 4 fps), not a transcoded player:
 // each tick advances rate * tick of media time and stops exactly
 // at the limit, like the video path checks in ontimeupdate.
 nativePlayTimer=setInterval(()=>{
  if(token!==playToken||!nativeFrame||nativeFrame.paused)return;
  const step=nextPlaybackTime({time:mediaTime(),rate:mediaRate,limit:touchPlayUntil,duration:mediaDuration()});
  loadNativeFrame(step.time);
  if(step.stop){if(!restartTouchContext()){stopPlayback();syncVideoNav();}}
 },NATIVE_PLAY_TICK_MS);
}
function restartTouchContext(){
 // Loop only the user-set context window, only in the touches screen.
 if(phase()!=='touches'||!$('wfTouchLoop')?.checked||touchContextStart===null)return false;
 const limit=touchPlayUntil,rate=mediaRate;
 seek(touchContextStart);touchPlayUntil=limit;
 const token = playToken;
 touchPlayTimer=setTimeout(()=>{touchPlayTimer=null;if(token === playToken)playMedia(rate);},80);
 return true;
}
function checkPlaybackLimit(){
 if(playbackLimitReached(mediaTime(),touchPlayUntil)){if(restartTouchContext())return true;stopPlayback();syncVideoNav();return true;}
 return false;
}
const message=text=>{$('wfMessage').textContent=text;};
const feedbackBar=createJobFeedback({root:$('wfJobFeedback'),title:$('wfJobTitle'),stage:$('wfJobStage'),bar:$('wfJobBar'),percent:$('wfJobPercent'),detail:$('wfJobDetail'),live:$('wfJobLive'),cancel:$('wfJobCancel')});
let activeFeedbackJob=null;
// Person/ball jobs are bound to the exact project+video they started
// from. Changing project/video cancels and invalidates them; any late
// result is ignored instead of landing in the project now on screen.
const jobIsolation=createJobIsolation();
const currentVideo=()=>analysis?{name:analysis.video_name,size:analysis.video_size,offset:media?.offset??0}:null;
const jobCurrent=job=>jobIsolation.isCurrent(job,analysis,currentVideo());
// Controls/feedback of the invalidated job are restored immediately on
// project/video change; the old job's finally is identity-guarded in
// jobUi.finish(), so it cannot disturb a new job already started.
const jobUi=createJobUiState({
 runButtons:[$('wfRunPerson'),$('wfRunBall')],
 cancelButtons:[$('wfCancelJob'),$('wfCancelJob2'),$('wfJobCancel')],
 hideFeedback:()=>feedbackBar.hide(),
 resetStatus:kind=>{
  if(kind==='ball'){$('wfBallInfo').textContent='';setBallStatus('Traiettorie non ancora calcolate.','idle');}
  if(kind==='person')$('wfPersonInfo').textContent='';
 }
});

// --- Home screen + rally queue -------------------------------------
const STEP_LABELS={video:'Video',frame:'Fotogramma',calibrate:'Campo',person:'Persone',identity:'Persone',map:'Persone',ball:'Palla',people_done:'Persone completate',rally:'Scelta scambio',touches:'Tocci da verificare',summary:'Riepilogo ed esporta',review:'Controlla tutto'};
function ensureModelsStarted(){
 if(modelsStarted)return;modelsStarted=true;
 // Model preparation is an elaboration: it starts only after the
 // user has chosen from the home screen, never before.
 refreshModels();
}
function leaveHome(){
 if(!homeVisible)return;
 homeVisible=false;ensureModelsStarted();
}
function lastWork(){
 if(analysis)return{work:analysis,savedAt:restorableSavedAt,open:true};
 if(restorable)return{work:restorable,savedAt:restorableSavedAt,open:false};
 return null;
}
function renderHome(){
 const last=lastWork(),info=$('wfHomeContinueInfo'),button=$('wfHomeContinue');
 if(!last){info.textContent='Nessun lavoro salvato su questo dispositivo.';button.disabled=true;return;}
 let step='Video';try{step=STEP_LABELS[workflow(last.work).phase]??'Video';}catch{}
 const when=last.savedAt?new Date(last.savedAt).toLocaleString('it-IT'):'data non registrata';
 info.textContent=`Video: ${last.work.video_name||'senza nome'} · ultimo salvataggio: ${when} · passo raggiunto: ${step}.`+
  (last.open&&matched()?'':' Se serve, ti chiedo di riselezionare lo stesso video: tutte le annotazioni restano.');
 button.disabled=false;
}
const goHome=event=>{
 // Non-destructive: work, video, annotations and any running job stay
 // exactly as they are; Continue returns to the same step. The logo
 // is the same command, never a reload to another landing page.
 event?.preventDefault?.();
 stopPlayback();if(analysis)save();
 homeVisible=true;message('');render();
};
$('wfHome').onclick=goHome;
const brand=$('wfBrand');if(brand)brand.onclick=goHome;
$('wfHomeNew').onclick=()=>{leaveHome();render();$('wfVideoFile').click();};
$('wfHomeOpen').onclick=()=>{leaveHome();render();$('wfImport').click();};
$('wfHomeDemo').onclick=()=>$('wfDemo').click();
$('wfHomeContinue').onclick=async()=>{
 const last=lastWork();if(!last)return;
 if(last.open){
  leaveHome();
  message(matched()?'':`Riseleziona lo stesso video (${analysis.video_name}) per continuare: tutte le annotazioni sono conservate.`);
  render();return;
 }
 try{activate(restorable,await savedMedia(restorable),{restore:true});
  if(!matched())message(`Riseleziona lo stesso video (${analysis.video_name}) per continuare: tutte le annotazioni sono conservate.`);
 }catch(e){message(e.message);}
};
// Rally job status: waiting (queued, nothing computing for the rally
// yet) is always distinct from running people/ball, done, cancelled
// and error. The busy state is released by every job finally, so a
// queued request starts after completion, cancellation or error.
let rallyStatus={state:'idle',text:''};
function setRallyStatus(state,text){
 rallyStatus={state,text};syncRallyJobStatus();
}
function syncRallyJobStatus(){
 const el=$('wfRallyJobStatus');if(!el)return;
 el.textContent=rallyStatus.text;el.dataset.state=rallyStatus.state;
 const cancel=$('wfRallyQueueCancel');if(cancel)cancel.hidden=rallyStatus.state!=='waiting';
 const analyze=$('wfAnalyzeRally');
 if(analyze){const start=Number($('wfRallyStart')?.value),end=Number($('wfRallyEnd')?.value);analyze.disabled=rallyRunning||rallyStatus.state==='waiting'||!(Number.isFinite(start)&&Number.isFinite(end)&&end>start);}
 if(analysis&&phase()==='rally')updateFooter();
}
const rallyQueue=createRallyQueue({
 isBusy:()=>activeFeedbackJob,
 run:request=>{
  if(analysis!==request.owner){setRallyStatus('cancelled','Analisi scambio in attesa annullata: il lavoro è cambiato.');return;}
  $('wfRallyStart').value=request.start;$('wfRallyEnd').value=request.end;
  runRallyPeopleThenContacts({skipBall:request.skipBall,queued:true});
 },
 onStatus:(state,request)=>{
  if(state==='waiting')setRallyStatus('waiting',
   `In attesa di ${jobLabel(request.waitingFor)}: l’analisi dello scambio ${request.start}–${request.end} s è in coda e partirà da sola appena finisce. Non sta ancora calcolando persone o palla dello scambio.`);
  else if(state==='cancelled')setRallyStatus('cancelled','Analisi dello scambio in attesa annullata da te: nessuna elaborazione avviata.');
  else if(state==='dropped')setRallyStatus('cancelled','Analisi dello scambio in attesa annullata: il lavoro è cambiato.');
 },
});
$('wfRallyQueueCancel').onclick=()=>rallyQueue.cancel();

function invalidateJobs(){
 rallyQueue.drop();rallyRunning=false;rallyStage=null;syncRallyJobStatus();
 jobIsolation.invalidate();clearTimeout(personRetryTimer);clearTimeout(ballRetryTimer);
 personAutoToken++;ballCancelRequested=true;
 const invalidated=jobUi.invalidate();
 if(invalidated)activeFeedbackJob=null;
 else if(!activeFeedbackJob)feedbackBar.hide(); // stale terminal feedback from the previous project
 cancelNativeJob().catch(()=>{});
 if(invalidated)browserAbort=null;
}
let feedbackStep=null;
function placeJobFeedback(p){
 const parent={home:$('wfHomeScreen'),video:$('wfSource'),frame:$('wfFrameTask'),calibrate:$('wfCourtTask'),person:$('wfPersonTask'),ball:$('wfBallTask'),identity:$('wfIdentityTask'),map:$('wfMapTask'),review:$('wfReviewTask'),people_done:$('wfPeopleDoneTask'),rally:$('wfRallyTask'),touches:$('wfTouchTask'),summary:$('wfSummaryTask')}[p];
 const root=$('wfJobFeedback');
 // Finished notices belong to the step where they ended: only a job
 // still running follows the user to another step.
 if(feedbackStep!==null&&feedbackStep!==p&&root.dataset.state!=='running'&&!root.hidden)feedbackBar.hide();
 feedbackStep=p;
 if(parent&&root.parentElement!==parent)parent.insertBefore(root,parent.firstChild??null);
}
async function cancelNativeJob(){browserAbort?.abort();cancelBrowserModels();if(window.__TAURI__)await window.__TAURI__.core.invoke('cancel_analysis');}
$('wfJobCancel').onclick=()=>feedbackBar.requestCancel();
function save(){
 if(!analysis)return;clearTimeout(wheelTimer);wheelTimer=null;
 try{
  if(!storage||saveBlocked)throw Error('Esporta il JSON per conservare questo lavoro.');
  w().media={...media};restorableSavedAt=new Date().toISOString();restorable=analysis;storage.setItem(WORKFLOW_KEY,JSON.stringify({schema:'rallylab-workflow-save/1',analysis,saved_at:restorableSavedAt}));
  $('wfSaveStatus').textContent='Salvato su questo dispositivo';$('wfSaveStatus').dataset.error='false';
 }catch{$('wfSaveStatus').textContent='Salvataggio locale non riuscito: esporta il lavoro';$('wfSaveStatus').dataset.error='true';}
}
function action(fn){
 if(!analysis)return;const before=structuredClone(analysis);
 try{fn();workflow(analysis);if(JSON.stringify(before.corrections)!==JSON.stringify(analysis.corrections)){history.push(before);if(history.length>20)history.shift();}message('');render();return true;}
 catch(e){analysis=before;message(e.message);render();return false;}
}
function go(next){if(!analysis)return;const beforePhase=phase();stopPlayback();if(next==='identity'&&['person','ball','review'].includes(phase()))focusPerson(currentPerson(analysis));w().phase=next;formKey=null;message('');
 // Rally/touch screens never inherit the person zoom or old frame.
 // Entering touches from another screen must not inherit the person
 // zoom; moving between touch moments (or frames of one moment, which
 // never calls go) keeps the zoom and framed zone the user chose.
 if(['people_done','rally','summary'].includes(next)||next==='touches'&&beforePhase!=='touches')w().camera={zoom:1,cx:.5,cy:.5};
 if(next==='calibrate'){calibrationDraft(analysis);w().camera={zoom:1,cx:.5,cy:.5};}
 // Switch screens immediately: on desktop the FFmpeg still for the
 // seek loads asynchronously, and the previous screen must not stay
 // visible (with the phase already changed) while it loads or if a
 // newer load supersedes it. The still render follows when ready.
 if(next==='rally'){render();seek(Math.max(0,rallyReview().start-media.offset));return;}
 if(next==='touches'){const row=selectedContact();render();seek(Math.max(0,(row?.t??rallyReview().start)-media.offset));return;}
 if(next!=='frame'&&w().time!==null)seek(w().time-media.offset);else render();}
function seek(time){
 if(!Number.isFinite(time)||time<0){message('Indica un tempo valido nella clip.');return;}
 pauseMedia();
 if(nativeFrame){loadNativeFrame(Math.min(time,Math.max(0,mediaDuration()-.05)));return;}
 video.currentTime=time;render();
}
function setMediaTime(time){if(nativeFrame)loadNativeFrame(time);else video.currentTime=time;}
function resumeMediaTime(){
 const t=w().phase==='touches'?selectedContact()?.t??w().time:w().time;
 if(t!==null&&matched())setMediaTime(Math.max(0,t-media.offset));
}
function activate(input,nextMedia,{restore=false}={}){
 leaveHome();
 const next=structuredClone(input);initializeReview(next);ensureAthletes(next);workflow(next);
 let blocked=false;
 if(!restore&&storage)try{const old=storage.getItem(WORKFLOW_KEY);if(old&&JSON.stringify(JSON.parse(old).analysis)!==JSON.stringify(next))storage.setItem(WORKFLOW_KEY+'.previous',old);}catch{blocked=true;}
 invalidateJobs();videoJobToken++;blackProbe=null;trackingIssue=null;lineupCandidate=null;frameSuggestions=[];frameScanFor=null;frameScanCancel=true;frameScanToken++;$('wfLineupPreview').replaceChildren();$('wfLineupApply').hidden=true;
 analysis=next;media={...nextMedia};w().media={...media};history=[];saveBlocked=blocked;formKey=null;replayTouchId=null;
 // Choosing/opening a usable video completes the Video step: advance
 // automatically instead of asking for another click. Restored work keeps
 // its saved step; only a work still parked on Video moves to Fotogramma.
 if(matched()&&w().phase==='video')w().phase='frame';
 if(media.kind==='demo'){pendingNative=null;nativeFrame=null;file=null;if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null;}video.src='examples/clip-132-134.mp4';}
 if(w().time!==null&&matched())resumeMediaTime();
 else if(media.kind==='demo')video.currentTime=0;
 $('wfVideoName').textContent=analysis.video_name;
 message(matched()?'':'Apri il video originale '+analysis.video_name+' per riprendere il lavoro.');render();
}
async function isDemo(a){
 const response=await fetch('examples/reference/sample.json');if(!response.ok)return false;const bundled=await response.json();
 return a.video_name===bundled.video_name&&a.video_size===bundled.video_size&&JSON.stringify(a.raw_frames??a.frames)===JSON.stringify(bundled.raw_frames??bundled.frames);
}
function localMedia(a){
 const saved=a?.review_wizard?.workflow?.media;
 return {kind:'local',offset:saved?.kind==='local'&&Number.isFinite(saved.offset)&&saved.offset>=0?saved.offset:0};
}
async function savedMedia(a){return await isDemo(a)?{kind:'demo',offset:132}:localMedia(a);}
$('wfToggleTouchReplay').onclick=()=>{
 const row=selectedContact();if(!replayAvailable(row)||replayReviewDirty)return;
 replayTouchId=replayTouchId===row.id?null:row.id;
 syncTouchReplayPanel(row);drawPhoto();
};
$('wfTouchReplayView').onchange=()=>drawPhoto();
$('wfTouchReplaySeek').onclick=()=>{
 const row=selectedContact();if(replayAvailable(row))seek(makeTimeReference(media.offset).fileTime(row.t));
};
$('wfDemo').onclick=async()=>{try{const response=await fetch('examples/reference/sample.json');if(!response.ok)throw Error('Esempio non disponibile.');activate(await response.json(),{kind:'demo',offset:132});}catch(e){message(e.message);}};
$('wfImport').onchange=async()=>{
 try{const item=$('wfImport').files[0];if(!item)return;const data=JSON.parse(await item.text());initializeReview(data);ensureAthletes(data);workflow(data);
  activate(data,await savedMedia(data));
 }catch(e){message('Lavoro non aperto: '+e.message);}
};
function localVideo(){
 if(!file||!decoded()||!Number.isFinite(mediaDuration())||mediaDuration()<=0){message('Attendi il caricamento del video.');return;}
 const a=newManualVideo(file,mediaDuration(),mediaWidth(),mediaHeight());workflow(a).phase='frame';activate(a,{kind:'local',offset:0});
}
$('wfVideoFile').onchange=()=>{
 const chosen=$('wfVideoFile').files[0];if(!chosen)return;leaveHome();invalidateJobs();file=chosen;media=localMedia(matched()?analysis:null);videoBroken=false;pendingNative=null;nativeFrame=null;frameScanFor=null;
 if(objectURL)URL.revokeObjectURL(objectURL);objectURL=URL.createObjectURL(file);video.src=objectURL;
 $('wfVideoName').textContent=file.name;$('wfFfmpegOpen').hidden=true;message('Carico il video…');render();
};
$('wfNewVideo').onclick=localVideo;
function videoCanvasState(){
 try{
  if(!video.videoWidth||!video.videoHeight)return 'unknown';
  const c=document.createElement('canvas');c.width=160;c.height=Math.max(54,Math.round(160*video.videoHeight/video.videoWidth));
  const ctx=c.getContext('2d');ctx.drawImage(video,0,0,c.width,c.height);
  return isBlankSample({t:0,...grayscaleFromImage(readCanvasPixels(ctx,c.width,c.height,'sonda-video',video))})?'black':'readable';
 }catch(e){console.error('[rallylab canvas] sonda-video',canvasSourceKind(video),e?.stack||e);return 'tainted';}
}
const videoLooksBlack=()=>videoCanvasState()==='black';
function sourceLooksBlack(source=mediaSource()){
 try{
  const width=source?.naturalWidth||source?.videoWidth||mediaWidth(),height=source?.naturalHeight||source?.videoHeight||mediaHeight();
  if(!source||!width||!height)return true;
  const c=document.createElement('canvas');c.width=160;c.height=Math.max(54,Math.round(160*height/width));
  const ctx=c.getContext('2d');ctx.drawImage(source,0,0,c.width,c.height);
  return isBlankImageData(readCanvasPixels(ctx,c.width,c.height,'sonda-sorgente',source));
 }catch{return true;}
}
async function ensureChosenStill(frame){
 const target=Math.max(0,frame.t-media.offset);
 if(nativeFrame){
  if(!nativeFrame.image||nativeFrame.loading||Math.abs(nativeFrame.time-target)>.075)await loadNativeFrame(target);
  if(!nativeFrame?.image||nativeFrame.loading||Math.abs(nativeFrame.time-target)>.075||sourceLooksBlack(nativeFrame.image))throw Error(`fotogramma scelto a ${target.toFixed(1)} s non caricato dall’anteprima FFmpeg`);
  courtBackground={time:frame.t,source:nativeFrame.image,kind:'ffmpeg-still'};return courtBackground;
 }
 if(!nativeFrame&&Math.abs(video.currentTime-target)>.075)await seekOnce(target);
 if(sourceLooksBlack(video)){
  if(window.__TAURI__&&pendingNative&&enableNativeFrames('Il fotogramma scelto è nero nella WebView: carico lo still reale con FFmpeg prima della proposta campo.')){
   await loadNativeFrame(target);
   if(nativeFrame?.image&&!sourceLooksBlack(nativeFrame.image)){courtBackground={time:frame.t,source:nativeFrame.image,kind:'ffmpeg-still'};return courtBackground;}
  }
  courtBackground=null;throw Error(`fotogramma scelto a ${target.toFixed(1)} s nero o non caricato`);
 }
 courtBackground={time:frame.t,source:video,kind:'original-video'};return courtBackground;
}
async function extractNativeFrames(times,width){
 const frames=await window.__TAURI__.core.invoke('extract_video_frames',{times,width,videoName:file?.name||null,videoSize:file?.size||null});
 const last=frames.at(-1);
 if(last)frameCacheStatus={bytes:last.cache_bytes,files:last.cache_files,limit_bytes:last.cache_limit_bytes,legacy_proxy_bytes:frameCacheStatus?.legacy_proxy_bytes??0};
 renderFrameCache();return frames;
}
function loadImage(src){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('still FFmpeg non caricabile'));img.src=src;});}
// Native stills arrive as data URLs (same origin): drawing them on a
// canvas keeps getImageData readable. convertFileSrc asset URLs are a
// different origin and taint the canvas on Linux WebKitGTK
// ("The operation is insecure", 0 readable thumbnails). No CORS
// weakening and no global WebView protection disabled.
function loadNativeStill(frame){if(!frame?.data_url?.startsWith('data:image/jpeg;base64,'))throw Error('still FFmpeg senza data URL leggibile su canvas');return loadImage(frame.data_url);}
async function loadNativeScanImages(times,onProgress=()=>{}){
 const images=new Array(times.length).fill(null),errors=[];
 // Chunked extraction with per-frame fallback: one bad timestamp must
 // not kill all 61 proposals or hide the real FFmpeg error.
 for(let start=0;start<times.length;start+=6){
  const chunk=times.slice(start,start+6);
  try{
   const frames=await extractNativeFrames(chunk,320);
   if(frames.length!==chunk.length)throw Error(`FFmpeg ha restituito ${frames.length} still su ${chunk.length} richiesti`);
   await Promise.all(frames.map(async(frame,index)=>{images[start+index]=await loadNativeStill(frame);}));
  }catch(chunkError){
   for(let index=0;index<chunk.length;index++){
    try{
     const [frame]=await extractNativeFrames([chunk[index]],320);
     if(!frame)throw Error('nessuno still restituito');
     images[start+index]=await loadNativeStill(frame);
    }catch(e){errors.push(`${chunk[index].toFixed(1)} s: ${e.message||e}`);}
   }
   if(!images.some(Boolean)&&start===0&&errors.length===chunk.length)throw Error(`still FFmpeg non disponibili: ${errors[0]}`);
  }
  onProgress(Math.min(times.length,start+chunk.length),times.length);
 }
 return {images,errors};
}
async function loadNativeFrame(time){
 if(!nativeFrame)return false;
 const token=++nativeLoadToken;nativeFrame.time=Math.max(0,Math.min(time,Math.max(0,nativeFrame.duration-.05)));nativeFrame.loading=true;
 syncVideoNav();drawFrameOverlay();updateFooter();
 // Debounce scrubbing: extract only where the user settles.
 await new Promise(resolve=>{clearTimeout(nativeSeekTimer);nativeSeekTimer=setTimeout(resolve,nativeFrame.paused?120:0);});
 if(token!==nativeLoadToken||!nativeFrame)return false;
 try{
  const [frame]=await extractNativeFrames([nativeFrame.time],Math.max(1280,nativeFrame.width||0)); // original-resolution still: zoom shows real detail, never generated
  const image=await loadNativeStill(frame);
  if(token!==nativeLoadToken||!nativeFrame)return false;
  nativeFrame.image=image;nativeFrame.presentedTime=frame.time??nativeFrame.time;nativeFrame.loading=false;videoBroken=false;
  if(analysis)renderCoverage();
  render();return true;
 }catch(e){
  if(token===nativeLoadToken&&nativeFrame){nativeFrame.loading=false;proxyAttempts.fail(file);message('Conversione non riproducibile, mi fermo senza ulteriori tentativi. FFmpeg non riesce a estrarre questo fotogramma: '+String(e)+' Fotogrammi e proposte già presenti non vengono cancellati.');render();}
  return false;
 }
}
function enableNativeFrames(reason,token=videoJobToken){
 if(!pendingNative||token!==videoJobToken)return false; // stale job: ignore
 const sourceFile={name:pendingNative.name,size:pendingNative.size};
 if(!proxyAttempts.begin(sourceFile)){
  feedbackBar.finish({title:'Video desktop',stage:'Conversione già tentata per questo file: mi fermo, niente cicli.',fraction:null,detail:'Originale, fotogrammi, calibrazione e annotazioni sono conservati. Riapri il file o usa la versione web per riprovare.',state:'error'});
  message('Conversione già tentata per questo file: mi fermo con questa diagnostica, senza convertire o ricaricare in ciclo.');return false;
 }
 proxyAttempts.applyVideoProxy(sourceFile); // keeps attempts=1
 const out=pendingNative;
 const same=analysis&&analysis.video_name===out.name&&analysis.video_size===out.size;
 if(!same){analysis=null;frameSuggestions=[];frameScanFor=null;}
 file={name:out.name,size:out.size,type:'video/mp4'};media=localMedia(same?analysis:null);
 const target=same?(w().phase==='touches'?selectedContact()?.t??w().time:w().time):null;
 nativeFrame={duration:out.duration,width:out.width,height:out.height,time:target===null?0:Math.max(0,target-media.offset),paused:true,loading:true,image:null};
 videoBroken=false;video.pause();video.removeAttribute('src');video.load?.();
 $('wfVideoName').textContent=`${out.name} · originale ${out.width}×${out.height}, codec ${out.codec||'sconosciuto'} · anteprima a fotogrammi FFmpeg, nessuna copia intera`;
 $('wfFfmpegOpen').hidden=true;
 if(!analysis){const a=newManualVideo(file,out.duration,out.width,out.height);workflow(a).phase='frame';activate(a,{kind:'local',offset:0});}
 else if(w().phase==='video')w().phase='frame';
 feedbackBar.finish({title:'Video senza copia intera',stage:reason,fraction:1,detail:'Estraggo solo i fotogrammi che guardi (JPEG in cache piccola, tetto 64 MiB). Persone e palla leggono il file originale.',state:'done'});
 message('Nessuna copia intera: anteprima a fotogrammi FFmpeg su richiesta. Modelli sull’originale.');
 render();loadNativeFrame(nativeFrame.time);return true;
}

function probeBlackFrames(){
 // One black frame is not proof. Sample distinct times; only verified
 // failure (3 black instants or a MediaError) starts the one conversion.
 if(!pendingNative||nativeFrame||blackProbe)return;
 const token=videoJobToken,duration=Number.isFinite(video.duration)?video.duration:pendingNative.duration;
 const times=[0.5,Math.min(5,duration/3),Math.min(10,duration*2/3)].filter((t,i,a)=>t>=0&&t<duration&&a.indexOf(t)===i);
 blackProbe={token,times,index:0,black:[],restore:video.currentTime};
 const step=()=>{
  if(!blackProbe||blackProbe.token!==videoJobToken){blackProbe=null;return;}
  if(videoLooksBlack())blackProbe.black.push(video.currentTime);
  if(verifiedDecodeFailure({blackSampleTimes:blackProbe.black})){const restore=blackProbe.restore;blackProbe=null;video.currentTime=restore;enableNativeFrames('Decodifica originale verificata non riuscita (fotogrammi neri a più istanti): passo ai fotogrammi FFmpeg su richiesta, una sola conversione.',token);return;}
  blackProbe.index++;
  if(blackProbe.index>=blackProbe.times.length){const restore=blackProbe.restore;blackProbe=null;video.currentTime=restore;feedbackBar.finish({title:'Video senza copia intera',stage:'Originale diretto riproducibile: nessuna conversione.',fraction:1,detail:'Un fotogramma nero da solo non basta a dichiararlo non decodificato.',state:'done'});render();return;}
  video.currentTime=blackProbe.times[blackProbe.index];
 };
 blackProbe.step=step;if(Math.abs(video.currentTime-(times[0]??0))<.01)step();else video.currentTime=times[0]??0;
}
function openDesktopVideoSource(out){
  leaveHome();
  invalidateJobs();videoJobToken++;blackProbe=null;pendingNative=out;nativeFrame=null;videoBroken=false;frameScanFor=null;
  frameCacheStatus={bytes:out.frame_cache_bytes,files:out.frame_cache_files,limit_bytes:out.frame_cache_limit_bytes,legacy_proxy_bytes:frameCacheStatus?.legacy_proxy_bytes??0};renderFrameCache();
  const same=analysis&&analysis.video_name===out.name&&analysis.video_size===out.size;
  if(!same)analysis=null;
  file={name:out.name,size:out.size,type:'video/mp4'};media=localMedia(same?analysis:null);
  if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null;}
  $('wfVideoName').textContent=`${out.name} · provo l’originale diretto, nessuna copia intera`;
  $('wfFfmpegOpen').hidden=true;
  feedbackBar.update({title:'Video senza copia intera',stage:'Provo l’originale diretto nella WebView…',fraction:.5,detail:'Se si vede, non creo nulla. Se è nero, passo ai fotogrammi FFmpeg su richiesta.'});
  video.src=window.__TAURI__.core.convertFileSrc(out.original_path);
  render();
}
async function pickDesktopVideo(){
 if(!window.__TAURI__)return;
 message('Scegli il video nella finestra di sistema. Se annulli, non cambia nulla.');
 feedbackBar.start({title:'Video senza copia intera',stage:'Scegli il video nella finestra di sistema.',fraction:null,detail:'Provo prima l’originale diretto; se la WebView lo dà nero uso solo fotogrammi FFmpeg. Se annulli, video e fotogrammi attuali restano come sono.'},null);
 try{
  const out=await window.__TAURI__.core.invoke('pick_video_source');
  if(!out){
   feedbackBar.finish({title:'Video senza copia intera',stage:'Scelta annullata: non è cambiato nulla.',fraction:null,detail:'Video, fotogrammi e proposte attuali sono rimasti come erano.',state:'cancelled'});
   message('Scelta annullata: non è cambiato nulla.');return;
  }
  openDesktopVideoSource(out);
 }catch(e){
  feedbackBar.finish({title:'Video senza copia intera',stage:'Non riesco ad aprire il video scelto.',fraction:null,detail:String(e),state:'error'});
  message('Video non aperto: '+String(e)+' Fotogrammi e proposte già presenti non vengono cancellati.');
 }
}
// Real-wizard smoke (--wizard-smoke): the backend remembers a real
// video and dispatches the same source the native dialog would return,
// so the whole wizard path runs without a file dialog.
window.addEventListener?.('rallylab:open-desktop-video',event=>{if(window.__TAURI__&&event.detail?.original_path)openDesktopVideoSource(event.detail);});
video.onloadedmetadata=()=>{
 if(nativeFrame)return;
 if(pendingNative&&videoCanvasState()==='tainted'){enableNativeFrames('Video originale via asset protocol non leggibile su canvas (origine diversa): uso fotogrammi FFmpeg su richiesta, nessuna copia intera.');return;}
 if(pendingNative&&videoLooksBlack()){probeBlackFrames();return;}
 if(!analysis){localVideo();return;}
 if(matched()&&w().phase==='video')w().phase='frame';
 if(matched()&&w().time!==null)resumeMediaTime();
 render();
};
video.onloadeddata=()=>{
 if(nativeFrame)return;
 if(pendingNative&&videoCanvasState()==='tainted'){enableNativeFrames('Video originale via asset protocol non leggibile su canvas (origine diversa): uso fotogrammi FFmpeg su richiesta, nessuna copia intera.');return;}
 if(pendingNative&&videoLooksBlack()){probeBlackFrames();return;}
 if(!video.error)videoBroken=false;
 if(pendingNative){feedbackBar.finish({title:'Video senza copia intera',stage:'Originale diretto riproducibile: nessuna copia creata.',fraction:1,detail:'Persone e palla leggono il file originale.',state:'done'});message('Originale diretto riproducibile: nessuna copia creata.');}
 if(!analysis&&file)localVideo();else{if(matched()&&w().phase==='video')w().phase='frame';render();}
};
video.onseeked=()=>{if(blackProbe){blackProbe.step();return;}render();};
video.ontimeupdate=()=>{if(nativeFrame)return;if(analysis)renderCoverage();checkPlaybackLimit();if(['frame','rally','touches'].includes(phase())){$('wfSeekTime').value=mediaTime().toFixed(3);$('wfPhotoTime').textContent=`${mediaTime().toFixed(3)} s nella clip`;syncVideoNav();drawFrameOverlay();drawPhoto();updateFooter();}};
video.onseeking=()=>{if(!nativeFrame){drawFrameOverlay();drawPhoto();updateFooter();}};
video.onplay=()=>{syncVideoNav();drawFrameOverlay();};video.onpause=()=>{syncVideoNav();drawFrameOverlay();};
video.onerror=()=>{
 const desktop=!!window.__TAURI__;
 if(desktop&&pendingNative&&verifiedDecodeFailure({errorCode:video.error?.code})&&enableNativeFrames('Errore di decodifica verificato della WebView: passo ai fotogrammi FFmpeg su richiesta, una sola conversione.'))return;
 videoBroken=true;frameScanCancel=true;frameScanToken++;frameScanFor=null;
 message(describeVideoError({file,errorCode:video.error?.code,canPlay:file?.type?video.canPlayType(file.type):'',desktop})+' Fotogrammi e proposte già presenti non vengono cancellati.');
 $('wfFfmpegOpen').hidden=!desktop;$('wfFfmpegOpen').textContent='Scegli il video originale (nessuna copia intera)';
 renderFrameSuggestions();
};
// Desktop: one expected native file choice, explained in the wizard
// before it opens. The remembered original path then serves frames,
// person and ball with no surprise dialogs and no whole-video copy.
$('wfVideoFile').addEventListener?.('click',event=>{
 if(!window.__TAURI__)return;
 event.preventDefault();pickDesktopVideo();
});
$('wfFfmpegOpen').onclick=()=>pickDesktopVideo();
$('wfClearFrameCache')?.addEventListener?.('click',async()=>{
 if(!window.__TAURI__)return;
 try{frameCacheStatus=await window.__TAURI__.core.invoke('clear_video_frame_cache');renderFrameCache();message('Cache fotogrammi e vecchie copie intere cancellate. Il video originale non è stato toccato.');}
 catch(e){message('Cache non cancellata: '+String(e));}
});
refreshFrameCache();
$('wfSeek').onclick=()=>seek(Number($('wfSeekTime').value));
$('wfFrameList').onchange=()=>{if($('wfFrameList').value!=='')seek(Number($('wfFrameList').value));};
$('wfSeekTime').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$('wfSeek').click();}};
function syncVideoNav(){
 const duration=Number.isFinite(mediaDuration())?mediaDuration():0,scrub=$('wfFrameScrub');
 scrub.max=String(Math.max(0,duration));if(document.activeElement!==scrub)scrub.value=String(Math.min(duration,Math.max(0,mediaTime()||0)));
 $('wfVideoClock').textContent=`${formatFrameTime(mediaTime())} / ${formatFrameTime(duration)}`;
 $('wfPlayPause').textContent=mediaPaused()?'▶':'⏸';
}
$('wfPlayPause').onclick=()=>{if(mediaPaused())playMedia();else pauseMedia();syncVideoNav();};
$('wfBack10').onclick=()=>seek(Math.max(0,mediaTime()-10));
$('wfForward10').onclick=()=>seek(Math.min(Math.max(0,(mediaDuration()||0)-.05),mediaTime()+10));
$('wfPrevFrame').onclick=()=>seek(Math.max(0,mediaTime()-1/30));
$('wfNextFrame').onclick=()=>seek(Math.min(Math.max(0,(mediaDuration()||0)-.05),mediaTime()+1/30));
$('wfFrameScrub').oninput=()=>{pauseMedia();seek(Number($('wfFrameScrub').value));$('wfSeekTime').value=mediaTime().toFixed(3);$('wfPhotoTime').textContent=`${mediaTime().toFixed(3)} s nella clip`;syncVideoNav();drawFrameOverlay();updateFooter();};
$('wfFrameScrub').onchange=()=>render();
$('wfRescanFrames').onclick=()=>{frameScanFor=null;runFrameScan({force:true});};
function renderFrameSuggestions(){
 const list=$('wfFrameSuggestions'),markers=$('wfSuggestionMarkers');list.replaceChildren();markers.replaceChildren();
 const duration=Number.isFinite(mediaDuration())&&mediaDuration()>0?mediaDuration():1;
 for(const item of frameSuggestions){
  const button=document.createElement('button');button.type='button';button.className='frame-suggestion';
  button.setAttribute('aria-pressed',String(Math.abs(mediaTime()-item.t)<.08));
  button.setAttribute('aria-label',`Usa il fotogramma proposto a ${formatFrameTime(item.t)}: ${item.reasons.join(', ')}`);
  if(item.thumbnail){const img=document.createElement('img');img.src=item.thumbnail;img.alt='';button.append(img);}
  const text=document.createElement('span'),title=document.createElement('strong'),detail=document.createElement('small');
  title.textContent=`${formatFrameTime(item.t)} · punteggio ${Math.round(item.score*100)}`;
  detail.textContent=`${item.reasons.join(' · ')} — campo ${Math.round(item.criteria.campo*100)}, nitidezza ${Math.round(item.criteria.nitidezza*100)}, occlusioni ${Math.round(item.criteria.occlusioni*100)}, rete ${Math.round(item.criteria.rete*100)}, luce ${Math.round(item.criteria.luminosita*100)}`;
  text.append(title,detail);button.append(text);
  button.onclick=()=>{seek(item.t);$('wfFrameStatus').textContent=`Fotogramma proposto a ${formatFrameTime(item.t)} selezionato. Premi “Usa questo fotogramma” oppure scorri ancora.`;};
  list.append(button);
  const marker=document.createElement('span');marker.style.left=`${Math.min(100,Math.max(0,item.t/duration*100))}%`;markers.append(marker);
 }
 if(!frameSuggestions.length&&!frameScanRunning){
  const empty=document.createElement('p');empty.className='muted';empty.textContent='Nessuna proposta ancora: la ricerca parte da sola quando il video è pronto.';list.append(empty);
 }
}
async function runFrameScan({force=false}={}){
 if(frameScanRunning||phase()!=='frame'||!matched()||!decoded()||!Number.isFinite(mediaDuration())||mediaDuration()<=0)return false;
 const key=`${analysis.video_name}:${analysis.video_size}:${mediaDuration()}`;
 if(!force&&frameScanFor===key)return false;
 frameScanFor=key;frameScanRunning=true;frameScanCancel=false;const token=++frameScanToken;activeFeedbackJob='frame-scan';
 const scanSeconds=Math.min(FRAME_SCAN_SECONDS,mediaDuration()),times=frameSampleTimes(mediaDuration()),restore=mediaTime(),samples=[];
 feedbackBar.start(frameScanFeedback('preparing',0,times.length,scanSeconds),async()=>{frameScanCancel=true;});
 $('wfRescanFrames').disabled=true;
 try{
  const w=160,h=Math.max(54,Math.round(160*mediaHeight()/Math.max(1,mediaWidth())));
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d');
  const thumb=document.createElement('canvas');thumb.width=320;thumb.height=Math.max(90,Math.round(320*mediaHeight()/Math.max(1,mediaWidth())));const thumbCtx=thumb.getContext('2d');
  // Native stills: batch-extract only the sampled thumbnails from the
  // original; the current preview frame does not move.
  let nativeImages=null,nativeErrors=[];
  if(window.__TAURI__){
   // Desktop proposals always come from FFmpeg stills of the original,
   // even when the direct WebView preview happens to be visible.
   const loaded=await loadNativeScanImages(times,(done,total)=>feedbackBar.update(frameScanFeedback('sampling',done,total,scanSeconds)));
   nativeImages=loaded.images;nativeErrors=loaded.errors;
   if(nativeImages.filter(Boolean).length<3)throw Error(`still FFmpeg insufficienti (${nativeImages.filter(Boolean).length}/${times.length}): ${nativeErrors[0]||'nessun dettaglio da FFmpeg'}`);
  }
  for(let i=0;i<times.length;i++){
   if(frameScanCancel||token!==frameScanToken)throw Error('Cancelled');
   feedbackBar.update(frameScanFeedback('sampling',i,times.length,scanSeconds));
   if(nativeImages&&!nativeImages[i])continue;
   if(!nativeImages)await seekOnce(times[i]);
   if(frameScanCancel||token!==frameScanToken)throw Error('Cancelled');
   const scanSource=nativeImages?nativeImages[i]:mediaSource();
   ctx.drawImage(scanSource,0,0,w,h);
   const image=readCanvasPixels(ctx,w,h,'scansione-fotogramma',scanSource);
   if(!image?.data?.length)continue;
   thumbCtx.drawImage(nativeImages?nativeImages[i]:mediaSource(),0,0,thumb.width,thumb.height);
   let thumbnail='';try{thumbnail=thumb.toDataURL?.('image/jpeg',.72)||'';}catch{}
   const sample={t:times[i],thumbnail,...grayscaleFromImage(image)};
   if(isBlankSample(sample)){
    // Black canvas = decoder produced nothing. Abort instead of
    // proposing black frames at 100%.
    if(samples.filter(item=>!isBlankSample(item)).length<3)throw Error('VideoNonDecodificato');
    continue;
   }
   samples.push(sample);
   feedbackBar.update(frameScanFeedback('sampling',i+1,times.length,scanSeconds));
   if(i%6===5)await new Promise(resolve=>setTimeout(resolve,0));
  }
  if(samples.length<3)throw Error(`miniature leggibili insufficienti (${samples.length}/${times.length})${nativeErrors.length?`: ${nativeErrors[0]}`:''}`);
  feedbackBar.update(frameScanFeedback('ranking',times.length,times.length,scanSeconds));
  await new Promise(resolve=>setTimeout(resolve,0));
  frameSuggestions=rankFrameSuggestions(samples,{limit:5,minGapSeconds:Math.max(2,scanSeconds/30)});
  if(!frameSuggestions.length)throw Error('VideoNonDecodificato');
  if(!nativeFrame)await seekOnce(Math.min(restore,Math.max(0,mediaDuration()-.05)));
  renderFrameSuggestions();syncVideoNav();drawFrameOverlay();updateFooter();
  $('wfFrameStatus').textContent=`${frameSuggestions.length} fotogrammi proposti nei primi ${Math.round(scanSeconds)} secondi. Criteri: campo, nitidezza, occlusioni, rete/pali, luminosità. Scegli tu.`;
  feedbackBar.finish({...frameScanFeedback('done',times.length,times.length,scanSeconds),detail:`${frameSuggestions.length} proposte cliccabili con miniature e tempi${nativeImages?' da still FFmpeg dell’originale':''}${nativeErrors.length?`; ${nativeErrors.length} still saltati (${nativeErrors[0]})`:''}. La barra sotto il video resta libera.`});
  return true;
 }catch(e){
  if(!nativeFrame)await seekOnce(Math.min(restore,Math.max(0,(mediaDuration()||0)-.05))).catch(()=>{});
  if(e.message==='Cancelled'){feedbackBar.finish(frameScanFeedback('cancelled',samples.length,times.length,scanSeconds));$('wfFrameStatus').textContent='Ricerca annullata: scegli con la barra sotto il video.';}
  else if(e.message==='VideoNonDecodificato'){videoBroken=true;frameScanFor=null;feedbackBar.finish({...frameScanFeedback('error',samples.length,times.length,scanSeconds),stage:'Video non decodificato dalla WebView: nessuna proposta.',detail:'Passo ai fotogrammi FFmpeg su richiesta, senza copia intera e senza finestre a sorpresa. Proposte esistenti conservate.'});$('wfFrameStatus').textContent='Il video non viene decodificato: uso fotogrammi FFmpeg su richiesta, nessuna copia intera.';if(window.__TAURI__&&pendingNative)enableNativeFrames('Decodifica originale verificata non riuscita nella scansione: passo ai fotogrammi FFmpeg su richiesta, una sola conversione.');}
  else{frameScanFor=null;const detail=`${e.message||e} · ${samples.length} miniature leggibili su ${times.length}. Puoi riprovare con “Cerca di nuovo” o scegliere con la barra.`;feedbackBar.finish({...frameScanFeedback('error',samples.length,times.length,scanSeconds),stage:'Ricerca fotogrammi ottimali non riuscita.',detail});$('wfFrameStatus').textContent='Ricerca fotogrammi ottimali non riuscita: '+detail;}
  renderFrameSuggestions();syncVideoNav();return false;
 }finally{frameScanRunning=false;$('wfRescanFrames').disabled=false;if(activeFeedbackJob==='frame-scan')activeFeedbackJob=null;}
}
function maybeRunFrameScan(){if(phase()==='frame'&&matched()&&decoded()&&mediaDuration()>=8)runFrameScan();}

try{
 const own=storage?.getItem(WORKFLOW_KEY),legacy=storage?.getItem('rallylab-athlete-review-v1');
 if(own){const saved=JSON.parse(own);if(saved.schema!=='rallylab-workflow-save/1')throw Error('Salvataggio non supportato.');workflow(saved.analysis);restorable=saved.analysis;restorableSavedAt=saved.saved_at??null;}
 else if(legacy){const saved=JSON.parse(legacy);workflow(saved.analysis);restorable=saved.analysis;}
 $('wfRestore').hidden=!restorable;$('wfRestorePrevious').hidden=!storage?.getItem(WORKFLOW_KEY+'.previous');
}catch(e){message('Salvataggio locale non disponibile: '+e.message);}
$('wfRestore').onclick=async()=>{try{if(restorable)activate(restorable,await savedMedia(restorable),{restore:true});}catch(e){message(e.message);}};
$('wfRestorePrevious').onclick=async()=>{try{const old=JSON.parse(storage.getItem(WORKFLOW_KEY+'.previous'));workflow(old.analysis);activate(old.analysis,await savedMedia(old.analysis));}catch(e){message(e.message);}};
$('wfExport').onclick=async()=>{
 if(!analysis)return;save();const json=JSON.stringify(exportTracking(analysis),null,2);
 if(window.__TAURI__){try{await window.__TAURI__.core.invoke('save_project',{json});}catch(e){message(String(e));}return;}
 const url=URL.createObjectURL(new Blob([json],{type:'application/json'})),link=document.createElement('a');link.href=url;link.download='rallylab-tracking.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
};

const instructions={video:'Apri un video dal computer oppure riprendi un lavoro.',frame:'Scegli una foto proposta oppure scorri con la barra sotto il video. Poi premi “Usa questo fotogramma”.',calibrate:'Ho cercato il campo nella foto: trascina solo gli angoli fuori posto, poi conferma.',person:'Una persona alla volta: rispondi alle domande, controlla il punto sulla mappa e salva.',ball:'Seguo la palla in tutto il video: verde dove la vedo, arancione dove la stimo. Puoi mettere in pausa.',identity:'Una persona alla volta: identità facoltativa e posizione nello stesso percorso Persone.',map:'Una persona alla volta: identità facoltativa e posizione nello stesso percorso Persone.',review:'Controlla tutto con la stessa scheda persona: foto, mappa, ritagli e associazioni proposte. Poi esporta il lavoro.',people_done:'Hai rivisto le persone scelte. Ora scegli lo scambio da analizzare.',rally:'Segna inizio e fine dello scambio sul video intero, poi analizza solo questo intervallo.',touches:'Un momento alla volta: qui avviene un contatto con la palla?',summary:'Controlla la tabella, indica chi ha vinto lo scambio ed esporta.'};
function updateFooter(){
 const p=phase(),index=visibleStep(p);$('wfBack').hidden=index===0;$('wfUndo').disabled=!history.length;
 $('wfOtherFrame').hidden=!['person','ball','identity','map','review','people_done'].includes(p);$('wfOtherFrame').textContent=p==='review'?'Aggiungi fotogramma':'Altro fotogramma';$('wfNext').hidden=false;
 $('wfBack').textContent='← '+({frame:'Video',calibrate:'Fotogramma',person:'Campo',people_done:'Persone',ball:'Persone',rally:'Persone',touches:'Scambio',summary:'Tocchi',review:analysis&&currentFrame(analysis)?.calibration?'Persone':'Fotogramma'}[p]??'Persone');
 $('wfNext').textContent=({video:'Scegli il fotogramma →',frame:'Usa questo fotogramma →',calibrate:'Conferma campo →',person:'Continua: palla →',people_done:'Continua: scegli lo scambio →',ball:'Continua: scegli lo scambio →',identity:'Salva e prossima →',map:'Salva e prossima →',review:'Salva e prossima persona →',rally:'Analizza questo scambio →',touches:'Salva e prossimo momento →',summary:'Esporta lavoro JSON →'})[p];
 let disabled=!matched()||!decoded();
 if(p==='frame')disabled=disabled||mediaTime()<0||Number.isFinite(mediaDuration())&&mediaTime()>=mediaDuration();
 if(['calibrate','person','ball','identity','map','review'].includes(p))disabled=disabled||!ready();
 if(['people_done','rally','touches','summary'].includes(p))disabled=!matched()||!decoded();
 let orientationBlocked=false;
 if(p==='calibrate'){try{fieldOverlay(calibrationDraft(analysis));orientationBlocked=syncOrientationControls()?.needs_reconfirmation===true;}catch{disabled=true;}if(orientationBlocked)disabled=true;if(courtBackground?.time!==currentFrame(analysis)?.t||sourceLooksBlack(courtBackground.source))disabled=true;}
 $('wfNext').disabled=disabled;$('wfFooterHint').textContent=p==='calibrate'&&orientationBlocked?'Bozza da correggere: il bordo vicino scelto è incoerente con l’ordine degli angoli 1–4, quindi la conferma definitiva è bloccata. Dati precedenti conservati.':p==='calibrate'?courtProposalFor===currentFrame(analysis)?.t?'Resta una bozza finché non confermi il campo.':'Bozza geometrica non ancora rilevata: correggila sul fotogramma scelto; Conferma campo è disabilitata se il fotogramma manca o è nero.':p==='map'||p==='identity'?'Persona, identità facoltativa e posizione: Salva e prossima.':p==='person'?'Puoi riaprire ogni domanda per correggerla.':p==='ball'?'Osservato e stimato restano distinti.':p==='review'?'Puoi correggere, aggiungere fotogrammi o esportare il lavoro.':p==='people_done'?'Vale per i fotogrammi indicati, non per tutto il video.':p==='rally'?'Analisi limitata all’intervallo scelto.':p==='touches'?'Tasti: 1–4 risposta · Invio salva · Spazio play · ←/→ fotogramma · C contesto · S salta':p==='summary'?'Puoi esportare anche con casi incerti: restano segnati come tali.':'';
 syncPrimaryActions();
}
// One save/analyse command on screen per step: the footer button stays
// where the panel has none (or is collapsed) and follows its state.
function syncPrimaryActions(){
 if(!analysis||homeVisible)return;
 const p=phase(),next=$('wfNext');
 if(p==='touches'){next.hidden=!touchPanelCollapsed;next.textContent=$('wfTouchSaveNext').textContent||'Salva e prossimo momento';next.disabled=next.disabled||$('wfTouchSaveNext').disabled;}
 if(p==='rally')next.disabled=next.disabled||$('wfAnalyzeRally').disabled;
 if(['identity','map'].includes(p)||p==='review'&&currentFrame(analysis)?.calibration)next.hidden=true;
 next.classList.toggle('deferred',p==='person'&&!peopleReviewCompletion(analysis).complete);
}

// Court orientation: camera view + team A initial half are user
// answers. Physical court coordinates never change; only the map
// view transform rotates the drawing to match the photo: end view
// vertical with the near end at the bottom, side view horizontal with
// the photo's left end on the left and corner numbers 1-4 matching.
function orientationChoiceFromUi(){
 const cameraView=['end','side'].includes($('wfCameraView')?.value)?$('wfCameraView').value:'end';
 const teamAViewHalf=$('wfTeamAHalf')?.value||(cameraView==='side'?'left':'near');
 return {cameraView,teamAViewHalf,nearSideline:$('wfNearSideline')?.value,source:'human'};
}
function syncOrientationControls(){
 if(!analysis||phase()!=='calibrate')return;
 let points;try{points=calibrationDraft(analysis);}catch{return;}
 const proposal=courtOrientationProposal(points);
 const saved=currentFrame(analysis)?.calibration?.court_orientation??w().court_orientation??null;
 const draft=w().fieldDraft?.court_orientation_choice??null;
 const cameraView=draft?.cameraView??saved?.camera_view??proposal.cameraView;
 const teamAViewHalf=draft?.teamAViewHalf??saved?.team_a_view_half??proposal.teamAViewHalfDefault;
 const cameraSel=$('wfCameraView'),halfSel=$('wfTeamAHalf');
 if(cameraSel&&cameraSel.value!==cameraView)cameraSel.value=cameraView;
 const options=cameraView==='side'?[['left','Sinistra nella foto'],['right','Destra nella foto']]:[['near','Vicina alla telecamera'],['far','Lontana dalla telecamera']];
 if(halfSel){
  const current=[...(halfSel.options??halfSel.children??[])].map(o=>o.value).join(',');
  if(current!==options.map(o=>o[0]).join(',')){halfSel.replaceChildren();for(const [value,label] of options){const o=document.createElement('option');o.value=value;o.textContent=label;halfSel.append(o);}}
  halfSel.value=options.some(o=>o[0]===teamAViewHalf)?teamAViewHalf:options[0][0];
 }
 const nearSel=$('wfNearSideline');const nearSideline=draft?.nearSideline??saved?.near_sideline??proposal.nearSideline;
 if(nearSel&&nearSel.value!==nearSideline)nearSel.value=nearSideline;
 const wrap=$('wfNearSidelineWrap');if(wrap)wrap.hidden=cameraView!=='side';
 const resolved=resolveCourtOrientation(points,{cameraView,teamAViewHalf:halfSel?.value||teamAViewHalf,nearSideline:nearSel?.value||nearSideline,source:draft||saved?'human':'proposal'});
 const warn=$('wfOrientationWarning');if(warn){warn.hidden=resolved.orientation_consistent;warn.textContent=resolved.orientation_consistent?'':'Attenzione: con questo bordo vicino gli angoli 1–4 risultano specchiati rispetto alla foto. Controlla l’ordine degli angoli: coordinate e annotazioni esistenti non sono state riscritte, quindi questa resta una bozza da correggere e la conferma definitiva è bloccata finché non correggi il bordo vicino o l’ordine degli angoli.';}
 const halfText=resolved.team_a_view_half==='near'?'vicina alla telecamera':resolved.team_a_view_half==='far'?'lontana dalla telecamera':resolved.team_a_view_half==='left'?'a sinistra nella foto':'a destra nella foto';
 $('wfOrientationProposal').textContent=`Proposta dalla geometria: telecamera ${proposal.cameraView==='side'?'di lato':'dietro un fondo'}; Squadra A inizialmente ${halfText}, Squadra B nell’altra metà. Cambia se non corrisponde alla foto.`;
 return resolved;
}
function currentOrientation(){
 const f=currentFrame(analysis);
 if(phase()==='calibrate'){try{return syncOrientationControls();}catch{return null;}}
 return f?.calibration?.court_orientation??w()?.court_orientation??null;
}
// Team names live in legends outside the photo/map surfaces, never
// drawn over athletes, points or corners. The photo legend follows
// the camera view; the map legend follows the current (possibly
// manually rotated) map view. Identity A/B never changes.
const POSITION_TEXT={left:'a sinistra',right:'a destra',top:'in alto',bottom:'in basso'};
function updateTeamLegends(){
 const orientation=analysis?currentOrientation():null,state=analysis?w():null;
 const photoEl=$('wfPhotoNames'),mapEl=$('wfMapNames');
 if(!orientation||!state){if(photoEl)photoEl.textContent='';if(mapEl)mapEl.textContent='';return;}
 const aHalf=orientation.team_a_view_half;
 const aPhoto=aHalf==='near'?'vicina alla telecamera':aHalf==='far'?'lontana dalla telecamera':aHalf==='left'?'a sinistra nella foto':'a destra nella foto';
 const bPhoto=aHalf==='near'?'lontana dalla telecamera':aHalf==='far'?'vicina alla telecamera':aHalf==='left'?'a destra nella foto':'a sinistra nella foto';
 if(photoEl)photoEl.textContent=`■ A · ${state.team_names.near} — squadra A ${aPhoto} / ■ B · ${state.team_names.far} ${bPhoto}`;
 try{
  const pos=mapTeamPositions(orientation,state.map_rotation_deg??null);
  if(mapEl)mapEl.textContent=`■ A · ${state.team_names.near} ${POSITION_TEXT[pos.A]} in mappa (squadra A ${aPhoto}) / ■ B · ${state.team_names.far} ${POSITION_TEXT[pos.B]} · vista ${pos.rotationDeg}°${state.map_rotation_deg===undefined||state.map_rotation_deg===null?' (proposta telecamera)':' (ruotata da te)'}`;
 }catch{if(mapEl)mapEl.textContent='';}
 const reset=$('wfMapRotateReset');
 if(reset)reset.disabled=state.map_rotation_deg===undefined||state.map_rotation_deg===null;
}

const GUIDED_PANELS={participation:'wfPanelParticipation',identity:'wfPanelIdentity',position:'wfPanelPosition',comparison:'wfPanelComparison'};
const GUIDED_ORDER=['participation','identity','position','comparison'];
function guidedPrompt(person){
 const t=currentFrame(analysis)?(currentFrame(analysis).t-media.offset):0,sec=Number.isInteger(t)?t:t.toFixed(1).replace('.',',');
 return {participation:`${person.id} a ${sec} s: questa persona partecipa al gioco?`,
  identity:`${person.id} a ${sec} s: squadra e identità facoltativa?`,
  position:`${person.id} a ${sec} s: la posizione è giusta?`,
  comparison:`${person.id} a ${sec} s: è la stessa persona degli altri fotogrammi?`,
  done:`${person.id} a ${sec} s: nessuna domanda aperta. Salva e prossima persona.`}[guidedStep]??'';
}
function applyGuided(person,{focus=false}={}){
 if(!person)return;
 const key=`${currentFrame(analysis)?.t}:${person.id}`;
 if(guidedKey!==key){guidedKey=key;guidedStep=personQuestion(analysis).step;}
 for(const [step,id] of Object.entries(GUIDED_PANELS)){const el=$(id);if(el)el.open=step===guidedStep;}
 $('wfGuidedQuestion').textContent=guidedPrompt(person);
 $('wfGuidedBack').disabled=guidedStep==='participation';
 $('wfWorkspace').dataset.guided=guidedStep;
 // The last question is closed by the save button itself.
 $('wfGuidedNext').hidden=['done','comparison'].includes(guidedStep);
 $('wfGuidedNext').textContent=guidedStep==='done'||guidedStep==='comparison'?'Avanti: salva →':'Avanti →';
 updateAlreadyTagged(person);
 if(focus){const panelId=GUIDED_PANELS[guidedStep],panel=panelId?$(panelId):null;if(panel){panel.scrollIntoView?.({block:'nearest'});panel.querySelector?.('button,input,select')?.focus?.({preventScroll:true});}else $('wfSaveNextPerson')?.focus?.({preventScroll:true});}
}
function updateAlreadyTagged(person=currentPerson(analysis)){
 const box=$('wfAlreadyTagged');if(!box||!person||!analysis)return;
 const jersey=$('wfJersey').value===''?null:Number($('wfJersey').value);
 const usage=identityUsage(analysis,jersey&&team!=='unknown'?{team,jersey}:{identityId:person.identity});
 if(!usage.identity||(!usage.otherFrames.length&&!usage.sameFrame.length)){box.hidden=true;return;}
 const name=`${w().team_names[usage.identity.team]} #${usage.identity.jersey}`;
 const list=uses=>uses.map(u=>`${u.person} a ${(u.t-media.offset).toFixed(3)} s`).join(', ');
 box.hidden=false;box.dataset.conflict=String(!!usage.sameFrame.length);
 $('wfAlreadyTaggedText').textContent=usage.sameFrame.length
  ?`Conflitto: ${name} è già confermata in questo fotogramma su ${list(usage.sameFrame)}. Non sovrascrivo quella conferma: correggi maglia o apri il confronto.`
  :`Già taggata: ${name} è la stessa identità già confermata a ${list(usage.otherFrames)}. Salvando qui riutilizzo quella identità, non creo un’altra atleta e non cancello le conferme precedenti.`;
}
function closeReviewExtras(){
 for(const id of ['wfAllCases','wfTrackingTech','wfReviewSummaryDetails','wfAdvanced','wfSavedContext']){const el=$(id);if(el)el.open=false;}
 const panel=$('wfDetectionsPanel');if(panel)panel.hidden=true;$('wfAllDetections')?.setAttribute?.('aria-expanded','false');
 document.querySelectorAll?.('.rally-review,.identity-options,.person-advanced')?.forEach?.(el=>{el.open=false;});
}
function render(){
 if(typeof document==='undefined')return;
 if(homeVisible){
  $('workflowRoot').dataset.step='home';placeJobFeedback('home');
  $('wfHomeScreen').hidden=false;$('wfPhases').hidden=true;$('wfStepHeading').hidden=true;
  $('wfAdvanced').hidden=true;$('wfSource').hidden=true;$('wfWorkspace').hidden=true;
  $('wfFooter').hidden=true;$('wfTechnical').hidden=true;$('wfExport').disabled=!analysis;
  renderHome();return;
 }
 $('wfHomeScreen').hidden=true;$('wfPhases').hidden=false;$('wfStepHeading').hidden=false;
 $('wfAdvanced').hidden=false;$('wfFooter').hidden=false;$('wfTechnical').hidden=false;
 const p=phase(),index=visibleStep(p);$('workflowRoot').dataset.step=p;placeJobFeedback(p);
 if(p!=='touches'){replayTouchId=null;syncTouchReplayPanel(null);}
 $('wfTitle').textContent=TITLES[PHASES.indexOf(p)];$('wfStepCount').textContent=`Passo ${index+1} di 8`;$('wfInstruction').textContent=instructions[p];
 const reachable=stepsOpen();
 for(let i=0;i<8;i++){$('wfPhase'+i).setAttribute('aria-current',i===index?'step':'false');$('wfStepGo'+i).disabled=i!==index&&!reachable[i];}
 syncPrimaryActions();
 $('wfSource').hidden=p!=='video';$('wfWorkspace').hidden=p==='video';$('wfExport').disabled=!analysis;
 $('wfNewVideo').hidden=!analysis||!file||matched();
 try{$('wfRestorePrevious').hidden=!storage?.getItem(WORKFLOW_KEY+'.previous');}catch{$('wfRestorePrevious').hidden=true;}
 $('wfVideo').hidden=p!=='frame'||!!nativeFrame;$('wfVideoNav').hidden=!['frame','rally','touches'].includes(p);$('wfPhoto').hidden=p==='frame'&&!nativeFrame;frameOverlay.hidden=p!=='frame';$('wfPhotoTools').hidden=['frame','rally','summary'].includes(p);$('wfPhotoHint').hidden=['frame','rally','summary'].includes(p);$('wfToggleTouchPanel').hidden=p!=='touches';$('wfWorkspace').classList.toggle('touch-panel-collapsed',p==='touches'&&touchPanelCollapsed);$('wfToggleTouchPanel').textContent=touchPanelCollapsed?'Mostra pannello revisione':'Richiudi pannello revisione';$('wfToggleTouchPanel').setAttribute('aria-expanded',String(!touchPanelCollapsed));$('wfPhotoPanel').hidden=p==='summary';
 for(const [id,which] of [['wfCourtTask','calibrate'],['wfFrameTask','frame'],['wfBallTask','ball'],['wfReviewTask','review'],['wfPeopleDoneTask','people_done'],['wfRallyTask','rally'],['wfTouchTask','touches'],['wfSummaryTask','summary']])$(id).hidden=p!==which;$('wfPersonTask').hidden=!['person','identity','map','review'].includes(p);$('wfIdentityTask').hidden=!['person','identity','map','review'].includes(p);$('wfMapTask').hidden=true;syncNetToggle();
 $('wfTask').hidden=false;const personReview=['person','identity','map','review'].includes(p);$('wfMapTools').hidden=!personReview;$('wfMapRotate').hidden=!personReview;$('wfMapActions').hidden=!personReview;$('wfMapLegend').hidden=personReview;
 $('wfPhotoHint').textContent=personReview?'Stesso ID in foto e mappa: clicca una rilevazione per selezionarla, clicca fuori per correggere i piedi.':p==='touches'?'Zoom: +/−, rotellina sul cursore o trascinamento per esplorare. Zoom e zona restano tra fotogrammi e momenti; Adatta fotogramma ripristina la vista completa.':'Usa +/− o la rotellina per ingrandire; trascina lo sfondo per spostare la foto.';$('wfMapPanel').hidden=!['person','identity','map','review'].includes(p)||p==='review'&&!currentFrame(analysis)?.calibration;
 for(let i=0;i<4;i++)$('wfCorner'+i).hidden=p!=='calibrate'||!ready();
 if(p!=='calibrate')for(let i=0;i<2;i++){$('wfPost'+i).hidden=true;const nh=$('wfNet'+i);if(nh)nh.hidden=true;}
 if(p==='calibrate'){try{syncOrientationControls();}catch(e){console.error('[rallylab orientation]',e?.stack||e);$('wfOrientationProposal').textContent='Orientamento da controllare: '+e.message;}maybeProposeCourt();}
 if(analysis){
  const state=w(),f=currentFrame(analysis);
  if(['person','identity','map'].includes(p)&&state.auto_select_person&&f?.people.length&&!f.people.some(q=>q.id===state.selected)){delete state.auto_select_person;
   const reviews0=framePeopleReview(analysis);
   state.selected=(reviews0.find(r=>r.state==='proposal'||r.state==='to_verify')??reviews0[0]).person.id;
  }
  const person=currentPerson(analysis),identity=currentIdentity(analysis);
  renderSavedContext();
  $('wfPhotoTime').textContent=['frame','rally','touches'].includes(p)?`${mediaTime().toFixed(3)} s nella clip`:f?`${(f.t-media.offset).toFixed(3)} s nella clip`:'Scegli il tempo nel video';
  $('wfPhotoTitle').textContent=p==='calibrate'?'Allinea il campo alla foto':person&&['person','identity','map','review'].includes(p)?`Persona ${person.id} · foto e mappa sincronizzate`:p==='rally'?'Video intero · scegli lo scambio':p==='touches'?'Momento selezionato · video sincronizzato':p==='people_done'?'Ambito persone completato':'Fotogramma di riferimento';
  if(p==='frame'){
   const list=$('wfFrameList');list.replaceChildren();const times=[...new Set([...analysis.frames.map(f=>f.t),...state.frames.map(f=>f.t)])].sort((a,b)=>a-b);
   const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent=times.length?'Fotogramma libero nel video':'Nessun fotogramma registrato';placeholder.disabled=true;list.append(placeholder);for(const time of times){const option=document.createElement('option');option.value=String(time-media.offset);option.textContent=`${(time-media.offset).toFixed(3)} s nella clip`;list.append(option);}const selectedTime=times.find(t=>Math.abs(t-media.offset-mediaTime())<.001);list.value=selectedTime===undefined?'':String(selectedTime-media.offset);list.disabled=!times.length;
   if(!frameSuggestions.length&&!frameScanRunning)$('wfFrameStatus').textContent='Cerco fotogrammi ottimali nei primi 2 minuti; intanto puoi usare la barra sotto il video.';
   $('wfSeekTime').value=mediaTime().toFixed(3);syncVideoNav();renderFrameSuggestions();maybeRunFrameScan();
  }
  if(['person','identity','map','review'].includes(p)){
   const reviews=framePeopleReview(analysis),list=$('wfPeople');list.replaceChildren();
   for(const review of reviews){const candidate=review.person,info=identityList(analysis).find(i=>i.id===candidate.identity),b=document.createElement('button');b.type='button';b.dataset.state=review.state;b.textContent=`${candidate.id} · ${review.label}${info?' · #'+info.jersey:''}${candidate.source==='rfdetr_proposal'&&candidate.score!==undefined?' · '+Math.round(candidate.score*100)+'%':''}`;b.setAttribute('aria-label',`${candidate.id} · ${review.label}${info?' · '+state.team_names[info.team]+' #'+info.jersey:''}`);b.setAttribute('aria-pressed',String(state.selected===candidate.id));b.onclick=()=>{if(!ready())return;state.selected=candidate.id;explicitPersonSelection=true;formKey=null;$('wfDetectionsPanel').hidden=true;$('wfAllDetections').setAttribute('aria-expanded','false');render();};list.append(b);}
   const counts=Object.fromEntries(['proposal','confirmed','excluded','to_verify'].map(k=>[k,reviews.filter(r=>r.state===k).length]));$('wfAllDetections').textContent=`Tutte le rilevazioni (${reviews.length})`;
   $('wfPeopleCount').textContent=`${reviews.length} rilevazioni · ${counts.proposal} proposte · ${counts.confirmed} atlete confermate · ${counts.excluded} escluse · ${counts.to_verify} posizioni da verificare`;
   const unprojectable=unprojectablePeople(analysis),wrap=$('wfUnprojectableWrap'),ulist=$('wfUnprojectable');wrap.hidden=!unprojectable.length;ulist.replaceChildren();
   for(const review of unprojectable){const b=document.createElement('button');b.type='button';b.dataset.state=review.state;b.textContent=`${review.person.id} · ${review.label}`;b.setAttribute('aria-pressed',String(state.selected===review.person.id));b.onclick=()=>{state.selected=review.person.id;explicitPersonSelection=true;formKey=null;$('wfDetectionsPanel').hidden=true;$('wfAllDetections').setAttribute('aria-expanded','false');render();};ulist.append(b);}
   const key=`${f.t}:${person?.id}`;
   if(key!==formKey){formKey=key;selectedCrop=null;const draft=state.identityDraft?.key===key?state.identityDraft:null,card=person?personCard(analysis,person):{team:'unknown',jersey:null,name:'',nickname:'',detection_note:'',stable_note:''};team=draft?.team??(person?.review_card||identity?card.team:'near');participation=draft?.participation??card.participation??'undetermined';$('wfJersey').value=draft?.jersey??card.jersey??'';$('wfRole').value=draft?.role??(identity?.is_libero?'libero':identity?.role??'unknown');$('wfPersonName').value=draft?.name??card.name;$('wfPersonNickname').value=draft?.nickname??card.nickname;$('wfDetectionNote').value=draft?.detectionNote??card.detection_note;$('wfStableNote').value=draft?.stableNote??card.stable_note;$('wfAllowCorrection').checked=false;}
   const review=reviews.find(r=>r.person.id===person?.id);
   $('wfSelectedPerson').textContent=person?`Persona ${person.id}`:'Seleziona una rilevazione';
   $('wfSelectedState').textContent=person?`${review?.label??''}${person.score!==undefined?' · sicurezza del rilevamento '+Math.round(person.score*100)+'%':''}${person.proposal_t!==undefined?` · proposta a ${Number(person.proposal_t).toFixed(3)} s`:''}${person.non_player?' · esclusione reversibile, conservata in questo fotogramma':''}`:'Tutte le rilevazioni sono in foto e, se proiettabili, sulla mappa con lo stesso ID.';
   const progress=frameProgress(f),personIndex=person?f.people.findIndex(q=>q.id===person.id)+1:0;
   $('wfPersonProgress').textContent=person?`Persona ${personIndex} di ${f.people.length} · riviste ${progress.reviewed} di ${progress.total}`:'Nessuna rilevazione selezionata';
   $('wfPersonProgressBar').max=Math.max(1,progress.total);$('wfPersonProgressBar').value=progress.reviewed;
   for(const [id,value] of [['wfPartAthlete','athlete'],['wfPartNon','non_participant'],['wfPartUndetermined','undetermined']])$(id).setAttribute('aria-pressed',String(participation===value));
   $('wfParticipationAnswer').textContent=participation==='athlete'?'· Atleta':participation==='non_participant'?'· Non partecipa al gioco':'· Non determinabile';
   $('wfIdentityAnswer').textContent=participation==='non_participant'?'· non necessaria':`· ${team==='near'?state.team_names.near:team==='far'?state.team_names.far:'Squadra sconosciuta'}${$('wfJersey').value?' #'+$('wfJersey').value:' · maglia facoltativa'}`;
   $('wfPositionAnswer').textContent=review?.projectable?'· sulla mappa, stesso ID':'· da posizionare';
   $('wfPanelIdentity').hidden=participation==='non_participant';$('wfPanelPosition').hidden=participation==='non_participant';$('wfPanelComparison').hidden=participation==='non_participant';applyGuided(person);
   const completion=peopleReviewCompletion(analysis),lastPending=person&&!personReviewed(person)&&completion.pending===1;$('wfSaveNextPerson').textContent=lastPending?'Salva e concludi persone':participation==='non_participant'&&!person?.non_player?'Conferma: non partecipa · prossima':'Salva e prossima persona';
   $('wfTeamA').textContent=state.team_names.near;$('wfTeamB').textContent=state.team_names.far;
   $('wfTeamA').setAttribute('aria-pressed',String(team==='near'));$('wfTeamB').setAttribute('aria-pressed',String(team==='far'));$('wfTeamUnknown').setAttribute('aria-pressed',String(team==='unknown'));
   $('wfTeamName').value=team==='unknown'?'':state.team_names[team];$('wfRename').disabled=team==='unknown';$('wfCorrectionLabel').hidden=!['human','human_legacy'].includes(person?.identity_source);
   $('wfNonPlayer').hidden=true;$('wfRestorePerson').hidden=!person?.non_player;$('wfSaveNextPerson').disabled=!person||person.non_player;$('wfUnrecognizable').disabled=!person||person.non_player;
   const known=$('wfKnownIdentities');known.replaceChildren();const suggestions=team==='unknown'?[]:jerseySuggestions(analysis,team);
   const datalist=$('wfJerseySuggestions');datalist.replaceChildren();for(const candidate of suggestions){const o=document.createElement('option');o.value=candidate.jersey;o.label=(candidate.nickname||candidate.name||'')+(candidate.source==='lineup'?' · formazione':'');datalist.append(o);}
   for(const candidate of suggestions){const b=document.createElement('button');b.type='button';b.textContent='#'+candidate.jersey+(candidate.nickname?' '+candidate.nickname:'');b.setAttribute('aria-label','Usa maglia suggerita '+candidate.jersey);b.onclick=()=>{$('wfJersey').value=candidate.jersey;$('wfRole').value=candidate.role??'unknown';if(candidate.name)$('wfPersonName').value=candidate.name;if(candidate.nickname)$('wfPersonNickname').value=candidate.nickname;identityDraft();};known.append(b);}
   $('wfPersonDiagnostics').textContent=person?`ID ${person.id} · fotogramma ${(f.t-media.offset).toFixed(3)} s · provenienza ${person.source??'—'}${person.track!==null&&person.track!==undefined?' · tracker '+person.track+' (proposta, non garanzia)':''}${person.identity_via_link?' · identità da collegamento confermato':''}`:'';
   renderPersonCrops();
   if(person&&!person.non_player){const draft=positionDraft(analysis);$('wfPositionStatus').textContent=!review?.projectable&&!draft?'Rilevata, da posizionare: correggi il punto dei piedi nella foto.':draft&&(draft.world[0]<-3||draft.world[0]>12||draft.world[1]<-3||draft.world[1]>21)?'La proposta è fuori dalla pianta: correggila o scegli “Posizione sconosciuta”.':draft?.source==='foot_projection'?'Punto proposto dai piedi: controllalo, poi Salva e prossima.':'Punto collegato a foto e mappa: Salva e prossima quando corrisponde.';}
   else $('wfPositionStatus').textContent=person?.non_player?'Esclusa: rilevazione e provenienza conservate, ripristinabile.':'Seleziona una rilevazione in foto, mappa o elenco.';
  }
  if(p==='people_done')renderPeopleDone();
  if(p==='rally')renderRally();
  if(p==='touches')renderTouch();
  if(p==='summary')renderSummary();
  if(['person','identity','map'].includes(p))maybeRunPerson();else {personAutoToken++;clearTimeout(personRetryTimer);}
  if(p==='ball')maybeRunBallAll();
  if(p==='review')renderReview();
  renderTracking();
  updateTeamLegends();
  applyPersonReviewLayout();
  drawFrameOverlay();drawPhoto();drawMap();save();
 }
 updateFooter();
}
$('wfNext').onclick=()=>{
 if($('wfNext').disabled)return;
 const p=phase();if(p==='video'){go('frame');return;}
 if(p==='frame'){pauseMedia();action(()=>{chooseFrame(analysis,mediaTime()+media.offset);calibrationDraft(analysis);});return;}
 if(p==='calibrate'){action(()=>confirmCalibration(analysis,orientationChoiceFromUi()));return;}
 if(p==='person'){go(peopleReviewCompletion(analysis).complete?'people_done':'ball');return;}
 if(p==='people_done'){go('rally');return;}
 if(p==='ball'){go('rally');return;}
 if(p==='rally'){$('wfAnalyzeRally').click();return;}
 if(p==='touches'){$('wfTouchSaveNext').click();return;}
 if(p==='summary'){$('wfExport').click();return;}
 if(p==='review'){if(currentFrame(analysis)?.calibration)$('wfSaveNextPerson').click();else go('calibrate');return;}
 if(['identity','map'].includes(p)){$('wfSaveNextPerson').click();return;}
};
function stepsOpen(){
 const rally=analysis?.rally_review;
 return reachableSteps({matched:matched(),hasFrame:!!analysis&&w().time!==null,calibrated:!!analysis&&!!currentFrame(analysis)?.calibration,
  touches:rally?.contacts?.length?rallyRows(rally.contacts,rally).length:0});
}
for(let i=0;i<8;i++)$('wfStepGo'+i).onclick=()=>{
 if(!analysis||visibleStep(phase())===i||!stepsOpen()[i])return;
 if(phase()==='calibrate')delete w().fieldDraft;
 go(STEP_TARGETS[i]);
};
$('wfBack').onclick=()=>{const p=phase();if(p==='calibrate')delete w().fieldDraft;go(({frame:'video',calibrate:'frame',person:'calibrate',ball:'person',identity:'person',map:'person',review:currentFrame(analysis)?.calibration?'person':'frame',people_done:'person',rally:'people_done',touches:'rally',summary:'touches'})[p]??'video');};
$('wfOtherFrame').onclick=()=>go('frame');
function showReviewFrame(time){trackingIssue=null;reviewFrame(analysis,time);go('review');}
function stepReview(delta){const frames=[...w().frames].sort((a,b)=>a.t-b.t),index=frames.findIndex(f=>f.t===w().time);const next=frames[index+delta];if(next)showReviewFrame(next.t);}
$('wfReviewPrevious').onclick=()=>stepReview(-1);$('wfReviewNext').onclick=()=>stepReview(1);
function renderReview(){
 const frames=[...w().frames].sort((a,b)=>a.t-b.t),f=currentFrame(analysis),index=frames.indexOf(f),progress=frameProgress(f);
 const list=$('wfReviewFrames');list.replaceChildren();let checked=0,pending=0;
 for(const frame of frames){const p=frameProgress(frame);checked+=p.checked;pending+=p.pending;const b=document.createElement('button');b.type='button';b.textContent=`${(frame.t-media.offset).toFixed(3)} s · ${p.checked} controllati${p.pending?' · '+p.pending+' da controllare':''}${!p.total?' · nessuna persona indicata':''}`;b.setAttribute('aria-pressed',String(frame===f));b.onclick=()=>showReviewFrame(frame.t);list.append(b);}
 $('wfReviewSummary').textContent=`${frames.length} fotogrammi · ${checked} persone controllate · ${pending} persone da controllare`;
 $('wfReviewTime').textContent=`${index+1} / ${frames.length}`;$('wfReviewPrevious').disabled=index<=0;$('wfReviewNext').disabled=index>=frames.length-1;
 renderContacts();
 $('wfReviewStatus').textContent=w().tracking?`${f.people.filter(p=>['human','human_legacy'].includes(p.identity_source)&&!p.non_player).length} identità confermate · ${f.people.filter(p=>p.identity_source==='proposal').length} proposte · ${progress.excluded} esclusi. Le posizioni richiedono una verifica separata.`:!f.calibration?'Campo da confermare: premi “Correggi fotogramma”.':!progress.total?'Nessuna persona indicata: aggiungi quelle visibili con “Correggi fotogramma”.':`${progress.checked} persone controllate · ${progress.excluded} non giocatori · ${progress.pending} da controllare in questa foto`;
}

function rallyReview(){
 analysis.rally_review??={...defaultRallyRange({time:currentFrame(analysis)?.t,offset:media.offset,duration:mediaDuration()}),contacts:[]};
 return analysis.rally_review;
}
function contactPeople(){
 const people=[];
 for(const f of analysis.person_proposals?.frames??[])for(const p of f.people)people.push({t:f.t,bbox:p.bbox,identity_confirmed:false});
 for(const f of w().frames)for(const p of f.people){
  if(p.non_player||!p.bbox)continue;const id=identityList(analysis).find(i=>i.id===p.identity);
  people.push({t:f.t,bbox:p.bbox,team:id?.team||'',athlete_id:id?.id||null,jersey:id?.jersey??null,
   identity_confirmed:!!id&&['human','human_legacy'].includes(p.identity_source)});
 }
 return people;
}
function contactCalibration(){return currentFrame(analysis)?.calibration??w().frames.find(f=>f.calibration)?.calibration??null;}
function calibrationMatrix(){return contactCalibration()?.matrix??null;}
function generateContacts({openTouches=false}={}){
 const rally=rallyReview();
 if(!analysis.ball?.points?.length){finishRally('error','Manca la traiettoria della palla in questo intervallo: analisi scambio non completata.');return false;}
 try{
  const proposals=proposeContacts(analysis.ball,contactPeople(),rally);
  rally.contacts=enrichContacts(mergeContactProposals(rally.contacts,proposals,rally),analysis.ball,calibrationMatrix(),{outcome:rally.outcome??null,rally});
  record(analysis,'contact_proposals',null,{start:rally.start,end:rally.end,count:proposals.length});
  const first=rallyRows(rally.contacts,rally).find(r=>r.review_state==='proposed')??rallyRows(rally.contacts,rally)[0];
  if(first)rally.selected_contact_id=first.id;
  save();
  finishRally('done',`Analisi scambio completata: ${rally.contacts.filter(r=>r.t>=rally.start&&r.t<=rally.end).length} momenti da verificare nello scambio. Tocco, atleta e azione non sono confermati.`);
  if(openTouches)go('touches');else render();
  return true;
 }catch(e){finishRally('error','Proposte non generate: '+e.message);return false;}
}
function ballCovers(start,end){
 const b=analysis.ball;if(!b?.points?.length)return false;
 const pts=b.points.filter(p=>p.t>=start&&p.t<=end);
 return pts.length>=Math.max(5,(end-start)*3)&&Number(b.start)<=start+.6&&Number(b.end)>=end-.6;
}
function peopleCover(start,end){
 const covered=(analysis.person_proposals?.frames??[]).filter(f=>f.t>=start&&f.t<=end).length;
 return covered>=Math.max(2,(end-start)*1.5);
}
function finishRally(state,text){
 rallyRunning=false;rallyStage=null;
 setRallyStatus(state,text);
 if(text)$('wfContactStatus').textContent=text;
}
function rallyOutcome(outcome,stageLabel){
 // Cancelled/error release the busy state (runJob finally) and the
 // rally state here, so a new start is always possible afterwards.
 if(outcome==='cancelled')finishRally('cancelled',`Analisi scambio annullata durante ${stageLabel}: nessun risultato applicato. Puoi avviarla di nuovo.`);
 else if(outcome==='error'||outcome==='unavailable')finishRally('error',`Analisi scambio non riuscita durante ${stageLabel}. Puoi avviarla di nuovo.`);
 else if(outcome==='busy'){
  // Another job grabbed the slot first: queue for real, do not drop.
  rallyRunning=false;rallyStage=null;
  const rally=rallyReview();
  rallyQueue.request({owner:analysis,start:rally.start,end:rally.end,skipBall:stageLabel!=='elaborazione della palla',waitingFor:activeFeedbackJob});
 }
}
function runRallyBallThenPeople(start,end){
 const ref=makeTimeReference(media.offset);
 rallyStage='ball';
 setRallyStatus('running',`Elaborazione palla in corso, solo nello scambio ${start}–${end} s (non tutto il video)…`);
 $('wfContactStatus').textContent='Manca la palla in questo intervallo: calcolo solo la traiettoria dello scambio scelto, non tutto il video…';
 runJob('run_ball_trajectory',{...ref.jobArgs(start,end),netX:null,netTopY:null,videoName:analysis.video_name,videoSize:analysis.video_size},out=>{
  const fresh=parseBall(ref.checkResult(out,start,end),{allowEmpty:true});
  const outside=(analysis.ball?.points??[]).filter(p=>p.t<start||p.t>end);
  const merged=mergeBall([{points:outside,model_sha256:analysis.ball?.model_sha256??null,time_reference:analysis.ball?.time_reference??null},fresh],
   Math.min(start,analysis.ball?.start??start),Math.max(end,analysis.ball?.end??end));
  merged.complete=!!analysis.ball?.complete;
  analysis.ball=merged;record(analysis,'rally_ball_interval',null,{start,end,points:fresh.points.length});save();
  setTimeout(()=>runRallyPeopleThenContacts({skipBall:true,internal:true}),0);
 },'wfContactStatus','ball',({onProgress,signal})=>runBrowserBall({sourceVideo:video,start,end,offset:media.offset,onProgress,signal}))
 .then(outcome=>{if(outcome!=='done')rallyOutcome(outcome,'elaborazione della palla');});
}
function runRallyPeopleThenContacts({skipBall=false,internal=false}={}){
 const rally=rallyReview();let start=Number($('wfRallyStart').value),end=Number($('wfRallyEnd').value);
 if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start||end-start>120){
  finishRally('error','Scegli uno scambio valido, massimo 120 secondi.');return;
 }
 // Works saved with an interval beyond the video are cut to it; the
 // engines refuse times outside the file.
 const inside=clampRallyRange({start,end,offset:media.offset,duration:mediaDuration()});
 if(!inside){finishRally('error','Lo scambio scelto è fuori dal video aperto. Segna inizio e fine dalla riproduzione.');return;}
 ({start,end}=inside);$('wfRallyStart').value=start;$('wfRallyEnd').value=end;
 rally.start=start;rally.end=end;
 // Existing reviewed/manual contacts in this interval are preserved;
 // re-analysing never regenerates them away.
 const existing=rally.contacts.filter(r=>r.t>=start&&r.t<=end);
 save();
 if(!internal&&rallyRunning){
  setRallyStatus('running',`Analisi dello scambio già in corso (${rallyStage==='ball'?'elaborazione della palla':'elaborazione delle persone'}): non avvio un doppione.`);
  return;
 }
 if(!internal&&rallyQueue.pending()){
  const q=rallyQueue.pending();
  setRallyStatus('waiting',`In attesa di ${jobLabel(q.waitingFor)}: l’analisi dello scambio ${q.start}–${q.end} s è già in coda e partirà da sola. Non avvio un doppione.`);
  return;
 }
 const needsBall=!skipBall&&!ballCovers(start,end);
 if(needsBall&&existing.length&&analysis.ball?.points?.some(p=>p.t>=start&&p.t<=end)){
  rally.selected_contact_id=existing.find(r=>r.review_state==='proposed')?.id??existing[0].id;
  finishRally('done',`${existing.length} momenti già presenti nello scambio, conservati.`);go('touches');return;
 }
 const needsPeople=!(needsBall||peopleCover(start,end));
 if(!needsBall&&!needsPeople){
  rallyRunning=true;rallyStage='people';
  generateContacts({openTouches:true});return;
 }
 // An elaboration is needed. If another job is active the request is
 // really queued and starts by itself when that job finishes, is
 // cancelled or errors: no false "Aspetto…" promise.
 const decision=rallyRequestDecision({activeJob:activeFeedbackJob,queued:!!rallyQueue.pending(),rallyRunning:false});
 if(decision==='queue'||decision==='already-queued'){
  rallyRunning=false;rallyStage=null;
  rallyQueue.request({owner:analysis,start,end,skipBall,waitingFor:activeFeedbackJob});
  return;
 }
 rallyRunning=true;
 if(needsBall){runRallyBallThenPeople(start,end);return;}
 rallyStage='people';
 setRallyStatus('running',`Elaborazione persone in corso, solo nello scambio ${start}–${end} s…`);
 const ref=makeTimeReference(media.offset);
 $('wfContactStatus').textContent='Mancano le persone nello scambio: genero le proposte solo in questo intervallo, poi i momenti da verificare…';
 runJob('run_person_proposals',{...ref.jobArgs(start,end),step:.5,videoName:analysis.video_name,videoSize:analysis.video_size},out=>{
  const fresh=parsePersonProposals(ref.checkResult(out,start,end));
  const kept=(analysis.person_proposals?.frames??[]).filter(f=>f.t<start||f.t>end);
  analysis.person_proposals={...fresh,frames:[...kept,...fresh.frames].sort((a,b)=>a.t-b.t)};
  record(analysis,'rally_person_proposals',null,{start,end,frames:fresh.frames.length,preserved_frames:kept.length});
  save();generateContacts({openTouches:true});
 },'wfContactStatus','person',async({onProgress,signal})=>{
  const frames=[];for(let t=start;t<=end+.001;t+=.5){
   const out=await runBrowserPerson({sourceVideo:video,projectTime:t,offset:media.offset,signal,
    onProgress:p=>onProgress({job:'person',...p,fraction:Math.min(.95,(t-start)/(end-start)),detail:`Persone nello scambio: ${t.toFixed(1)} / ${end.toFixed(1)} s`})});
   frames.push(...out.frames);
  }
  return {schema:'rallylab-person-proposals/1',model_id:frames.length?'rfdetr-nano-quantized':null,step_seconds:.5,
   time_reference:{clock:'project',project_offset_seconds:media.offset,project_start:start,project_end:end,file_start:start-media.offset,file_end:end-media.offset},frames};
 }).then(outcome=>{if(outcome!=='done')rallyOutcome(outcome,'elaborazione delle persone');});
}
function selectedContact(){
 const rally=analysis?.rally_review;if(!rally?.contacts?.length)return null;
 const rows=rallyRows(rally.contacts,rally);
 return rows.find(r=>r.id===rally.selected_contact_id)??rows.find(r=>r.review_state==='proposed')??rows[0]??null;
}
function touchCounts(){
 const rally=rallyReview(),rows=rally.contacts.filter(r=>r.t>=rally.start&&r.t<=rally.end);
 return {rows,total:rows.length,confirmed:rows.filter(r=>r.review_state==='confirmed').length,
  excluded:rows.filter(r=>r.review_state==='excluded').length,undetermined:rows.filter(r=>r.review_state==='undetermined').length,
  proposed:rows.filter(r=>r.review_state==='proposed').length};
}
function renderPeopleDone(){
 const c=peopleReviewCompletion(analysis),fmt=t=>`${(t-media.offset).toFixed(3)} s`;
 const scope=c.scope.kind==='interval'?`intervallo ${fmt(c.scope.start)}–${fmt(c.scope.end)}`
  :c.scope.kind==='frame'?`fotogramma a ${fmt(c.scope.t)}`:`${c.frames} fotogrammi scelti (${c.scope.times.map(fmt).join(', ')})`;
 $('wfPeopleDoneSummary').textContent=c.complete
  ?`Completato: ${scope} · ${c.reviewed} di ${c.total} persone revisionate.`
  :`Non ancora completato: ${scope} · ${c.reviewed} di ${c.total} persone revisionate, ${c.pending} da revisionare.`;
 $('wfPeopleDoneDetail').textContent=`Ambito: ${scope}. Esclusioni, identità, note e calibrazione sono conservate. Puoi tornare a correggere le persone in qualsiasi momento.`;
 $('wfPeopleDoneContinue').disabled=!c.complete;
}
function renderRally(){
 const rally=rallyReview();
 if(document.activeElement!==$('wfRallyStart'))$('wfRallyStart').value=rally.start;
 if(document.activeElement!==$('wfRallyEnd'))$('wfRallyEnd').value=rally.end;
 const start=Number($('wfRallyStart').value),end=Number($('wfRallyEnd').value),valid=Number.isFinite(start)&&Number.isFinite(end)&&end>start;
 const missing=[];
 if(valid&&!ballCovers(start,end))missing.push('traiettoria palla in questo intervallo');
 if(valid&&!peopleCover(start,end))missing.push('proposte persone in questo intervallo');
 if(!calibrationMatrix())missing.push('calibrazione campo confermata');
 const existing=valid?rally.contacts.filter(r=>r.t>=start&&r.t<=end).length:0;
 $('wfRallyReadiness').textContent=!valid?'Segna inizio e fine validi dello scambio.'
  :missing.length?`Da elaborare solo in questo intervallo: ${missing.join('; ')}. Persone, palla e annotazioni già disponibili saranno riusate.`
  :`Pronto: palla e persone disponibili in questo intervallo${existing?` · ${existing} momenti già presenti, conservati`:''}.`;
 $('wfAnalyzeRally').disabled=!valid||rallyRunning||rallyStatus.state==='waiting';
 $('wfReviewExistingTouches').hidden=!existing;
 syncRallyJobStatus();syncVideoNav();
}
function touchEvidenceText(row){
 const d=normalizeDirection(row.direction),ev=row.evidence||{};
 const observed=ev.ball==='observed'?`Osservato: palla osservata${ev.ball_score!==null&&ev.ball_score!==undefined?` (punteggio ${Number(ev.ball_score).toFixed(2)})`:''}, cambio direzione ${ev.trajectory_angle_deg??'—'}°, distanza dal riquadro persona ${ev.proximity_image??'—'}.`
  :ev.ball==='manual'?'Osservato: momento aggiunto manualmente da te.':'Evidenza automatica limitata: verifica nel video.';
 const estimated=ev.estimated_points_nearby?`Stimato: ${ev.estimated_points_nearby} punti palla stimati vicini, solo contesto e mai prova del contatto.`:'Stimato: nessun punto stimato usato come prova.';
 const direction=d?` Direzione reale: ${d.real.observed_count??d.real.observed_points.length} punti osservati; zone DVW schematizzate ${d.schematic.status==='confirmed'?'confermate':'da confermare o ignote'}.`:'';
 return `${observed} ${estimated}${direction} ${ev.text||''}`;
}
function fillTouchEvaluation(action,selected){
 const sel=$('wfTouchEvaluation');sel.replaceChildren();
 const none=document.createElement('option');none.value='';none.textContent='Non valutata (facoltativa)';sel.append(none);
 for(const o of evaluationOptions(action)){const el=document.createElement('option');el.value=o.symbol;el.textContent=`${o.symbol} · ${o.label}`;sel.append(el);}
 sel.value=selected||'';
 const info=evaluationInfo(action,sel.value);
 $('wfTouchEvaluationInfo').textContent=info?`${sel.value} ${info.label}: ${info.description} Valutazione separata dal contatto: si conferma solo salvando questa scelta.`
  :'Nessun voto richiesto per completare la revisione. Contatto confermato non significa valutazione confermata.';
}
function fillTouchZones(action,row){
 for(const [which,id,labelId] of [['start','wfTouchStartZone','wfTouchStartZoneLabel'],['end','wfTouchEndZone','wfTouchEndZoneLabel']]){
  const sem=ZONE_SEMANTICS[action]?.[which],sel=$(id);
  $(labelId).textContent=sem?sem.label:(which==='start'?'Zona partenza':'Zona arrivo');
  sel.replaceChildren();const none=document.createElement('option');none.value='';none.textContent='Ignota';sel.append(none);
  for(const z of sem?.allowed??[1,2,3,4,5,6,7,8,9]){const o=document.createElement('option');o.value=z;o.textContent=z;sel.append(o);}
  const dir=normalizeDirection(row?.direction);
  sel.value=row?.[which+'_zone']??dir?.schematic[which+'_zone']??'';
 }
 const sem=ZONE_SEMANTICS[action];
 $('wfTouchZoneInfo').textContent=sem?`${sem.start.description} ${sem.end.description} Zone ignote restano ignote: nessun valore inventato.`:'Scegli prima il fondamentale per la semantica delle zone.';
}
function renderTouchSkill(rally,row){
 const calibration=contactCalibration(),state=w();
 const inputs=[rally.start,rally.end,rally.contacts,analysis.ball,analysis.person_proposals,calibration,state.frames,analysis.corrections.at(-1)];
 if(!touchSkillsCache||inputs.some((input,i)=>input!==touchSkillsCache.inputs[i])){
  const frames=[...(analysis.person_proposals?.frames??[]),...state.frames];
  touchSkillsCache={inputs,proposals:proposeTouchSkills(rally,{ball:analysis.ball,frames,
   matrix:calibration?.matrix,orientation:calibration?.court_orientation})};
 }
 const proposal=touchSkillsCache.proposals.get(row.id),choices=$('wfTouchSkillChoices');
 choices.replaceChildren();
 $('wfTouchSkillReason').textContent=proposal?(proposal.actions.length?'Proposta da verificare. ':'Fondamentale da scegliere. ')+proposal.reason:'';
 for(const action of proposal?.actions??[]){
  const button=document.createElement('button');button.type='button';button.className='quiet';
  button.textContent=`Usa ${SKILLS[action]} · ${ACTIONS[action]}`;
  button.onclick=()=>{
   if(touchDecision!=='yes'||selectedContact()!==row)return;
   const field=$('wfTouchAction');field.value=action;field.onchange();touchDraftFromProposal=true;field.focus();
  };
  choices.append(button);
 }
}
function replayAvailable(row){
 return canReplayTouch(row)&&matched()&&row.t>=media.offset&&row.t<media.offset+mediaDuration();
}
function syncTouchReplayPanel(row){
 const available=replayAvailable(row)&&!replayReviewDirty,open=available&&replayTouchId===row.id;
 const toggle=$('wfToggleTouchReplay');toggle.hidden=!available;toggle.textContent=open?'Nascondi 3D':'Mostra 3D';
 toggle.setAttribute('aria-expanded',String(open));$('wfTouchReplay').hidden=!open;
 $('wfTouchMedia').classList.toggle('with-replay',open);
}
function closeReplayForEdit(){
 replayReviewDirty=true;replayTouchId=null;syncTouchReplayPanel(selectedContact());
}
function drawTouchReplay(fileTime){
 const clock=$('wfTouchReplayTime'),info=$('wfTouchReplayInfo'),canvas=$('wfTouchReplayCanvas');
 if(!Number.isFinite(fileTime)){
  paintTouchReplay(canvas,null);clock.textContent='';delete clock.dataset.projectTime;delete clock.dataset.fileTime;
  info.textContent='Attendo lo stesso fotogramma del video.';return;
 }
 const time=makeTimeReference(media.offset).projectTime(fileTime);
 const scene=touchReplayAt(time,{row:selectedContact(),ball:analysis.ball,reviewedFrames:w().frames,
  personFrames:analysis.person_proposals?.frames,calibration:contactCalibration()});
 paintTouchReplay(canvas,scene,$('wfTouchReplayView').value);
 clock.dataset.projectTime=String(time);clock.dataset.fileTime=String(fileTime);
 clock.textContent=media.offset?`Video ${fileTime.toFixed(3)} s · progetto ${time.toFixed(3)} s`:`Tempo video ${fileTime.toFixed(3)} s`;
 const ballLabels={estimated_3d:'Posizione della palla al tocco stimata in 3D.',observed_projection:'Palla osservata nel video, proiettata sul pavimento.',estimated_projection:'Punto palla stimato e proiettato sul pavimento.'};
 info.textContent=[scene.atTouch?'Tocco con valutazione confermata.':'',ballLabels[scene.marker?.basis]??'Posizione della palla non disponibile.',
  scene.people.length?`Sagome dal fotogramma a ${scene.peopleTime.toFixed(3)} s (progetto).`:'Posizioni delle atlete non disponibili.'].filter(Boolean).join(' ');
}
function renderTouch(){
 const rally=rallyReview(),counts=touchCounts(),row=selectedContact();
 $('wfTouchTitle').textContent=counts.total?counts.total===1?'1 momento da verificare':`${counts.total} momenti da verificare`:'Nessun momento proposto';
 const index=row?counts.rows.findIndex(r=>r.id===row.id):-1;
 $('wfTouchProgress').textContent=row?`Momento ${index+1} di ${counts.total} · ${row.t.toFixed(2)} s · ${REVIEW_STATES[row.review_state]} · confermati ${counts.confirmed}, esclusi ${counts.excluded}, non determinabili ${counts.undetermined}, da rivedere ${counts.proposed}`:'Aggiungi un contatto mancante oppure torna alla scelta scambio.';
 $('wfTouchQuestion').textContent=row?`A ${row.t.toFixed(2)} s: che cosa è osservabile qui?`:'Che cosa è osservabile qui?';
 const ctx=rally.context??{before:3,after:3};
 if(document.activeElement!==$('wfTouchBefore'))$('wfTouchBefore').value=ctx.before??3;
 if(document.activeElement!==$('wfTouchAfter'))$('wfTouchAfter').value=ctx.after??3;
 if(row&&touchFormKey!==row){
  touchFormKey=row;touchDraftFromProposal=false;replayReviewDirty=false;
  touchDecision=row.review_state==='confirmed'?(row.observable==='no_contact'?'no_contact':'yes'):row.review_state==='excluded'?'no':row.review_state==='undetermined'?'undetermined':null;
  $('wfTouchTeam').value=row.team||'';$('wfTouchJersey').value=row.jersey??'';$('wfTouchTime').value=row.t.toFixed(2);
  const act=$('wfTouchAction');act.replaceChildren();
  for(const a of CONTACT_ACTIONS){const o=document.createElement('option');o.value=a;o.textContent=a==='contact'?'Sconosciuto':ACTIONS[a];act.append(o);}
  act.value=row.action||'contact';
  fillTouchEvaluation(act.value,row.evaluation_status==='confirmed'?row.evaluation:'');
  fillTouchZones(act.value,row);
  const list=$('wfTouchAthletes');list.replaceChildren();
  for(const idn of identityList(analysis)){const o=document.createElement('option');o.value=idn.jersey;o.label=`${w().team_names[idn.team]} #${idn.jersey}${idn.nickname?' '+idn.nickname:''}`;list.append(o);}
  renderTouchSkill(rally,row);
 }
 syncTouchReplayPanel(row);
 for(const [id,value] of [['wfTouchYes','yes'],['wfTouchNoContact','no_contact'],['wfTouchNo','no'],['wfTouchUndetermined','undetermined']])$(id).setAttribute('aria-pressed',String(touchDecision===value));
 $('wfTouchFields').hidden=!['yes','no_contact'].includes(touchDecision);
 $('wfTouchSkill').hidden=!row||!$('wfTouchSkillReason').textContent||['no_contact','no','undetermined'].includes(touchDecision);
 for(const button of $('wfTouchSkillChoices').children)button.disabled=touchDecision!=='yes';
 $('wfTouchEvidence').textContent=row?touchEvidenceText(row):'';
 $('wfTouchPrevious').disabled=index<=0;$('wfTouchSkip').disabled=!row;$('wfTouchSaveNext').disabled=!row||!touchDecision;
 $('wfTouchSaveNext').textContent=counts.proposed<=1&&row?.review_state==='proposed'?'Salva e vai al riepilogo':'Salva e prossimo momento';
 if(phase()==='touches')updateFooter();
 syncVideoNav();
}
function renderSummary(){
 const rally=rallyReview(),counts=touchCounts();
 $('wfRallyOutcome').value=rally.outcome?.status==='confirmed'?rally.outcome.winner:'';
 const outside=rally.contacts.length-counts.total;$('wfSummaryStatus').textContent=`Scambio ${rally.start.toFixed(2)}–${rally.end.toFixed(2)} s · ${counts.total} momenti in questo intervallo · ${counts.confirmed} confermati · ${counts.excluded} esclusi · ${counts.undetermined} non determinabili · ${counts.proposed} ancora da rivedere.${outside?` ${outside} eventi fuori intervallo conservati nel progetto JSON, fuori da tabella, conteggi ed export di questo scambio.`:''}`;
 $('wfExportStatus').textContent=counts.proposed||counts.undetermined
  ?`Export parziale possibile: ${counts.proposed+counts.undetermined} casi incerti restano dichiarati incerti; le proposte non diventano tocchi confermati.`
  :'Tutti i momenti hanno una decisione. Valutazioni e zone non confermate restano ignote nel DVW.';
 renderContacts();
}
function renderContacts(){
 if(!analysis||!['summary','review'].includes(phase()))return;const rally=rallyReview();
 if(document.activeElement!==$('wfRallyStart'))$('wfRallyStart').value=rally.start;
 if(document.activeElement!==$('wfRallyEnd'))$('wfRallyEnd').value=rally.end;
 $('wfRallyOutcome').value=rally.outcome?.status==='confirmed'?rally.outcome.winner:'';
 const body=$('wfContactRows');body.replaceChildren();
 for(const row of rallyRows(rally.contacts,rally)){
  const tr=document.createElement('tr');
  const time=document.createElement('td'),tb=document.createElement('button');tb.type='button';tb.textContent=row.t.toFixed(2)+' s';
  tb.onclick=()=>openTouch(row);
  time.append(tb);
  if(replayAvailable(row)){
   const replay=document.createElement('button');replay.type='button';replay.textContent='3D';
   replay.setAttribute('aria-label',`Apri 3D del tocco a ${row.t.toFixed(2)} s`);replay.onclick=()=>openTouch(row,{replay:true});time.append(replay);
  }
  tr.append(time);
  const team=document.createElement('td'),teamSel=document.createElement('select');
  for(const [v,label] of [['','Non attribuita'],['near',w().team_names.near],['far',w().team_names.far]]){const o=document.createElement('option');o.value=v;o.textContent=label;teamSel.append(o);}
  teamSel.value=row.team||'';team.append(teamSel);tr.append(team);
  const athlete=document.createElement('td'),jersey=document.createElement('input');jersey.type='number';jersey.min=1;jersey.max=99;jersey.placeholder='?';jersey.value=row.jersey??'';
  athlete.append(document.createTextNode(row.athlete_id?row.athlete_id+' ':'Non assegnata '),jersey);tr.append(athlete);
  const act=document.createElement('td'),actSel=document.createElement('select');
  for(const a of CONTACT_ACTIONS){const o=document.createElement('option');o.value=a;o.textContent=a==='contact'?'Sconosciuta':ACTIONS[a];actSel.append(o);}
  actSel.value=row.action;act.append(actSel);tr.append(act);
  const dir=document.createElement('td');
  const zoneSel=(value,label)=>{const sel=document.createElement('select');sel.setAttribute('aria-label',label);
   for(const z of ['',1,2,3,4,5,6,7,8,9]){const o=document.createElement('option');o.value=z;o.textContent=z||'?';sel.append(o);}
   sel.value=value??'';return sel;};
  const direction=normalizeDirection(row.direction);
  const startZone=zoneSel(row.start_zone??direction?.schematic.start_zone,ZONE_SEMANTICS[row.action]?.start.label??'Zona partenza'),endZone=zoneSel(row.end_zone??direction?.schematic.end_zone,ZONE_SEMANTICS[row.action]?.end.label??'Zona arrivo');
  dir.append(document.createTextNode(direction?'Zone DVW schematizzate ':'Direzione: conferma attacco/battuta '),startZone,document.createTextNode(' → '),endZone,
   document.createTextNode(direction?` (${direction.schematic.status==='confirmed'?'confermate, entrano nel DVW':'da confermare'}) · direzione reale: ${direction.real.observed_count??direction.real.observed_points.length} punti osservati conservati nel progetto, ${direction.real.floor_distance_m??'—'} m proiezione pavimento`:''));tr.append(dir);
  const val=document.createElement('td'),ratingSel=document.createElement('select');ratingSel.setAttribute('aria-label','Valutazione tocco');
  for(const [v,label] of [['','Non valutata'],...evaluationOptions(row.action).map(o=>[o.symbol,`${o.symbol} · ${o.label}`])]){const o=document.createElement('option');o.value=v;o.textContent=label;ratingSel.append(o);}
  ratingSel.value=row.evaluation_status==='confirmed'?row.evaluation||'':''; // proposal shown as text, never preselected as confirmed
  val.append(ratingSel,document.createTextNode(row.evaluation_status==='confirmed'?' confermata':row.evaluation_proposal?.value?` proposta: ${row.evaluation_proposal.evidence}`:row.evaluation_proposal?` ${row.evaluation_proposal.evidence}`:' nessuna proposta'));tr.append(val);
  const ev=document.createElement('td');ev.textContent=row.evidence?.text||'';tr.append(ev);
  const rev=document.createElement('td');rev.append(document.createTextNode(REVIEW_STATES[row.review_state]+' '));
  for(const [state,label] of [['confirmed','Conferma'],['proposed','Riapri'],['excluded','Escludi']]){
   const b=document.createElement('button');b.type='button';b.textContent=label;
   b.onclick=()=>{try{
     const review={state,action:actSel.value,team:teamSel.value,jersey:jersey.value===''?null:Number(jersey.value),
      evaluation:state==='confirmed'?ratingSel.value:'',start_zone:startZone.value,end_zone:endZone.value,
      athlete_id:teamSel.value===row.team&&Number(jersey.value||0)===row.jersey?row.athlete_id:null};
     // applyContactReview keeps the direction enrichContacts just
     // computed on first serve/spike confirmation (next.direction is
     // still null then) and preserves human-confirmed zones.
     rally.contacts=applyContactReview(rally.contacts,row,{...review,observable:row.observable},analysis.ball,calibrationMatrix(),{outcome:rally.outcome??null,rally});
     const next=rally.contacts.find(r=>r.id===row.id);
     record(analysis,'contact_review',row,next);save();render();
     $('wfExportStatus').textContent=`Contatto a ${row.t.toFixed(2)} s: ${REVIEW_STATES[state]}. Salvato nel progetto.`;
    }catch(e){$('wfExportStatus').textContent=e.message;}};
   rev.append(b);
  }
  tr.append(rev);body.append(tr);
 }

}

$('wfPeopleDoneContinue').onclick=()=>go('rally');
$('wfPeopleDoneCorrect').onclick=()=>go('person');
$('wfMarkRallyStart').onclick=()=>{const rally=rallyReview();rally.start=Number((mediaTime()+media.offset).toFixed(2));$('wfRallyStart').value=rally.start;save();renderRally();};
$('wfMarkRallyEnd').onclick=()=>{const rally=rallyReview();rally.end=Number((mediaTime()+media.offset).toFixed(2));$('wfRallyEnd').value=rally.end;save();renderRally();};
for(const id of ['wfRallyStart','wfRallyEnd'])$(id).oninput=()=>{const rally=rallyReview(),value=Number($(id).value);if(Number.isFinite(value))rally[id==='wfRallyStart'?'start':'end']=value;save();renderRally();};
$('wfAnalyzeRally').onclick=()=>runRallyPeopleThenContacts();
$('wfReviewExistingTouches').onclick=()=>{
 const rally=rallyReview(),rows=rallyRows(rally.contacts,rally);
 openTouch(rows.find(row=>row.review_state==='proposed')??rows[0]);
};
for(const [id,value] of [['wfTouchYes','yes'],['wfTouchNoContact','no_contact'],['wfTouchNo','no'],['wfTouchUndetermined','undetermined']])$(id).onclick=()=>{const row=selectedContact();if(row&&touchFormKey!==row)renderTouch();touchDecision=value;
 if(value!=='yes')closeReplayForEdit();
 if(value!=='yes'&&touchDraftFromProposal){$('wfTouchAction').value='contact';$('wfTouchAction').onchange();}
 if(value==='no_contact'&&$('wfTouchAction').value==='contact'){$('wfTouchAction').value='pass';fillTouchEvaluation('pass','=');fillTouchZones('pass',row);}
 renderTouch();};
$('wfTouchAction').onchange=()=>{const row=selectedContact(),action=$('wfTouchAction').value;
 touchDraftFromProposal=false;closeReplayForEdit();fillTouchEvaluation(action,touchDecision==='no_contact'&&action==='pass'?'=':'');fillTouchZones(action,row);};
$('wfTouchEvaluation').onchange=()=>{closeReplayForEdit();fillTouchEvaluation($('wfTouchAction').value,$('wfTouchEvaluation').value);};
$('wfTouchTime').oninput=closeReplayForEdit;
for(const id of ['wfTouchBefore','wfTouchAfter'])$(id).oninput=()=>{const rally=rallyReview();rally.context={before:Math.max(0,Math.min(30,Number($('wfTouchBefore').value)||0)),after:Math.max(0,Math.min(30,Number($('wfTouchAfter').value)||0))};save();};
$('wfTouchHighlight').onclick=()=>{touchHighlight=!touchHighlight;clearTimeout(touchHighlightTimer);
 $('wfTouchHighlight').setAttribute('aria-pressed',String(touchHighlight));
 if(touchHighlight)touchHighlightTimer=setTimeout(()=>{touchHighlight=false;$('wfTouchHighlight').setAttribute('aria-pressed','false');drawPhoto();},8000); // temporary
 drawPhoto();};
function openTouch(row,{replay=false}={}){if(!row)return;stopPlayback();rallyReview().selected_contact_id=row.id;touchFormKey=null;touchDecision=null;replayTouchId=replay?row.id:null;go('touches');}
$('wfTouchPrevious').onclick=()=>{const rows=touchCounts().rows,row=selectedContact(),i=rows.findIndex(r=>r.id===row?.id);if(i>0)openTouch(rows[i-1]);};
$('wfTouchSkip').onclick=()=>{
 const rally=rallyReview(),rows=touchCounts().rows,row=selectedContact();if(!row)return;
 rally.skipped_contact_ids=[...new Set([...(rally.skipped_contact_ids??[]),row.id])];
 const next=rows.find(r=>r.review_state==='proposed'&&r.id!==row.id&&!rally.skipped_contact_ids.includes(r.id));
 save();if(next)openTouch(next);else go('summary');
};
$('wfTouchSaveNext').onclick=()=>{
 const rally=rallyReview(),row=selectedContact();if(!row||!touchDecision)return;
 try{
  const enteredTime=Number($('wfTouchTime').value);
  const t=enteredTime===Number(row.t.toFixed(2))?row.t:enteredTime;
  let rows=rally.contacts.map(r=>r.id===row.id?retimeContact(r,t,rally):r);
  const current=rows.find(r=>r.id===row.id);
  const state=['yes','no_contact'].includes(touchDecision)?'confirmed':touchDecision==='no'?'excluded':'undetermined';
  const observable=touchDecision==='yes'?'contact':touchDecision==='no_contact'?'no_contact':touchDecision==='no'?'none':'undetermined';
  const team=$('wfTouchTeam').value,jersey=$('wfTouchJersey').value===''?null:Number($('wfTouchJersey').value);
  const identity=team&&jersey?identityList(analysis).find(i=>i.team===team&&i.jersey===jersey):null;
  rows=applyContactReview(rows,current,{state,observable,action:$('wfTouchAction').value,team,jersey,
   athlete_id:identity?.id??(team===current.team&&jersey===current.jersey?current.athlete_id:null),
   evaluation:state==='confirmed'?$('wfTouchEvaluation').value:'',
   start_zone:state==='confirmed'?$('wfTouchStartZone').value:'',end_zone:state==='confirmed'?$('wfTouchEndZone').value:''},
   analysis.ball,calibrationMatrix(),{outcome:rally.outcome??null,rally});
  rally.contacts=rows.sort((a,b)=>a.t-b.t);
  rally.skipped_contact_ids=(rally.skipped_contact_ids??[]).filter(id=>id!==row.id);
  record(analysis,'contact_review',row,rally.contacts.find(r=>r.id===row.id));save();
  const next=rally.contacts.find(r=>r.review_state==='proposed'&&r.t>=rally.start&&r.t<=rally.end&&!(rally.skipped_contact_ids??[]).includes(r.id));
  touchFormKey=null;touchDecision=null;
  if(next)openTouch(next);else go('summary');
 }catch(e){$('wfTouchStatus').textContent=e.message;}
};
$('wfTouchAdd').onclick=()=>{
 const rally=rallyReview(),t=Number((mediaTime()+media.offset).toFixed(2));
 try{
  const row=manualContact(t,rally);
  if(rally.contacts.some(r=>Math.abs(r.t-t)<.01))throw Error('C’è già un momento a questo timestamp.');
  rally.contacts=[...rally.contacts,row].sort((a,b)=>a.t-b.t);rally.selected_contact_id=row.id;
  record(analysis,'contact_manual',null,row);save();touchFormKey=null;renderTouch();
  $('wfTouchStatus').textContent=`Contatto mancante aggiunto a ${t.toFixed(2)} s: decidilo tu, non è confermato.`;
 }catch(e){$('wfTouchStatus').textContent=e.message;}
};
$('wfTouchPlay').onclick=()=>{
 const row=selectedContact();if(!row)return;
 const rate=Number($('wfTouchRate').value)||1;
 const rally=rallyReview();
 rally.context={before:Math.max(0,Math.min(30,Number($('wfTouchBefore').value)||0)),after:Math.max(0,Math.min(30,Number($('wfTouchAfter').value)||0))};save();
 // Context may extend beyond the rally, clamped only by video limits.
 const win=contextWindow(row.t-media.offset,{...rally.context,duration:mediaDuration()});
 touchContextStart=win.start;
 seek(win.start); // pauses and clears any old limit/timer
 touchPlayUntil=win.end;
 const token = playToken;
 touchPlayTimer=setTimeout(()=>{touchPlayTimer=null;if(token === playToken)playMedia(rate);},80);
 $('wfTouchStatus').textContent=`Contesto ${(win.start+media.offset).toFixed(2)}–${(win.end+media.offset).toFixed(2)} s (${rally.context.before} s prima, ${rally.context.after} s dopo), anche fuori scambio entro il video.`;
};
$('wfTouchRate').onchange=()=>{
 const rate=Number($('wfTouchRate').value)||1;
 if(!mediaPaused()){const limit=touchPlayUntil;playMedia(rate);touchPlayUntil=limit;}
 else{mediaRate=rate;video.playbackRate=rate;}
};
$('wfTouchPrevFrame').onclick=()=>seek(Math.max(0,mediaTime()-1/30));
$('wfTouchNextFrame').onclick=()=>seek(Math.min(Math.max(0,(mediaDuration()||0)-.05),mediaTime()+1/30));
$('wfTouchOpenSummary').onclick=()=>go('summary');
// A button clicked with the mouse gives the focus back, so Enter and
// Space keep meaning save and play; keyboard focus is left alone.
document.addEventListener?.('click',e=>{
 if(e.detail>0&&phase()==='touches')e.target?.closest?.('button')?.blur();
});
// Opening the position question by hand also brings the map near (phone).
$('wfPanelPosition').ontoggle=()=>{$('wfWorkspace').dataset.guided=$('wfPanelPosition').open?'position':guidedStep;};
document.addEventListener?.('keydown',e=>{
 if(homeVisible||e.defaultPrevented||!analysis||phase()!=='touches')return;
 // Arrows on the focused zoomed photo keep panning it.
 if(e.target===photo&&previewWindow(w().camera).zoom>1&&e.key.startsWith('Arrow'))return;
 const command=touchShortcut({key:e.key,ctrlKey:e.ctrlKey,metaKey:e.metaKey,altKey:e.altKey,repeat:e.repeat,tag:e.target?.tagName,editable:!!e.target?.isContentEditable});
 if(!command)return;
 e.preventDefault();e.stopPropagation();
 if(command.type==='answer')$({yes:'wfTouchYes',no_contact:'wfTouchNoContact',no:'wfTouchNo',undetermined:'wfTouchUndetermined'}[command.value]).click();
 else $({save:'wfTouchSaveNext',play:'wfPlayPause',context:'wfTouchPlay',skip:'wfTouchSkip',frame:command.delta<0?'wfTouchPrevFrame':'wfTouchNextFrame'}[command.type]).click();
},true);
$('wfSummaryBackTouches').onclick=()=>go('touches');
$('wfSummaryExportWork').onclick=()=>$('wfExport').click();
$('wfRallyOutcome').onchange=()=>{const rally=rallyReview(),winner=$('wfRallyOutcome').value;
 rally.outcome=winner?{status:'confirmed',winner}:{status:'unknown',winner:''};
 rally.contacts=enrichContacts(rally.contacts,analysis.ball,calibrationMatrix(),{outcome:rally.outcome,rally});
 record(analysis,'rally_outcome',null,rally.outcome);save();render();
 $('wfExportStatus').textContent=winner?'Esito scambio confermato: i voti proposti ora devono essere sostenuti da punto/errore o da catena confermata, altrimenti restano ignoti.':'Esito scambio sconosciuto: nessun voto terminale proposto.';};


$('wfContactsDVW').onclick=()=>{const rally=rallyReview();try{
 const name=media.kind==='demo'?'clip-132-134.mp4':file?.name;
 const source={name,offset:media.offset,duration:mediaDuration()};
 const out=contactsToDVW(rally.contacts,{source:analysis.video_name||'video',sourceStart:0,sourceEnd:rally.end,duration:Math.max(rally.end,analysis.end||rally.end),hasAudio:false},
  {homeHalf:$('wfDvwHome').value,setNumber:Number($('wfDvwSet').value),rally,video:source});
 const url=URL.createObjectURL(new Blob([out.text],{type:'text/plain'}));const a=document.createElement('a');a.href=url;a.download='rallylab-scambio.dvw';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 const excluded=out.manifest.excluded,unknownEval=out.diagnostics.filter(d=>d.code==='unknown_evaluation');
 $('wfExportStatus').textContent=`DVW esportato con ${out.manifest.compatibility.action_count} eventi e associato a ${name}. I tempi partono dall’inizio di questo file.${excluded.length?` ${excluded.length} eventi esclusi restano nel progetto JSON e nel CSV.`:''}${unknownEval.length?` ${unknownEval.length} valutazioni ignote (~), rilette dal parser OpenVolleyScout.`:''}`;
 }catch(e){$('wfExportStatus').textContent='DVW non esportato: '+e.message;}};
$('wfContactsCSV').onclick=()=>{const rally=rallyReview(),url=URL.createObjectURL(new Blob([contactsToCSV(rally.contacts)],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='rallylab-contatti-scambio.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};

function renderSavedContext(){
 const report=reviewReport(analysis),root=$('wfSavedContext');root.hidden=!report.conflicts.length&&!report.initial_lineup.length;
 const rows=$('wfInitialLineup');rows.replaceChildren();
 for(const team of ['near','far']){
  const players=report.initial_lineup.filter(p=>p.team===team).sort((a,b)=>a.rotation_slot-b.rotation_slot);
  const row=document.createElement('p');row.textContent=`${report.team_names[team]??team} · formazione salvata: `+players.map(p=>`posto ${p.rotation_slot}: ${p.jersey===null?'?':'#'+p.jersey}${p.is_libero?' (libero, titolare '+(p.starter_jersey??'?')+')':''}`).join(' · ');rows.append(row);
 }
 const list=$('wfDataConflicts');list.replaceChildren();
 const kinds={historical_binding:'Vecchia associazione video diversa: conferma attuale conservata',lineup_value:'Formazione precedente diversa: valore attuale conservato',human_binding:'Associazione umana precedente diversa',draft_reference:'Bozza del riferimento diversa',identity:'Dati identità diversi dalla formazione',duplicate_identity:'Identità duplicata nel fotogramma',stale_calibration:'Posizione da riconfermare dopo la calibrazione'};
 for(const c of report.conflicts){const row=document.createElement('p');row.textContent=`${c.t===undefined?'':c.t.toFixed(3)+' s · '}${c.person??c.workflow.id} · ${kinds[c.kind]??c.kind}${c.old_jersey!==undefined?' · vecchia maglia '+(c.old_jersey??'?')+' / attuale '+(c.current_jersey??'?'):''}`;list.append(row);}
 $('wfConflictCount').textContent=`${report.conflicts.length} conflitti da controllare. Formazioni, conferme precedenti e bozze sono conservate nel JSON.`;
}
$('wfUndo').onclick=()=>{const before=history.pop();if(!before)return;invalidateJobs();analysis=before;formKey=null;message('Ultima modifica annullata.');if(w().time!==null)setMediaTime(w().time-media.offset);render();};

// Crop sequence of the possible same athlete across frames. Images
// come from native FFmpeg stills on desktop (data URLs, canvas-safe)
// or a throwaway video element on the web; the main photo, its
// timestamp and boxes never move while crops load.
async function cropSourceImage(projectTime){
 const key=Math.round(projectTime*1000);if(cropImageCache.has(key))return cropImageCache.get(key);
 const promise=(async()=>{
  if(window.__TAURI__&&pendingNative||window.__TAURI__&&nativeFrame){
   const [frame]=await extractNativeFrames([Math.max(0,projectTime-media.offset)],640);return loadNativeStill(frame);
  }
  if(Math.abs(projectTime-(currentFrame(analysis)?.t??-99))<.04)return mediaSource();
  const clone=document.createElement('video');clone.muted=true;clone.playsInline=true;clone.preload='auto';clone.src=video.currentSrc||video.src;
  await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Timeout ritaglio')),4000);clone.onloadedmetadata=()=>{clearTimeout(t);resolve();};clone.onerror=e=>{clearTimeout(t);reject(e);};});
  clone.currentTime=Math.max(0,Math.min(projectTime-media.offset,(clone.duration||1)-.05));
  await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Timeout ritaglio')),4000);clone.onseeked=()=>{clearTimeout(t);resolve();};clone.onerror=e=>{clearTimeout(t);reject(e);};});
  return clone;
 })();
 cropImageCache.set(key,promise);promise.catch(()=>cropImageCache.delete(key));return promise;
}
function renderPersonCrops(){
 const root=$('wfPersonCrops');if(!root?.replaceChildren)return;
 const person=currentPerson(analysis),candidates=person&&!person.non_player?associationCandidates(analysis):[];
 const token=++cropToken;root.replaceChildren();
 const status=$('wfCropStatus');
 for(const id of ['wfLinkSame','wfLinkDifferent','wfLinkUndetermined','wfCropFullFrame'])$(id).disabled=!selectedCrop;
 if(!person){status.textContent='Seleziona una rilevazione per vedere i ritagli.';return;}
 if(!candidates.length){status.textContent='Nessuna associazione proposta in altri fotogrammi per questa rilevazione.';return;}
 const labels={tracker:'tracker (proposta)',identity_proposal:'identità proposta',confirmed_identity:'identità confermata',human_link:'collegamento tuo'};
 const states={proposed:'da decidere',same:'stessa persona ✓',different:'persona diversa ✕',undetermined:'non determinabile ?'};
 status.textContent=selectedCrop?`Ritaglio ${(selectedCrop.t-media.offset).toFixed(3)} s · ${states[selectedCrop.link_status]}: decidi qui sotto.`:`${candidates.length} ritagli proposti: tocca uno per decidere.`;
 for(const candidate of candidates.slice(0,24)){
  const b=document.createElement('button');b.type='button';b.className='person-crop';
  b.dataset.status=candidate.link_status;b.setAttribute('aria-pressed',String(selectedCrop?.t===candidate.t&&selectedCrop?.person_id===candidate.person_id));
  b.setAttribute('aria-label',`Ritaglio a ${(candidate.t-media.offset).toFixed(3)} secondi, ${labels[candidate.source]??candidate.source}, ${states[candidate.link_status]}`);
  const canvas=document.createElement('canvas');canvas.width=72;canvas.height=96;canvas.className='crop-canvas';
  const caption=document.createElement('span');caption.textContent=`${(candidate.t-media.offset).toFixed(2)} s · ${states[candidate.link_status]}`;
  b.append(canvas,caption);
  b.onclick=()=>{selectedCrop=candidate;render();};
  root.append(b);
  cropSourceImage(candidate.t).then(image=>{
   if(token!==cropToken)return;const ctx=canvas.getContext('2d');if(!ctx)return;
   const iw=image.videoWidth||image.naturalWidth||image.width,ih=image.videoHeight||image.naturalHeight||image.height;if(!iw||!ih)return;
   const [x1,y1,x2,y2]=candidate.bbox,padX=(x2-x1)*.35,padY=(y2-y1)*.12;
   const sx=Math.max(0,(x1-padX)*iw),sy=Math.max(0,(y1-padY)*ih),sw=Math.min(iw-sx,(x2-x1+2*padX)*iw),sh=Math.min(ih-sy,(y2-y1+2*padY)*ih);
   ctx.drawImage(image,sx,sy,sw,sh,0,0,canvas.width,canvas.height);
   ctx.strokeStyle='#ffe09b';ctx.lineWidth=2;ctx.strokeRect((x1*iw-sx)/sw*canvas.width,(y1*ih-sy)/sh*canvas.height,(x2-x1)*iw/sw*canvas.width,(y2-y1)*ih/sh*canvas.height);
  }).catch(()=>{caption.textContent+= ' · immagine non caricata';});
 }
}
function decideCrop(decision){
 if(!selectedCrop)return;
 const ref=selectedCrop.ref,labels={same:'Stessa persona',different:'Persona diversa',undetermined:'Non determinabile'};
 if(action(()=>{decidePersonLink(analysis,ref,decision);if(w().tracking)proposeWorkflowTracking(analysis);}))
  message(`${labels[decision]} a ${(ref.t-media.offset).toFixed(3)} s: decisione salvata, correzioni precedenti conservate.`);
}

function identityDraft(){if(!analysis)return;w().identityDraft={key:formKey,team,participation,jersey:$('wfJersey').value,role:$('wfRole').value,name:$('wfPersonName').value,nickname:$('wfPersonNickname').value,detectionNote:$('wfDetectionNote').value,stableNote:$('wfStableNote').value};save();}
$('wfJersey').oninput=()=>{identityDraft();updateAlreadyTagged();};$('wfRole').onchange=identityDraft;for(const id of ['wfPersonName','wfPersonNickname','wfDetectionNote','wfStableNote'])$(id).oninput=identityDraft;

$('wfAllDetections').onclick=()=>{const panel=$('wfDetectionsPanel');panel.hidden=!panel.hidden;$('wfAllDetections').setAttribute('aria-expanded',String(!panel.hidden));};
$('wfCloseDetections').onclick=()=>{$('wfDetectionsPanel').hidden=true;$('wfAllDetections').setAttribute('aria-expanded','false');};
for(const [id,value] of [['wfPartAthlete','athlete'],['wfPartNon','non_participant'],['wfPartUndetermined','undetermined']])$(id).onclick=()=>{
 participation=value;identityDraft();guidedStep=value==='non_participant'?'participation':'identity';
 render();applyGuided(currentPerson(analysis),{focus:value!=='non_participant'});
};
for(const id of ['wfCameraView','wfTeamAHalf','wfNearSideline'])$(id).onchange=()=>{
 if(!analysis)return;
 const cameraView=$('wfCameraView').value;
 let half=$('wfTeamAHalf').value;
 if(cameraView==='side'&&!['left','right'].includes(half))half='left';
 if(cameraView==='end'&&!['near','far'].includes(half))half='near';
 calibrationDraft(analysis);
 w().fieldDraft.court_orientation_choice={cameraView,teamAViewHalf:half,nearSideline:$('wfNearSideline')?.value,source:'human'};
 save();render();
};
for(const [id,value] of [['wfTeamA','near'],['wfTeamB','far'],['wfTeamUnknown','unknown']])$(id).onclick=()=>{team=value;identityDraft();render();};
$('wfRename').onclick=()=>action(()=>{if(team==='unknown')throw Error('Scegli prima Squadra A o B per rinominarla.');const name=$('wfTeamName').value.trim();if(!name||name.length>60)throw Error('Scrivi un nome da 1 a 60 caratteri.');const before=w().team_names[team];w().team_names[team]=name;record(analysis,'workflow_team_name',{team,name:before},{team,name});});
$('wfNonPlayer').onclick=()=>{if(action(()=>markNonPlayer(analysis,$('wfAllowCorrection').checked))){formKey=null;message('Non partecipa al gioco in questo fotogramma: rilevazione, provenienza e scelta conservate. Ripristinabile dall’elenco; rigenerando qui non ricompare come nuova.');}};
$('wfRestorePerson').onclick=()=>{if(action(()=>restorePerson(analysis))){formKey=null;message('Rilevazione ripristinata con identità e posizione precedenti, se c’erano.');}};
// Advancing to the next player moves and zooms the photo onto them:
// the frame follows the person, never leaves them off-screen.
function advanceAndFocus(fn){return action(()=>{fn();focusPerson(currentPerson(analysis));});}
const cardValues=()=>({team,jersey:$('wfJersey').value==='' ? null : Number($('wfJersey').value),role:$('wfRole').value,allowCorrection:$('wfAllowCorrection').checked,name:$('wfPersonName').value,nickname:$('wfPersonNickname').value,detectionNote:$('wfDetectionNote').value,stableNote:$('wfStableNote').value});

$('wfGuidedBack').onclick=()=>{if(guidedStep==='done')guidedStep=associationCandidates(analysis).some(c=>c.link_status==='proposed')?'comparison':currentFrame(analysis)?.calibration?'position':'identity';else{const i=GUIDED_ORDER.indexOf(guidedStep);guidedStep=GUIDED_ORDER[Math.max(0,i-1)]??'participation';}render();applyGuided(currentPerson(analysis),{focus:true});};
$('wfGuidedNext').onclick=()=>{
 if(guidedStep==='participation'&&participation==='non_participant'){$('wfSaveNextPerson').click();return;}
 if(guidedStep==='done'||guidedStep==='comparison'){$('wfSaveNextPerson').click();return;}
 const candidates=associationCandidates(analysis).some(c=>c.link_status==='proposed');
 const review=framePeopleReview(analysis).find(r=>r.person.id===currentPerson(analysis)?.id);
 let next=guidedStep==='participation'?'identity':guidedStep==='identity'?(review&&!review.placementConfirmed&&currentFrame(analysis)?.calibration?'position':candidates?'comparison':'done'):candidates?'comparison':'done';
 if(next==='position'&&review?.placementConfirmed)next=candidates?'comparison':'done';
 guidedStep=next;render();applyGuided(currentPerson(analysis),{focus:true});
};
$('wfAlreadyCompare').onclick=()=>{guidedStep='comparison';render();applyGuided(currentPerson(analysis),{focus:true});};
function afterPersonSaved(){
 formKey=null;
 const next=nextPendingPersonAcrossFrames(analysis);
 if(next){
  if(next.frame.t!==w().time){w().time=next.frame.t;seek(next.frame.t-media.offset);}
  w().selected=next.person.id;guidedKey=null;focusPerson(next.person);render();applyGuided(next.person,{focus:true});
  message('Scheda salvata. Prossima persona da revisionare.');
  return;
 }
 if(peopleReviewCompletion(analysis).complete){go('people_done');message('Persone completate nell’ambito scelto.');}
}
$('wfSaveNextPerson').onclick=()=>{
 if(participation==='non_participant'){
  if(action(()=>markNonPlayer(analysis,$('wfAllowCorrection').checked,{advance:true})))afterPersonSaved();
  return;
 }
 if(action(()=>savePersonReview(analysis,{...cardValues(),participation})))afterPersonSaved();
};
$('wfUnrecognizable').onclick=()=>action(()=>markUnrecognizable(analysis));
$('wfPositionUnknown').onclick=()=>{if(action(()=>savePersonReview(analysis,{...cardValues(),positionUnknown:true})))afterPersonSaved();};
$('wfPrevPerson').onclick=()=>{if(advanceAndFocus(()=>adjacentPerson(analysis,-1))){formKey=null;message('Persona precedente nello stesso fotogramma.');}};
$('wfSkipPerson').onclick=()=>{if(advanceAndFocus(()=>adjacentPerson(analysis,1,{skip:true}))){formKey=null;message('Saltata per ora: resta da rivedere, nessuna decisione registrata.');}};
$('wfLinkSame').onclick=()=>decideCrop('same');
$('wfLinkDifferent').onclick=()=>decideCrop('different');
$('wfLinkUndetermined').onclick=()=>decideCrop('undetermined');
$('wfCropFullFrame').onclick=()=>{if(!selectedCrop)return;const ref=selectedCrop.ref,frame=w().frames.find(f=>f.t===ref.t);
 if(frame){action(()=>{w().time=frame.t;w().selected=ref.person;delete w().positionDraft;});formKey=null;selectedCrop=null;seek(frame.t-media.offset);message(`Fotogramma intero a ${(frame.t-media.offset).toFixed(3)} s, stessa scheda persona.`);}
 else{action(()=>{chooseFrame(analysis,ref.t);calibrationDraft(analysis);});message('Fotogramma intero aperto: conferma il campo proposto, poi la stessa scheda persona.');}};

// Person review fits the real window: photo and map side by side at
// their own aspect ratios, compact panel, no page scroll. Sizes are
// recomputed from the workspace box on render and on resize.
function applyPersonReviewLayout(){
 const workspace=$('wfWorkspace');if(!workspace?.getBoundingClientRect)return;
 // Phones stack photo, card and map in CSS: no inline sizes there.
 if(!['person','identity','map','review'].includes(phase())||globalThis.matchMedia?.('(max-width:600px)')?.matches){
  // Leaving person review (e.g. Palla, where the map column is gone):
  // clear the inline photo/map/panel sizes so the frame reclaims the
  // whole workspace width instead of keeping the person-step size.
  workspace.style.gridTemplateColumns='';
  for(const id of ['wfPhotoPanel','wfMapPanel','wfTask']){const el=$(id);if(el?.style){el.style.width='';el.style.height='';}}
  return;
 }
 const box=workspace.getBoundingClientRect();if(box.width<200||box.height<200)return;
 const aspect=mediaWidth()&&mediaHeight()?mediaWidth()/mediaHeight():16/9;
 const t=mapTransform();const toolbar=Number($('wfPhotoPanel').querySelector?.('.photo-toolbar')?.offsetHeight)||0;
 const layout=personReviewLayout({width:box.width,height:box.height,photoAspect:aspect,mapAspect:t.widthM/t.heightM,chrome:Math.max(36,toolbar+2)});
 workspace.style.gridTemplateColumns=`${layout.photo.width}px ${layout.map.width}px ${layout.panel.width}px`;
 const photoPanel=$('wfPhotoPanel'),mapPanel=$('wfMapPanel'),task=$('wfTask');
 photoPanel.style.width=layout.photo.width+'px';photoPanel.style.height=layout.photo.height+'px';
 mapPanel.style.width=layout.map.width+'px';mapPanel.style.height=layout.map.height+'px';
 task.style.width=layout.panel.width+'px';task.style.height=layout.panel.height+'px';
}
function contentRect(canvas){
 const box=canvas.getBoundingClientRect(),scale=Math.min(box.width/canvas.width,box.height/canvas.height);
 return {left:box.left+(box.width-canvas.width*scale)/2,top:box.top+(box.height-canvas.height*scale)/2,width:canvas.width*scale,height:canvas.height*scale,scale};
}
function imagePoint(e){const r=contentRect(photo),c=previewWindow(w().camera);return [c.x+(e.clientX-r.left)/r.width*c.width,c.y+(e.clientY-r.top)/r.height*c.height];}
function imagePixel(point){const c=previewWindow(w().camera);return [(point[0]-c.x)/c.width*photo.width,(point[1]-c.y)/c.height*photo.height];}
function focusPerson(person){
 if(!person)return;let c=person.bbox?personPreview(person.bbox):previewWindow({zoom:3,cx:person.point[0],cy:person.point[1]-.07});c=previewWindow(c);const point=person.placement?.image;if(point&&(point[0]<c.x||point[0]>c.x+c.width||point[1]<c.y||point[1]>c.y+c.height))c={zoom:1,cx:.5,cy:.5};w().camera=c;
}
function cross(ctx,point,color='#ffe09b'){
 const [x,y]=imagePixel(point),scale=contentRect(photo).scale||1,size=10/scale;ctx.strokeStyle=color;ctx.lineWidth=2/scale;ctx.beginPath();ctx.moveTo(x-size,y);ctx.lineTo(x+size,y);ctx.moveTo(x,y-size);ctx.lineTo(x,y+size);ctx.stroke();
}
function personLabel(p){
 if(p.non_player)return `${p.id} · Non partecipa al gioco`;
 const identity=identityList(analysis).find(i=>i.id===p.identity);
 if(identity)return `${w().team_names[identity.team]} #${identity.jersey}${p.identity_source==='proposal'?' ?':''}`;
 return p.unrecognizable?`${p.id} · Non riconoscibile`:p.id;
}
function drawPeople(ctx,canvas,people,view={x:0,y:0,width:1,height:1}){
 const scale=contentRect(canvas).scale||1,pixel=point=>[(point[0]-view.x)/view.width*canvas.width,(point[1]-view.y)/view.height*canvas.height],labels=[];
 for(const candidate of people){
  const selected=candidate.id===w().selected,identity=identityList(analysis).find(i=>i.id===candidate.identity),reviewState=analysis&&currentFrame(analysis)?.people.includes(candidate)?framePeopleReview(analysis).find(r=>r.person.id===candidate.id)?.state:null,color=selected?'#ffe09b':reviewState==='excluded'?'#87929b':reviewState==='confirmed'?'#78e3c2':reviewState==='to_verify'?'#ffae52':'#73b5b5';
  ctx.globalAlpha=selected||w().show_labels===true?1:.55;ctx.strokeStyle=color;ctx.lineWidth=(selected?3.5:1.5)/scale;ctx.setLineDash(reviewState==='proposal'||reviewState==='excluded'?[6/scale,4/scale]:[]);
  if(candidate.bbox&&(['person','identity','map','review','rally'].includes(phase())||phase()==='touches'&&touchHighlight||selected||identity)){const [x,y]=pixel(candidate.bbox.slice(0,2)),[r,b]=pixel(candidate.bbox.slice(2));ctx.strokeRect(x,y,r-x,b-y);}
  if(w().show_labels!==true&&!selected)continue; // labels hidden by default, touches included
  const text=selected?personLabel(candidate)===candidate.id?candidate.id:`${candidate.id} · ${personLabel(candidate)}`:`${candidate.id}${identity?' · '+(identity.team==='near'?'A':'B')+' #'+identity.jersey:''}${reviewState==='excluded'?' ×':reviewState==='to_verify'?' ?':''}`;
  const [x,y]=pixel(candidate.bbox?candidate.bbox.slice(0,2):candidate.point);ctx.font=`bold ${12/scale}px system-ui`;
  labels.push({x,y,anchorX:x,anchorY:y,text,selected,color,width:Math.min(canvas.width,ctx.measureText(text).width+10/scale),height:20/scale});
 }
 for(const label of compactLabels(labels,canvas.width,canvas.height,{gap:3/scale})){
  // Declutter may move a label, never its box: draw a leader back to the
  // exact bbox corner so the ID cannot look attached to another athlete.
  if(Math.abs(label.y-label.anchorY)>1||Math.abs(label.x-label.anchorX)>1){ctx.strokeStyle=label.color;ctx.lineWidth=1.5/scale;ctx.setLineDash([]);ctx.beginPath();ctx.moveTo(label.x+4/scale,label.y+label.height/2);ctx.lineTo(label.anchorX,label.anchorY);ctx.stroke();}
  ctx.globalAlpha=label.selected||w().show_labels===true?1:.75;ctx.fillStyle='#0b141fe8';ctx.fillRect(label.x,label.y,label.width,label.height);ctx.fillStyle=label.color;ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(label.text,label.x+5/scale,label.y+label.height/2);
 }
 ctx.setLineDash([]);ctx.globalAlpha=1;
}
function drawFrameOverlay(){
 const ctx=frameOverlay.getContext('2d');frameOverlay.width=mediaWidth()||960;frameOverlay.height=mediaHeight()||540;ctx.clearRect(0,0,frameOverlay.width,frameOverlay.height);
 if(phase()!=='frame'||!matched()||!decoded()||mediaPaused()===false){if(phase()==='frame')$('wfFrameStatus').textContent=mediaSeeking()?'Attendi il fotogramma…':'Metti in pausa per vedere le persone disponibili.';return;}
 const f=framePreview(analysis,mediaTime()+media.offset);
 if(f?.people.length){drawPeople(ctx,frameOverlay,f.people);$('wfFrameStatus').textContent=`${f.people.length} persone in overlay. Dopo “Usa questo fotogramma” conferma il campo e clicca la persona.`;}
 else $('wfFrameStatus').textContent='Nessuna persona rilevata in questo fotogramma. Dopo la calibrazione puoi indicare i piedi a mano; i riquadri automatici richiedono risultati di analisi.';
}

function drawPhoto(){
 if(!analysis)return;const ctx=photo.getContext('2d');
 if(mediaWidth()&&mediaHeight()&&(photo.width!==mediaWidth()||photo.height!==mediaHeight())){photo.width=mediaWidth();photo.height=mediaHeight();}
 ctx.clearRect(0,0,photo.width,photo.height);
 if(phase()==='video'||phase()==='frame'&&!nativeFrame)return;
 if(phase()==='frame'&&nativeFrame){if(nativeFrame.image)ctx.drawImage(nativeFrame.image,0,0,photo.width,photo.height);return;}
 if(!$('wfTouchReplay').hidden){
  if(!decoded()){drawTouchReplay(null);return;}
  drawTouchReplay(nativeFrame?nativeFrame.presentedTime:mediaTime());
 }
 if(!ready()&&!['rally','touches','people_done'].includes(phase())){ctx.fillStyle='#b8cbd7';ctx.font='16px system-ui';ctx.fillText('Attendo il fotogramma corrispondente…',20,35);return;}
 const c=previewWindow(w().camera);w().camera={zoom:c.zoom,cx:c.cx,cy:c.cy};photo.style.cursor=['person','review'].includes(phase())?'crosshair':c.zoom>1?'grab':'default';
 const bgSource=phase()==='calibrate'&&courtBackground?.time===currentFrame(analysis)?.t?courtBackground.source:mediaSource();const bgW=bgSource?.naturalWidth||bgSource?.videoWidth||mediaWidth(),bgH=bgSource?.naturalHeight||bgSource?.videoHeight||mediaHeight();ctx.drawImage(bgSource,c.x*bgW,c.y*bgH,c.width*bgW,c.height*bgH,0,0,photo.width,photo.height);
 $('wfZoom').textContent=c.zoom.toFixed(c.zoom%1?1:0).replace('.',',')+'× · '+Math.round(c.zoom*100)+'%';$('wfZoomOut').disabled=c.zoom<=1;$('wfZoomIn').disabled=c.zoom>=6;
 if(phase()==='calibrate'&&(courtBackground?.time!==currentFrame(analysis)?.t||sourceLooksBlack(courtBackground.source))){
  for(let i=0;i<4;i++)$('wfCorner'+i).hidden=true;
  ctx.fillStyle='rgba(11,20,31,.92)';ctx.fillRect(0,0,photo.width,photo.height);
  ctx.fillStyle='#ffd7d7';ctx.font='bold 20px system-ui';ctx.textAlign='center';
  ctx.fillText('Fotogramma scelto non caricato',photo.width/2,photo.height/2-12);
  ctx.font='16px system-ui';ctx.fillText('Nessuna proposta campo su nero: carico lo still reale o segnalo l’errore.',photo.width/2,photo.height/2+20);
  ctx.textAlign='left';return;
 }
 if(phase()==='calibrate'){
  const points=calibrationDraft(analysis);ctx.save();ctx.globalAlpha=($('wfLineOpacity')?.value??75)/100;ctx.lineWidth=3;
  const seg=(a,b)=>{const c=clipSegment(a,b);if(!c)return;ctx.beginPath();ctx.moveTo(...imagePixel(c[0]));ctx.lineTo(...imagePixel(c[1]));ctx.stroke();};
  try{for(const line of courtLines(points)){ctx.strokeStyle=line.kind==='net'?'#ff4fd8':line.kind==='attack'?'#ffae52':'#5ff16a';ctx.setLineDash(line.kind==='net'?[7,5]:[]);seg(line.points[0],line.points[1]);}
   ctx.setLineDash([]);ctx.strokeStyle='#5ff16a';
   for(let i=0;i<4;i++)seg(points[i],points[(i+1)%4]);
   const posts=netEnabled()?netPosts(points):[];
   if(netEnabled()){
   // Net elevation at the confirmed height: posts, tape, mesh, antennae.
   const netH=Number($('wfNetHeight')?.value||workflow(analysis).net_height_m||2.24);
   const detectedNet=w().fieldDraft?.net??null;const net=netGeometry(points,netH,detectedNet);
   const draw=netDrawSegments(net);
   if(draw.tape&&draw.bottom){ctx.strokeStyle='rgba(255,79,216,.35)';ctx.lineWidth=1;
    for(let i=1;i<12;i++){const t=i/12,a=[draw.tape[0][0]+(draw.tape[1][0]-draw.tape[0][0])*t,draw.tape[0][1]+(draw.tape[1][1]-draw.tape[0][1])*t],b=[draw.bottom[0][0]+(draw.bottom[1][0]-draw.bottom[0][0])*t,draw.bottom[0][1]+(draw.bottom[1][1]-draw.bottom[0][1])*t];seg(a,b);}}
   ctx.strokeStyle='#ff4fd8';ctx.lineWidth=4;if(draw.tape)seg(draw.tape[0],draw.tape[1]);
   ctx.strokeStyle='#00dcff';ctx.lineWidth=3;if(draw.bottom)seg(draw.bottom[0],draw.bottom[1]);
   ctx.strokeStyle='#ff4fd8';ctx.lineWidth=3;draw.posts.forEach(s2=>{if(s2)seg(s2[0],s2[1]);});
   ctx.strokeStyle='#ff5f57';ctx.lineWidth=3;draw.antennae.forEach(s2=>{if(s2)seg(s2[0],s2[1]);});
   const [lx,ly]=imagePixel(net.label);ctx.globalAlpha=1;ctx.font='bold 15px system-ui';const weak=detectedNet&&(detectedNet.confidence==='molto bassa'||(detectedNet.coverage??1)<.4);const label=weak?`Rete da verificare · confidenza molto bassa`:detectedNet?`Rete rilevata ${netH.toFixed(2).replace('.',',')} m · telo 1 m`:`Nastro rete ${netH.toFixed(2).replace('.',',')} m`;const tw=ctx.measureText(label).width;ctx.fillStyle='rgba(11,20,31,.88)';ctx.fillRect(lx-tw/2-7,ly-26,tw+14,22);ctx.fillStyle='#ffd7f4';ctx.textAlign='center';ctx.fillText(label,lx,ly-10);ctx.textAlign='left';
   net.tops.forEach((point,i)=>{const h=$('wfNet'+i);if(!h)return;const r2=contentRect(photo),outer2=$('wfPhotoSurface').getBoundingClientRect(),left=(r2.left-outer2.left+(point[0]-c.x)/c.width*r2.width)/outer2.width*100,top=(r2.top-outer2.top+(point[1]-c.y)/c.height*r2.height)/outer2.height*100;h.style.left=left+'%';h.style.top=top+'%';h.hidden=left<0||left>100||top<0||top>100;});
   posts.forEach((point,i)=>{const h=$('wfPost'+i),r2=contentRect(photo),outer2=$('wfPhotoSurface').getBoundingClientRect(),left=(r2.left-outer2.left+(point[0]-c.x)/c.width*r2.width)/outer2.width*100,top=(r2.top-outer2.top+(point[1]-c.y)/c.height*r2.height)/outer2.height*100;h.style.left=left+'%';h.style.top=top+'%';h.hidden=left<0||left>100||top<0||top>100;});
   }else{for(const id of ['wfNet0','wfNet1','wfPost0','wfPost1']){const h=$(id);if(h)h.hidden=true;}}
  }catch{for(let i=0;i<2;i++){$('wfPost'+i).hidden=true;const nh=$('wfNet'+i);if(nh)nh.hidden=true;}ctx.beginPath();points.forEach((point,i)=>{const [x,y]=imagePixel(point);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});ctx.closePath();ctx.strokeStyle='#ff9f91';ctx.stroke();}
  ctx.restore();const r=contentRect(photo),outer=$('wfPhotoSurface').getBoundingClientRect();
  points.forEach((point,i)=>{const h=$('wfCorner'+i),left=(r.left-outer.left+(point[0]-c.x)/c.width*r.width)/outer.width*100,top=(r.top-outer.top+(point[1]-c.y)/c.height*r.height)/outer.height*100;h.style.left=left+'%';h.style.top=top+'%';h.hidden=left<0||left>100||top<0||top>100;});
  return;
 }
 const f=currentFrame(analysis),person=currentPerson(analysis);drawBall(ctx);
 if(['rally','touches'].includes(phase())){
  const t=mediaTime()+media.offset;
  const proposalFrame=(analysis.person_proposals?.frames??[]).filter(fr=>Math.abs(fr.t-t)<=.35).sort((a,b)=>Math.abs(a.t-t)-Math.abs(b.t-t))[0];
  const people=proposalFrame?proposalFrame.people.map((q,i)=>({id:q.id??`P${i+1}`,bbox:q.bbox,point:q.bbox?[(q.bbox[0]+q.bbox[2])/2,q.bbox[3]]:[.5,.5],identity:null,identity_source:'proposal'})):[];
  drawPeople(ctx,photo,people,c);
 }else drawPeople(ctx,photo,f.people,c);
 if(person&&!person.non_player&&!['rally','touches'].includes(phase())){const point=['person','identity','map'].includes(phase())?positionDraft(analysis)?.image:person.placement?.image;if(point)cross(ctx,point);}
}
function mapView(){const v=w()?.mapView;return previewWindow(['person','identity','map'].includes(phase())&&v?.time===w().time&&v?.person===w().selected?v:{});}
function mapTransform(){const o=currentOrientation();return mapViewTransform(o??{near_physical_end:'y0',team_a_physical_half:'y0',team_b_physical_half:'y18'},w()?.map_rotation_deg??null);}
function mapGeometry(){const t=mapTransform(),base=Math.min((map.width-32)/t.widthM,(map.height-32)/t.heightM),view=mapView(),scale=base*view.zoom;return {scale,transform:t,x:(map.width-t.widthM*base)/2-view.x*t.widthM*scale,y:(map.height-t.heightM*base)/2-view.y*t.heightM*scale};}
function mapCamera(next,persist=true){
 if(!['person','identity','map'].includes(phase())||!ready())return;const c=previewWindow(next);w().mapView={time:w().time,person:w().selected,zoom:c.zoom,cx:c.cx,cy:c.cy};drawMap();if(persist)save();
}
$('wfMapZoomIn').onclick=()=>mapCamera(zoomPreview(mapView(),mapView().zoom+.5));
$('wfMapZoomOut').onclick=()=>mapCamera(zoomPreview(mapView(),mapView().zoom-.5));
$('wfMapFit').onclick=()=>mapCamera({zoom:1,cx:.5,cy:.5});
// Manual map rotation: view only. Calibration, physical coordinates,
// team identity/halves, positions and annotations are untouched; the
// choice is saved in the project and survives person/frame changes,
// reopening and export/import. Reset returns to the camera proposal.
function rotateMap(delta){
 if(!analysis||!ready())return;
 w().map_rotation_deg=rotateMapRotation(mapTransform().rotationDeg,delta);
 delete w().mapView; // recentre: zoom window axes changed with the view
 applyPersonReviewLayout();updateTeamLegends();drawMap();save();
 message(`Mappa ruotata a ${w().map_rotation_deg}°: cambia solo la vista, coordinate e annotazioni intatte.`);
}
$('wfMapRotateCcw').onclick=()=>rotateMap(90);
$('wfMapRotateCw').onclick=()=>rotateMap(-90);
$('wfMapRotateReset').onclick=()=>{
 if(!analysis||!ready())return;
 delete w().map_rotation_deg;delete w().mapView;
 applyPersonReviewLayout();updateTeamLegends();drawMap();save();
 message('Orientamento mappa ripristinato alla proposta della telecamera; annotazioni intatte.');
};
$('wfMapFocus').onclick=()=>{if(!ready()||!['person','identity','map'].includes(phase()))return;const point=positionDraft(analysis).world,t=mapTransform(),v=t.toView(point);mapCamera({zoom:Math.max(2,mapView().zoom),cx:v[0]/t.widthM,cy:v[1]/t.heightM});};
function mapPixel(world){const g=mapGeometry(),v=g.transform.toView(world);return [g.x+v[0]*g.scale,g.y+v[1]*g.scale];}
function worldPoint(e){const r=contentRect(map),g=mapGeometry(),x=(e.clientX-r.left)/r.scale,y=(e.clientY-r.top)/r.scale;return g.transform.fromView([(x-g.x)/g.scale,(y-g.y)/g.scale]);}
function drawMap(){
 const box=$('wfMapSurface').getBoundingClientRect();if(box.width>0&&box.height>0){const width=Math.max(64,Math.round(box.width)),height=Math.max(64,Math.round(box.height));if(map.width!==width||map.height!==height){map.width=width;map.height=height;}}
 const ctx=map.getContext('2d');ctx.clearRect(0,0,map.width,map.height);if(!analysis)return;
 const view=mapView(),available=ready();$('wfMapZoom').textContent=view.zoom.toFixed(view.zoom%1?1:0)+'×';$('wfMapZoomOut').disabled=!available||view.zoom<=1;$('wfMapZoomIn').disabled=!available||view.zoom>=6;
 $('wfMapFit').disabled=!available;$('wfMapFocus').disabled=!available;map.style.cursor=['person','identity','map'].includes(phase())&&view.zoom>1?'grab':'crosshair';
 if(!currentFrame(analysis)?.calibration||!available)return;
 const corners=[[0,0],[9,0],[9,18],[0,18]],px=corners.map(mapPixel),mt=mapTransform();map.dataset.mapRotation=String(mt.rotationDeg);map.dataset.mapWidthM=String(mt.widthM);map.dataset.mapHeightM=String(mt.heightM);map.dataset.mapCorners=px.map(q=>q.map(n=>Math.round(n)).join(',')).join(' ');
 const left=Math.min(...px.map(q=>q[0])),right=Math.max(...px.map(q=>q[0])),top=Math.min(...px.map(q=>q[1])),bottom=Math.max(...px.map(q=>q[1]));
 const orientation=currentOrientation(),aY=orientation?.team_a_physical_half==='y18'?13.5:4.5;
 // Halves coloured by stable team identity; view rotation only.
 for(const [letter,cy,color] of [['A',aY,'#1d5c4d'],['B',18-aY,'#274b6b']]){
  const a=mapPixel([0,cy-4.5]),b=mapPixel([9,cy+4.5]);
  ctx.fillStyle=color;ctx.fillRect(Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(b[0]-a[0]),Math.abs(b[1]-a[1]));
 }
 ctx.strokeStyle='#c1d8df';ctx.lineWidth=2;ctx.strokeRect(left,top,right-left,bottom-top);
 for(const y of [6,9,12]){ctx.setLineDash(y===9?[6,4]:[]);ctx.lineWidth=y===9?3:1;ctx.beginPath();ctx.moveTo(...mapPixel([0,y]));ctx.lineTo(...mapPixel([9,y]));ctx.stroke();}ctx.setLineDash([]);
 const labelScale=contentRect(map).scale||1;
 // Same corner numbers as the photo handles: 1=[0,0] 2=[9,0] 3=[9,18] 4=[0,18].
 ctx.font=`bold ${12/labelScale}px system-ui`;
 corners.forEach((corner,i)=>{const [x,y]=mapPixel(corner);ctx.beginPath();ctx.arc(x,y,10/labelScale,0,Math.PI*2);ctx.fillStyle='#1a745e';ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.5/labelScale;ctx.stroke();ctx.fillStyle='#fff';ctx.fillText(String(i+1),x,y);});
 const displayScale=contentRect(map).scale||1,mapLabels=[];
 for(const p of mappedPeople(analysis).sort((a,b)=>Number(a.id===w().selected)-Number(b.id===w().selected))){
  if(p.world[0]<-3||p.world[0]>12||p.world[1]<-3||p.world[1]>21)continue;
  const [x,y]=mapPixel(p.world),identity=identityList(analysis).find(i=>i.id===p.identity),selected=p.id===w().selected;
  ctx.beginPath();ctx.arc(x,y,(selected?7:4)/displayScale,0,Math.PI*2);ctx.fillStyle=p.review_state==='to_verify'?'#8b5a1f':identity?.team==='far'?'#375e8b':'#246f5c';ctx.fill();ctx.lineWidth=(selected?3:2)/displayScale;ctx.strokeStyle=selected?'#ffe09b':'#bbd5de';ctx.setLineDash(p.review_state==='confirmed'?[]:[4,3]);ctx.stroke();ctx.setLineDash([]);
  ctx.fillStyle='#fff';ctx.font=`bold ${12/displayScale}px system-ui`;ctx.textAlign='center';ctx.textBaseline='middle';if(w().show_labels===true||selected){const text=selected?personLabel(p)===p.id?p.id:`${p.id} · ${personLabel(p)}`:`${p.id}${identity?' · '+(identity.team==='near'?'A':'B')+' #'+identity.jersey:''}${p.review_state==='to_verify'?' ?':''}`;mapLabels.push({x,y,anchorX:x,anchorY:y,text,selected,width:ctx.measureText(text).width+8/displayScale,height:18/displayScale});}
 }
 for(const label of compactLabels(mapLabels,map.width,map.height,{gap:3/displayScale})){if(Math.abs(label.y-label.anchorY)>1||Math.abs(label.x-label.anchorX)>1){ctx.strokeStyle='#fff';ctx.lineWidth=1.5/displayScale;ctx.beginPath();ctx.moveTo(label.x+4/displayScale,label.y+label.height/2);ctx.lineTo(label.anchorX,label.anchorY);ctx.stroke();}ctx.globalAlpha=label.selected||w().show_labels===true?1:.75;ctx.fillStyle='#0b141fe8';ctx.fillRect(label.x,label.y,label.width,label.height);ctx.fillStyle='#fff';ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(label.text,label.x+4/displayScale,label.y+label.height/2);}
}
function camera(next){w().camera={zoom:next.zoom,cx:next.cx,cy:next.cy};drawPhoto();save();}
$('wfZoomIn').onclick=()=>camera(zoomPreview(w().camera,previewWindow(w().camera).zoom+.5));
$('wfZoomOut').onclick=()=>camera(zoomPreview(w().camera,previewWindow(w().camera).zoom-.5));
$('wfFit').onclick=()=>camera({zoom:1,cx:.5,cy:.5});
$('wfToggleTouchPanel').onclick=()=>{touchPanelCollapsed=!touchPanelCollapsed;render();drawPhoto();};
photo.onwheel=e=>{
 if(!analysis||!photoReady())return;const r=contentRect(photo),anchor=[(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height];if(anchor.some(n=>n<0||n>1))return;
 e.preventDefault();w().camera=zoomPreview(w().camera,previewWindow(w().camera).zoom+(e.deltaY<0?.5:-.5),anchor);drawPhoto();clearTimeout(wheelTimer);wheelTimer=setTimeout(save,150);
};
photo.onpointerdown=e=>{if(!photoReady()||e.button!==undefined&&e.button!==0)return;drag={x:e.clientX,y:e.clientY,camera:previewWindow(w().camera),rect:contentRect(photo)};try{photo.setPointerCapture(e.pointerId);}catch{}};
photo.onpointermove=e=>{if(!drag||drag.camera.zoom<=1)return;const c=drag.camera;w().camera=previewWindow({...c,cx:c.cx-(e.clientX-drag.x)/drag.rect.width*c.width,cy:c.cy-(e.clientY-drag.y)/drag.rect.height*c.height});drawPhoto();};
photo.onpointerup=e=>{
 if(!drag)return;const moved=Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>5;drag=null;if(moved){save();return;}if(!ready())return;
 const point=imagePoint(e);if(point.some(n=>n<0||n>1))return;
 if(phase()==='review'&&w().tracking){const f=currentFrame(analysis),candidate=f.people.filter(p=>p.bbox&&point[0]>=p.bbox[0]&&point[0]<=p.bbox[2]&&point[1]>=p.bbox[1]&&point[1]<=p.bbox[3]).sort((a,b)=>(a.bbox[2]-a.bbox[0])-(b.bbox[2]-b.bbox[0]))[0];if(candidate){w().selected=candidate.id;render();}return;}
 if(['person','identity','map','review'].includes(phase()))action(()=>{const r=contentRect(photo),c=previewWindow(w().camera),f=currentFrame(analysis),hit=f.people.filter(p=>p.bbox&&point[0]>=p.bbox[0]&&point[0]<=p.bbox[2]&&point[1]>=p.bbox[1]&&point[1]<=p.bbox[3]).sort((a,b)=>(a.bbox[2]-a.bbox[0])*(a.bbox[3]-a.bbox[1])-(b.bbox[2]-b.bbox[0])*(b.bbox[3]-b.bbox[1]))[0];explicitPersonSelection=true;if(hit){w().selected=hit.id;}else if(phase()!=='review'&&currentPerson(analysis)&&!currentPerson(analysis).non_player){if(Math.hypot(currentPerson(analysis).point[0]-point[0],currentPerson(analysis).point[1]-point[1])>.01)placeOnPhoto(analysis,point);}else{selectPerson(analysis,point,{radius:8/Math.min(r.width,r.height)*c.width,phase:'person'});}formKey=null;});

};
photo.onpointercancel=()=>{drag=null;};
photo.onkeydown=e=>{
 if(!analysis)return;if(e.key==='Escape'&&phase()==='calibrate'){$('wfBack').click();return;}
 const delta={ArrowLeft:[-.1,0],ArrowRight:[.1,0],ArrowUp:[0,-.1],ArrowDown:[0,.1]}[e.key];
 if(delta){e.preventDefault();const c=previewWindow(w().camera);camera(previewWindow({...c,cx:c.cx+delta[0]*c.width,cy:c.cy+delta[1]*c.height}));}
};
for(let i=0;i<4;i++){
 const h=$('wfCorner'+i);let cornerDrag=null;
 h.onpointerdown=e=>{if(!ready())return;e.preventDefault();e.stopPropagation();const point=imagePoint(e);cornerDrag={offset:calibrationDraft(analysis)[i].map((n,j)=>n-point[j])};h.setPointerCapture(e.pointerId);};
 h.onpointermove=e=>{if(!cornerDrag||!ready())return;e.preventDefault();e.stopPropagation();w().fieldDraft.source='user_corrected';w().fieldDraft.points=moveFieldCorner(calibrationDraft(analysis),i,imagePoint(e).map((n,j)=>n+cornerDrag.offset[j]));drawPhoto();updateFooter();};
 h.onpointerup=e=>{e.stopPropagation();cornerDrag=null;save();};h.onpointercancel=()=>{cornerDrag=null;save();};
 h.onkeydown=e=>{const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!d||!ready())return;e.preventDefault();e.stopPropagation();const r=contentRect(photo),c=previewWindow(w().camera),p=calibrationDraft(analysis)[i],step=e.shiftKey?10:1;w().fieldDraft.source='user_corrected';w().fieldDraft.points=moveFieldCorner(calibrationDraft(analysis),i,[p[0]+d[0]*step*c.width/r.width,p[1]+d[1]*step*c.height/r.height]);drawPhoto();updateFooter();save();};
}
// Net tape handles: drag an endpoint with zoom; mesh bottom follows by the
// same delta, keeping the 1 m mesh constraint.
for(let i=0;i<2;i++){
 const h=$('wfNet'+i);if(!h)continue;let netDrag=null;
 const ensureNet=()=>{if(!w().fieldDraft)w().fieldDraft={time:currentFrame(analysis)?.t,points:calibrationDraft(analysis)};
  if(!w().fieldDraft.net){const g=netGeometry(calibrationDraft(analysis),Number($('wfNetHeight')?.value||2.24));
   w().fieldDraft.net={source:'user_corrected',height_m:Number($('wfNetHeight')?.value||2.24),mesh_m:1,tape:g.tops,meshBottom:g.meshBottom,bases:g.bases,confidence:'corretta a mano'};}
  return w().fieldDraft.net;};
 const moveNet=(point)=>{const net=ensureNet(),delta=[point[0]-net.tape[i][0],point[1]-net.tape[i][1]];
  net.tape[i]=point;net.meshBottom[i]=[net.meshBottom[i][0]+delta[0],net.meshBottom[i][1]+delta[1]];
  net.source='user_corrected';net.confidence='corretta a mano';drawPhoto();};
 h.onpointerdown=e=>{if(!ready())return;e.preventDefault();e.stopPropagation();const net=ensureNet(),point=imagePoint(e);
  netDrag={offset:net.tape[i].map((n,j)=>n-point[j])};h.setPointerCapture(e.pointerId);};
 h.onpointermove=e=>{if(!netDrag||!ready())return;e.preventDefault();e.stopPropagation();
  moveNet(imagePoint(e).map((n,j)=>n+netDrag.offset[j]));};
 h.onpointerup=e=>{e.stopPropagation();netDrag=null;save();message('Rete corretta a mano: nastro e fondo telo 1 m sotto. Conferma il campo quando è allineata.');};
 h.onpointercancel=()=>{netDrag=null;save();};
 h.onkeydown=e=>{const d={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!d||!ready())return;
  e.preventDefault();e.stopPropagation();const r=contentRect(photo),c=previewWindow(w().camera),net=ensureNet(),step=e.shiftKey?10:1;
  moveNet([net.tape[i][0]+d[0]*step*c.width/r.width,net.tape[i][1]+d[1]*step*c.height/r.height]);save();};
}
map.onwheel=e=>{
 if(!ready()||!['person','identity','map'].includes(phase()))return;const point=worldPoint(e),view=mapView();e.preventDefault();
 const t=mapTransform(),v=t.toView(point);mapCamera(zoomPreview(view,view.zoom+(e.deltaY<0?.5:-.5),[(v[0]/t.widthM-view.x)/view.width,(v[1]/t.heightM-view.y)/view.height]),false);clearTimeout(wheelTimer);wheelTimer=setTimeout(save,150);
};
map.onpointerdown=e=>{
 suppressMapClick=false;if(!ready()||!['person','identity','map'].includes(phase())||e.button!==undefined&&e.button!==0)return;
 mapDrag={x:e.clientX,y:e.clientY,view:mapView(),geometry:mapGeometry(),scale:contentRect(map).scale,moved:false};map.setPointerCapture(e.pointerId);
};
map.onpointermove=e=>{
 if(!mapDrag||!ready()||!['person','identity','map'].includes(phase()))return;
 const dx=e.clientX-mapDrag.x,dy=e.clientY-mapDrag.y;mapDrag.moved||=Math.hypot(dx,dy)>5;
 if(!mapDrag.moved||mapDrag.view.zoom<=1)return;
 const {view,geometry,scale}=mapDrag;mapCamera({...view,cx:view.cx-dx/(geometry.transform.widthM*geometry.scale*scale),cy:view.cy-dy/(geometry.transform.heightM*geometry.scale*scale)},false);map.style.cursor='grabbing';
};
map.onpointerup=e=>{if(!mapDrag)return;suppressMapClick=mapDrag.moved||Math.hypot(e.clientX-mapDrag.x,e.clientY-mapDrag.y)>5;mapDrag=null;drawMap();if(suppressMapClick)save();};
map.onpointercancel=()=>{mapDrag=null;suppressMapClick=true;drawMap();save();};
map.onclick=e=>{
 if(suppressMapClick){suppressMapClick=false;return;}
 if(!ready())return;const world=worldPoint(e);
 const displayScale=contentRect(map).scale||1,selectedDraft=currentPerson(analysis)&&!currentPerson(analysis).non_player?positionDraft(analysis):null,nearSelected=selectedDraft&&Math.hypot(selectedDraft.world[0]-world[0],selectedDraft.world[1]-world[1])*mapGeometry().scale*displayScale<18,p=nearSelected?null:mappedPeople(analysis).filter(q=>q.id!==w().selected&&Math.hypot(q.world[0]-world[0],q.world[1]-world[1])*mapGeometry().scale*displayScale<12).sort((a,b)=>Math.hypot(a.world[0]-world[0],a.world[1]-world[1])-Math.hypot(b.world[0]-world[0],b.world[1]-world[1]))[0];
 if(p&&phase()==='review'){w().selected=p.id;explicitPersonSelection=true;formKey=null;render();return;}
 if(['person','identity','map'].includes(phase())&&currentPerson(analysis)&&!currentPerson(analysis).non_player)action(()=>placeOnMap(analysis,world));
};
map.onkeydown=e=>{
 if(!['person','identity','map'].includes(phase())||!ready())return;const control={'+':'wfMapZoomIn','=':'wfMapZoomIn','-':'wfMapZoomOut','0':'wfMapFit',Home:'wfMapFit'}[e.key];if(control){e.preventDefault();$(control).click();return;}
 const delta={ArrowLeft:[-.05,0],ArrowRight:[.05,0],ArrowUp:[0,-.05],ArrowDown:[0,.05]}[e.key];if(!delta)return;e.preventDefault();const point=positionDraft(analysis).world,t=mapTransform(),v=t.toView(point);action(()=>placeOnMap(analysis,t.fromView([v[0]+delta[0],v[1]+delta[1]])));
};
new ResizeObserver(()=>{drawFrameOverlay();drawPhoto();drawMap();}).observe($('wfPhotoSurface'));
new ResizeObserver(()=>drawMap()).observe($('wfMapSurface'));
new ResizeObserver(()=>{applyPersonReviewLayout();drawPhoto();drawMap();}).observe($('wfWorkspace'));
render();

$('wfLineupImport').onchange=async()=>{
 try{
  if(!analysis)throw Error('Apri prima il lavoro corrente.');
  lineupCandidate=null;$('wfLineupApply').hidden=true;
  const item=$('wfLineupImport').files[0];if(!item)return;
  const text=await item.text(),previous=JSON.parse(text);
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))).map(n=>n.toString(16).padStart(2,'0')).join('');
  const source={file:item.name??'precedente.json',sha256:hash,provenance:previous.provenance??null};
  const plan=previewLineup(analysis,previous,source),root=$('wfLineupPreview');root.replaceChildren();
  const line=text=>{const p=document.createElement('p');p.textContent=text;root.append(p);};
  for(const row of plan.rows)line(`${w().team_names[row.team]} · posto ${row.slot}: ${row.before.jersey??'?'} → ${row.after.jersey??'?'} · ${row.status==='recover'?'da recuperare':row.status==='conflict'?'conflitto: mantieni attuale':'invariata'}`);
  for(const c of plan.conflicts)line(`Conflitto ${c.person??c.athlete_id}: vecchia maglia ${c.old_jersey??'?'} / attuale ${c.current_jersey??'?'}. La conferma attuale resta invariata.`);
  line(`${plan.ignored_observations} vecchie associazioni video escluse dal recupero. Set precedente ${plan.set}, corrente ${analysis.athletes.set}.`);
  lineupCandidate={previous,source};$('wfLineupApply').hidden=false;$('wfLineupApply').disabled=plan.set!==analysis.athletes.set;message('Anteprima pronta: il lavoro non è stato modificato.');
 }catch(e){message(e.message);}
};
$('wfLineupApply').onclick=()=>{
 if(!lineupCandidate)return;
 if(action(()=>{invalidateJobs();analysis=recoverLineup(analysis,lineupCandidate.previous,lineupCandidate.source);})){lineupCandidate=null;$('wfLineupApply').hidden=true;message('Formazioni recuperate. Associazioni video attuali conservate. Esporta il lavoro come copia.');}
};

function captureFrameImage(){
 try{
  const canvas=document.createElement('canvas');canvas.width=mediaWidth();canvas.height=mediaHeight();
  const ctx=canvas.getContext('2d');ctx.drawImage(mediaSource(),0,0,canvas.width,canvas.height);
  const image=readCanvasPixels(ctx,canvas.width,canvas.height,'fotogramma-campo',mediaSource());
  return image?.data?.length>=canvas.width*canvas.height*4?image:null;
 }catch{return null;}
}
function seekOnce(time){
 return new Promise(resolve=>{
  let done=false;const finish=()=>{if(!done){done=true;resolve();}};
  video.addEventListener?.('seeked',finish,{once:true});
  video.currentTime=time;setTimeout(finish,600);
 });
}
// Median background over sampled frames removes the players, as agreed:
// the court is surveyed on the empty floor, then corrected with zoom.
async function captureMedianImage(onProgress=()=>{},shouldCancel=()=>false,chosenStill=null){
 if(!Number.isFinite(mediaDuration())||mediaDuration()<10){
  const image=captureFrameImage();
  if(!image||isBlankImageData(image))throw Error('fotogramma scelto nero o non caricato');
  return image;
 }
 const w=320,h=Math.max(90,Math.round(320*mediaHeight()/mediaWidth()));
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 const ctx=canvas.getContext('2d');const frames=[];
 const restore=mediaTime();
 try{
  let nativeImages=null;
  if(window.__TAURI__){
   const frames=await extractNativeFrames(Array.from({length:9},(_,i)=>mediaDuration()*(i+.5)/9),320);
   nativeImages=await Promise.all(frames.map(f=>loadNativeStill(f)));
  }
  for(let i=0;i<9;i++){
   if(shouldCancel())throw Error('Cancelled');
   onProgress(i,9);
   if(!nativeImages)await seekOnce(mediaDuration()*(i+.5)/9);
   const medianSource=nativeImages?nativeImages[i]:mediaSource();
   ctx.drawImage(medianSource,0,0,w,h);
   const image=readCanvasPixels(ctx,w,h,'fondo-mediano-campo',medianSource);
   if(image?.data?.length>=w*h*4&&!isBlankImageData(image))frames.push(image.data);
   onProgress(i+1,9);
  }
 }catch(e){if(e.message==='Cancelled')throw e;console.error('[rallylab canvas] fondo-mediano',e?.canvasPhase||'',e?.canvasSourceKind||'',e?.stack||e);/* blank-frame check below reports insufficient real frames */}
 if(!nativeFrame)await seekOnce(restore);
 if(chosenStill){const cc=document.createElement('canvas');cc.width=w;cc.height=h;const cctx=cc.getContext('2d');cctx.drawImage(chosenStill.source,0,0,w,h);const ci=readCanvasPixels(cctx,w,h,'fotogramma-scelto-campo',chosenStill.source);if(isBlankImageData(ci))throw Error('fotogramma scelto nero: rilievo interrotto');frames.push(ci.data);}
 if(frames.length<5)throw Error('fotogrammi reali insufficienti per il fondo mediano: anteprima nera o non caricata');
 onProgress(9,9);
 await new Promise(resolve=>setTimeout(resolve,0));
 if(shouldCancel())throw Error('Cancelled');
 const data=new Uint8ClampedArray(w*h*4),values=new Array(frames.length);
 for(let i=0;i<w*h*4;i+=4)for(let c=0;c<3;c++){
  frames.forEach((f,k)=>values[k]=f[i+c]);values.sort((a,b)=>a-b);
  data[i+c]=values[Math.floor(values.length/2)];
 }
 for(let i=3;i<w*h*4;i+=4)data[i]=255;
 const median={width:w,height:h,data};
 if(isBlankImageData(median))throw Error('fondo mediano nero: fotogramma reale non caricato');
 return median;
}
let courtProposalRunning=false,courtCancelRequested=false,courtProposalToken=0,courtProposalFrame=null;
async function runCourtProposal(){
 const f=currentFrame(analysis);if(!f)return false;if(courtProposalRunning&&courtProposalFrame===f.t)return false;
 const token=++courtProposalToken;courtProposalFrame=f.t;courtProposalRunning=true;courtCancelRequested=false;activeFeedbackJob='court';
 feedbackBar.start(courtFeedback('preparing'),async()=>{courtCancelRequested=true;});
 $('wfCourtProposal').textContent='Carico il fotogramma scelto, poi cerco le linee del campo…';
 try{
  const chosenStill=await ensureChosenStill(f);
  if(courtCancelRequested)throw Error('Cancelled');
  drawPhoto();updateFooter();
  const image=await captureMedianImage((done,total)=>feedbackBar.update(courtFeedback(done>=total?'median':'sampling',done,total)),()=>courtCancelRequested,chosenStill);
  if(courtCancelRequested)throw Error('Cancelled');
  if(!image||isBlankImageData(image))throw Error('fotogramma scelto nero o non caricato');
  if(token!==courtProposalToken||phase()!=='calibrate'||currentFrame(analysis)?.t!==f.t)return false;
  await ensureChosenStill(f);
  feedbackBar.update(courtFeedback('fitting'));
  await new Promise(resolve=>setTimeout(resolve,0));
  if(courtCancelRequested)throw Error('Cancelled');
  const prior=calibrationDraft(analysis);
  const proposal=proposeCourt(image,{prior});
  lastMedianImage=image;
  if(netEnabled())feedbackBar.update(courtFeedback('net'));
  await new Promise(resolve=>setTimeout(resolve,0));
  if(courtCancelRequested)throw Error('Cancelled');
  const netH=Number($('wfNetHeight')?.value||workflow(analysis).net_height_m||2.24);
  let net=null,netError=null;
  if(netEnabled()){try{net=detectNet(image,proposal.points,netH);}catch(e){netError=e.message;}}
  w().fieldDraft={time:f.t,points:proposal.points,source:proposal.source,score_px:proposal.score_px,confidence:proposal.confidence,net,background_time:chosenStill.time,background_kind:chosenStill.kind,detector_input:'median-including-chosen-still'};
  courtProposalFor=f.t;
  const weak=net&&(net.confidence==='molto bassa'||net.coverage<.4);const netText=!netEnabled()?' Rete facoltativa spenta: nessun rilevamento o disegno rete.':net?(weak?` ⚠ Rete debole, non fidarti: confidenza molto bassa, copertura nastro ${Math.round(net.coverage*100)}%. È solo un punto di partenza: correggi maniglie R e angoli con zoom.`:` Rete rilevata: nastro a ${netH.toFixed(2).replace('.',',')} m e fondo telo 1 m sotto (confidenza ${net.confidence}, copertura nastro ${Math.round(net.coverage*100)}%). Trascina le maniglie R con zoom se è fuori posto.`):` Rete non rilevata (${netError}): il nastro disegnato è solo una stima da correggere.`;
  $('wfCourtProposal').textContent=`Campo rilevato (sicurezza ${proposal.confidence}). Controlla che le linee coincidano con quelle della foto, sposta gli angoli fuori posto, poi conferma.${netEnabled()?netText:''}`;
  drawPhoto();updateFooter();save();
  feedbackBar.finish({...courtFeedback('done'),detail:`Sicurezza ${proposal.confidence}, scarto medio ${proposal.score_px} px.${net?` Rete confidenza ${net.confidence}, copertura nastro ${Math.round(net.coverage*100)}%.`:''}`});
  return true;
 }catch(e){
  if(token!==courtProposalToken)return false;
  if(e.message==='Cancelled'){feedbackBar.finish(courtFeedback('cancelled'));$('wfCourtProposal').textContent='Rilievo annullato. Puoi correggere la proposta con zoom o riprovare.';}
  else{courtProposalFor=null;feedbackBar.finish({...courtFeedback('error'),detail:'Nessuna proposta campo su fotogramma nero. Controlla il video o riprova il rilievo.'});$('wfCourtProposal').textContent='Rilievo campo non avviato: '+e.message+'. Campo non rilevato: la geometria mostrata è solo una bozza e Conferma campo è disabilitata.';drawPhoto();}
  return false;
 }
 finally{if(token===courtProposalToken){courtProposalRunning=false;courtProposalFrame=null;if(activeFeedbackJob==='court')activeFeedbackJob=null;}}
}
function maybeProposeCourt(){
 const f=currentFrame(analysis);if(!f||f.calibration||!ready())return;
 if(courtProposalFor===f.t&&!sourceLooksBlack())return;
 if(w().fieldDraft?.source==='user_corrected'&&!sourceLooksBlack())return;
 runCourtProposal();
}
$('wfCourtReset').onclick=()=>{courtProposalFor=null;runCourtProposal().then(ok=>{if(ok)message('Proposta rilevata ripristinata.');});};
function renderCoverage(){
 const time=mediaTime()+(media?.offset??0),index=analysis.frames.findIndex(f=>Math.abs(f.t-time)<.001),manual=w().frames.some(f=>f.source_frame===null&&Math.abs(f.t-time)<.001);
 $('wfCoverage').textContent=`${analysis.frames.length} fotogrammi realmente analizzati · ${index>=0?'fotogramma analizzato '+(index+1):manual?'annotazione manuale, senza analisi automatica':'questo istante non è elaborato'}. Nessuna interpolazione sul resto del video.`;
}
function renderTracking(){
 renderCoverage();
 $('wfToggleLabels').textContent=w().show_labels===true?'Nascondi tutte le etichette':'Mostra tutte le etichette';$('wfToggleLabels').setAttribute('aria-pressed',String(w().show_labels===true));
 const visible=phase()==='review';$('wfTrackingPanel').hidden=!visible;if(!visible)return;
 $('wfTrack').disabled=!analysis.frames.length||!w().frames.some(f=>f.source_frame!==null&&f.people.some(p=>['human','human_legacy'].includes(p.identity_source)&&p.identity&&p.bbox));const queue=trackingQueue(analysis),list=$('wfTrackingQueue');list.replaceChildren();
 const names={conflict:'Conflitto',lost:'Persa',ambiguous:'Ambigua',unknown:'Da identificare',proposal:'Proposta da confermare'};
 $('wfTrackingStatus').textContent=`${queue.filter(i=>['conflict','lost','ambiguous'].includes(i.kind)).length} eccezioni · ${queue.filter(i=>i.kind==='proposal').length} proposte. Nessuna conferma automatica.`;
 for(const issue of queue){const identity=identityList(analysis).find(p=>p.id===issue.identity),b=document.createElement('button');b.type='button';b.textContent=`${names[issue.kind]} · ${(issue.t-media.offset).toFixed(3)} s · ${identity?'#'+identity.jersey:issue.person??''}`;b.onclick=()=>{trackingIssue=issue;reviewFrame(analysis,issue.t);w().selected=issue.person??null;guidedKey=null;formKey=null;closeReviewExtras();go('review');focusPerson(currentPerson(analysis));drawPhoto();drawMap();applyGuided(currentPerson(analysis),{focus:true});};list.append(b);}
 $('wfNextCase').disabled=!queue.length;$('wfReviewDone').hidden=queue.length>0;
 $('wfMissing').hidden=!trackingIssue||!['lost','ambiguous'].includes(trackingIssue.kind)||trackingIssue.t!==w().time;$('wfMissing').disabled=!ready();
}
$('wfToggleLabels').onclick=()=>{if(!analysis)return;w().show_labels=w().show_labels!==true;render();};
$('wfTrack').onclick=()=>action(()=>{proposeWorkflowTracking(analysis);const first=trackingQueue(analysis)[0];if(first){trackingIssue=first;reviewFrame(analysis,first.t);w().selected=first.person??null;setMediaTime(first.t-media.offset);}});
$('wfPlayVideo').onclick=()=>go('frame');
$('wfMissing').onclick=()=>action(()=>{markTrackingMissing(analysis,trackingIssue.identity,trackingIssue.t);if(w().tracking)proposeWorkflowTracking(analysis);trackingIssue=null;});

$('wfNextCase').onclick=()=>{
 const queue=trackingQueue(analysis);if(!queue.length){render();return;}
 const at=trackingIssue?queue.findIndex(i=>i.kind===trackingIssue.kind&&i.t===trackingIssue.t&&i.person===trackingIssue.person&&i.identity===trackingIssue.identity):-1;
 trackingIssue=queue[(at+1)%queue.length];reviewFrame(analysis,trackingIssue.t);w().selected=trackingIssue.person??null;guidedKey=null;formKey=null;closeReviewExtras();go('review');
 focusPerson(currentPerson(analysis));drawPhoto();drawMap();applyGuided(currentPerson(analysis),{focus:true});
};
$('wfDoneSummary').onclick=()=>{const el=$('wfReviewSummaryDetails');if(el){el.open=true;el.scrollIntoView?.({block:'nearest'});}};
$('wfDoneExport').onclick=()=>$('wfExport').click();


function drawBall(ctx){const b=analysis?.ball;if(!b||!f_time())return;const t=f_time();
 // Confirmed/proposed serve-attack direction arrow (observed ball only).
 for(const row of analysis.rally_review?.contacts??[]){const d=normalizeDirection(row.direction);if(!d||Math.abs(row.t-t)>1.5)continue;
  const [x1,y1]=imagePixel(d.real.image_start),[x2,y2]=imagePixel(d.real.image_end),ang=Math.atan2(y2-y1,x2-x1);
  ctx.strokeStyle=d.schematic.status==='confirmed'?'#5ff1cd':'#ffcf5c';ctx.lineWidth=4;ctx.setLineDash(d.schematic.status==='confirmed'?[]:[8,6]);
  ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();ctx.setLineDash([]);
  ctx.beginPath();ctx.moveTo(x2,y2);ctx.lineTo(x2-16*Math.cos(ang-.45),y2-16*Math.sin(ang-.45));ctx.lineTo(x2-16*Math.cos(ang+.45),y2-16*Math.sin(ang+.45));ctx.closePath();ctx.fillStyle=ctx.strokeStyle;ctx.fill();
  ctx.font='bold 14px system-ui';ctx.fillText(`reale · zona DVW ${d.schematic.start_zone??'?'}→${d.schematic.end_zone??'?'}`,x2+8,y2-8);}for(const p of ballTrail(b,t)){const [x,y]=imagePixel([p.x,p.y]);ctx.beginPath();ctx.arc(x,y,4,0,7);ctx.fillStyle=p.net_touch?'#ff5f57':p.estimated?'#ffae52':'#5ff1cd';ctx.fill();}const p=ballAt(b,t);if(p){const [x,y]=imagePixel([p.x,p.y]);ctx.beginPath();ctx.arc(x,y,14,0,7);ctx.strokeStyle=p.net_touch?'#ff5f57':p.estimated?'#ffae52':'#5ff1cd';ctx.lineWidth=3;ctx.setLineDash(p.net_touch?[5,4]:[]);ctx.stroke();ctx.setLineDash([]);$('wfBallInfo').textContent=ballLabel(p);}else if(b)$('wfBallInfo').textContent='Palla non rilevata in questo istante.';}
function f_time(){return ['rally','touches'].includes(phase())?mediaTime()+media.offset:currentFrame(analysis)?.t??null;}
$('wfLineOpacity').oninput=e=>{$('wfLineOpacityOut').textContent=e.target.value+'%';drawPhoto();};
$('wfNetEnabled').onchange=e=>{if(!analysis)return;const on=e.target.checked;w().net_enabled=on;syncNetToggle();
 if(!on){if(w().fieldDraft)w().fieldDraft.net=null;save();drawPhoto();message('Rete spenta: nessun rilevamento o disegno rete. Campo, persone e palla funzionano senza; ponti balistici senza vincolo rete.');return;}
 const netH=Number($('wfNetHeight')?.value||workflow(analysis).net_height_m||2.24);
 if(lastMedianImage&&w().fieldDraft){try{w().fieldDraft.net=detectNet(lastMedianImage,calibrationDraft(analysis),netH);message(`Rete attivata e rilevata: confidenza ${w().fieldDraft.net.confidence}. Correggi le maniglie R con zoom se è fuori posto.`);}catch(err){message('Rete attivata ma non rilevata: '+err.message+' Puoi correggere il rettangolo stimato con le maniglie R.');}}
 else message('Rete attivata: verrà rilevata alla prossima proposta campo; intanto il rettangolo stimato è correggibile con le maniglie R.');
 save();drawPhoto();};
$('wfNetHeight').onchange=e=>{if(!analysis||!netEnabled())return;const netH=Number(e.target.value);workflow(analysis).net_height_m=netH;workflow(analysis).net_height_source='user_confirmed';
 if(lastMedianImage&&w().fieldDraft){try{w().fieldDraft.net=detectNet(lastMedianImage,calibrationDraft(analysis),netH);message(`Rete rilevata di nuovo per ${netH.toFixed(2).replace('.',',')} m: nastro e fondo telo 1 m sotto, confidenza ${w().fieldDraft.net.confidence}.`);}catch{message('Rete non rilevata per questa altezza: resta il rettangolo precedente da correggere con le maniglie R.');}}
 else message(`Altezza rete ${netH.toFixed(2).replace('.',',')} m confermata: il rettangolo osservato resta, correggilo con le maniglie R se serve.`);
 save();drawPhoto();};
$('wfBallFile').onchange=async e=>{try{const f=e.target.files[0];if(!f||!analysis)return;const owner=analysis,parsed=parseBall(JSON.parse(await f.text()));if(analysis!==owner)return;analysis.ball=parsed;$('wfBallInfo').textContent=`Palla: ${analysis.ball.observed} osservati, ${analysis.ball.estimated} stimati, ${analysis.ball.net_touch} possibile tocco nastro.`;save();drawPhoto();}catch(err){$('wfBallInfo').textContent='Palla non caricata: '+err.message;}};
$('wfPersonFile').onchange=async e=>{try{const file=e.target.files[0];if(!file||!analysis)return;const owner=analysis,proposals=parsePersonProposals(JSON.parse(await file.text()));if(analysis!==owner)return;const frame=currentFrame(analysis);const pf=frame&&proposalsAt(proposals,frame.t);if(!pf)throw Error('Nessuna proposta vicino a questo fotogramma: genera le proposte per questo tempo o intervallo.');let result;if(!action(()=>{result=applyPersonProposals(frame,pf);record(analysis,'workflow_person_proposals',null,{t:frame.t,added:result.added,skipped:result.skipped,model:proposals.model_id});}))return;$('wfPersonInfo').textContent=`Proposte a ${pf.t.toFixed(3)} s: ${result.added} aggiunte, ${result.skipped} già presenti. Rivedi foto e mappa una persona alla volta: arbitro, staff e panchina sono “Non partecipa al gioco”.`;}catch(err){$('wfPersonInfo').textContent='Proposte non caricate: '+err.message;}};
// First-start model manager + in-app RF-DETR/VballNet. Desktop uses the
// native engine; web runs the same models locally with ONNX Runtime Web
// WASM CPU (download once, SHA-256 verified, Cache Storage, no server).
async function refreshModels(){
 const el=$('wfModelStatus');
 if(!window.__TAURI__){el.textContent='Modelli RF-DETR/VballNet nel browser: girano in locale su CPU (WASM), nessun server. Al primo uso scarico il modello, verifico SHA-256 e lo tengo in cache.';return;}
 activeFeedbackJob='models';
 feedbackBar.start({title:'Preparazione modelli',stage:'Controllo cache e download al primo avvio…',fraction:0,detail:'RF-DETR persone e VballNet palla, SHA-256 verificata.'},cancelNativeJob);
 const fractions=new Map();
 try{
  const unlisten=await window.__TAURI__.event.listen('model-progress',e=>{
   const p=e.payload;
   fractions.set(p.id,Math.max(fractions.get(p.id)??0,p.fraction??0));
   const overall=[...fractions.values()].reduce((a,b)=>a+b,0)/2;
   const feedback=modelFeedback(p,overall);
   feedbackBar.update(feedback);
   el.textContent=feedback.stage;
  });
  let status;
  try{status=await window.__TAURI__.core.invoke('ensure_models');}finally{unlisten();}
  const ready=status.filter(s=>s.state==='ready'),bad=status.filter(s=>s.state!=='ready');
  el.textContent=bad.length?`Modelli non pronti: ${bad.map(s=>s.id+' ('+(s.error||s.state)+')').join('; ')}. L’app resta utilizzabile: riprova o installa da file locale.`
   :`Modelli pronti: ${ready.map(s=>s.id).join(', ')} (cache locale, SHA verificata).`;
  if(bad.length){
   const cancelled=bad.some(s=>/cancel/i.test(s.error||''));
   feedbackBar.finish({title:cancelled?'Download annullato':'Modelli non pronti',stage:bad.map(s=>MODEL_NAMES[s.id]||s.id).join(', ')+' da completare.',fraction:[...fractions.values()].reduce((a,b)=>a+b,0)/2,detail:'L’app resta utilizzabile. Riprova il download o installa da file locale nelle Avanzate.',state:cancelled?'cancelled':'error'});
  }else{
   feedbackBar.finish({title:'Modelli pronti',stage:'RF-DETR e VballNet sono in cache, SHA verificata.',fraction:1,detail:'Nessun download ai prossimi avvii se la cache resta valida.',state:'done'});
  }
  $('wfModelRetry').hidden=!bad.length;
  $('wfModelLocalRf').hidden=!bad.some(s=>s.id==='rfdetr-nano-quantized');
  $('wfModelLocalBall').hidden=!bad.some(s=>s.id==='vballnet-gridv3');
 }catch(e){
  el.textContent='Controllo modelli non riuscito: '+e+'. L’app resta utilizzabile.';
  feedbackBar.finish({title:'Modelli non pronti',stage:'Controllo o download non riuscito.',fraction:null,detail:String(e),state:'error'});
  $('wfModelRetry').hidden=false;
 }finally{if(activeFeedbackJob==='models')activeFeedbackJob=null;}
}
$('wfModelRetry').onclick=()=>{modelsStarted=true;refreshModels();};
for(const [id,model] of [['wfModelLocalRf','rfdetr-nano-quantized'],['wfModelLocalBall','vballnet-gridv3']])
 $(id).onclick=async()=>{activeFeedbackJob='models';feedbackBar.start({title:'Installazione modello locale',stage:`Seleziona il file ${MODEL_NAMES[model]}…`,fraction:null,detail:'Verifico SHA-256 prima di accettarlo.'});
  try{const installed=await window.__TAURI__.core.invoke('install_model_file',{modelId:model});
   if(installed)await refreshModels();else feedbackBar.finish({title:'Installazione annullata',stage:'Nessun file selezionato.',fraction:null,detail:'',state:'cancelled'});
  }catch(e){$('wfModelStatus').textContent='Installazione locale rifiutata: '+e;feedbackBar.finish({title:'Installazione rifiutata',stage:String(e),fraction:null,detail:'Il file non è stato accettato.',state:'error'});}
  finally{if(activeFeedbackJob==='models')activeFeedbackJob=null;}};
// refreshModels() is deliberately not called here: model preparation
// starts from ensureModelsStarted() after a home-screen choice.
async function runJob(command,args,apply,infoEl,kind,browserRun=null){
 if(!window.__TAURI__&&!browserRun){message('Generazione non disponibile per questo lavoro nel browser.');return 'unavailable';}
 if(!analysis)return 'stale';
 if(activeFeedbackJob){message(`Un’altra elaborazione è in corso (${jobLabel(activeFeedbackJob)}): aspetta che finisca o annullala, poi riprova.`);return 'busy';}
 activeFeedbackJob=kind;const job=jobUi.begin(jobIsolation.begin(kind,analysis,currentVideo()));
 browserAbort=new AbortController();
 feedbackBar.start(jobFeedback({job:kind,stage:'selecting',fraction:0}),cancelNativeJob);
 let unlisten;
 try{
  const showProgress=payload=>{
   if(!jobCurrent(job))return;
   const feedback=jobFeedback(payload);
   feedbackBar.update(feedback);
   $(infoEl).textContent=feedback.stage+(feedback.detail?' '+feedback.detail:'');
  };
  let out;
  if(window.__TAURI__){
   unlisten=await window.__TAURI__.event.listen('job-progress',e=>{
    if(e.payload.job===kind)showProgress(e.payload);
   });
   message('Uso il video già scelto; se serve, la finestra di sistema chiede di confermarlo una sola volta.');
   out=await window.__TAURI__.core.invoke(command,args);
  }else{
   message('Calcolo sul tuo computer: il video non viene inviato.');
   out=await browserRun({onProgress:showProgress,signal:browserAbort.signal});
  }
  if(out){
   if(!jobCurrent(job))return 'stale'; // late result from another project/video: ignore
   feedbackBar.update(jobFeedback({job:kind,stage:'applying',fraction:0.98}));
   await new Promise(resolve=>setTimeout(resolve,0));
   if(!jobIsolation.apply(job,analysis,currentVideo(),()=>apply(out)))return 'stale';
   feedbackBar.finish({...jobFeedback({job:kind,stage:'done',fraction:1}),detail:$(infoEl).textContent});
   return 'done';
  }else{
   message('Operazione annullata.');
   feedbackBar.finish(jobFeedback({job:kind,stage:'cancelled',fraction:null}));
   return 'cancelled';
  }
 }catch(e){
  if(!jobCurrent(job))return 'stale';
  const cancelled=/cancel/i.test(String(e));
  if(!cancelled)console.error('[rallylab job]',kind,e);
  message(cancelled?'Operazione annullata.':'');
  feedbackBar.finish({...jobFeedback({job:kind,stage:cancelled?'cancelled':'error',fraction:null}),detail:cancelled?'Nessun risultato è stato applicato.':friendlyJobError(e)});
  return cancelled?'cancelled':'error';
 }
 finally{unlisten?.();jobIsolation.finish(job);if(jobUi.finish(job)){browserAbort=null;if(activeFeedbackJob===kind)activeFeedbackJob=null;}}
}
for(const id of ['wfCancelJob','wfCancelJob2'])$(id).onclick=cancelNativeJob;
function runPersonProposals({manual=false}={}){
 const frame=currentFrame(analysis);if(!frame||!matched())return;
 if(activeFeedbackJob){
  $('wfPersonInfo').textContent='Non sto ancora calcolando le persone: aspetto che finisca l’elaborazione in corso, poi parto automaticamente.';
  clearTimeout(personRetryTimer);personRetryTimer=setTimeout(()=>{if(typeof document!=='undefined'&&['person','identity','map'].includes(phase()))runPersonProposals({manual});},700);return;
 }
 const key=`${analysis.video_name}:${analysis.video_size}:${frame.t}:${media.offset}`;
 if(!manual&&personAutoKey===key)return;
 personAutoKey=key;
 $('wfPersonInfo').textContent=manual?'Cerco di nuovo le persone in questo fotogramma…':'Cerco automaticamente le persone in questo fotogramma…';
 // frame.t is project time; offset travels explicitly, engine decodes at
 // file time frame.t-offset and remaps results back to project time.
 const ref=makeTimeReference(media.offset);
 runJob('run_person_proposals',{...ref.jobArgs(frame.t,frame.t),step:1,videoName:analysis.video_name,videoSize:analysis.video_size},out=>{
  const proposals=parsePersonProposals(ref.checkResult(out,frame.t,frame.t)),pf=proposalsAt(proposals,frame.t);
  if(!pf)throw Error('Nessuna proposta per questo fotogramma.');
  let result;if(!action(()=>{result=applyPersonProposals(frame,pf);
   record(analysis,'workflow_person_proposals',null,{t:frame.t,added:result.added,skipped:result.skipped,model:proposals.model_id});}))return;
  $('wfPersonInfo').textContent=`Trovate ${result.added} persone nuove, ${result.skipped} già presenti. Arbitro, staff e panchina: “Non partecipa al gioco”.`;
 },'wfPersonInfo','person',({onProgress,signal})=>runBrowserPerson({sourceVideo:video,projectTime:frame.t,offset:media.offset,onProgress:progress=>onProgress({job:'person',...progress}),signal}));
}
function maybeRunPerson(){
 if(phase()!=='person'||!analysis||!matched())return;
 const frame=currentFrame(analysis);if(!frame)return;
 if(frame.people?.length){
  $('wfPersonInfo').textContent=frame.people.some(person=>person.source==='rfdetr_proposal')
   ?'Persone già trovate. Arbitro, staff e panchina: “Non partecipa al gioco”.'
   :'Persone già trovate in questo fotogramma.';return;
 }
 const key=`${analysis.video_name}:${analysis.video_size}:${frame.t}:${media.offset}`;
 if(personAutoKey===key)return;
 const token=++personAutoToken;
 setTimeout(()=>{if(typeof document!=='undefined'&&token===personAutoToken&&phase()==='person')runPersonProposals();},0);
}
$('wfRunPerson').onclick=()=>{personAutoKey=null;runPersonProposals({manual:true});};
function ballComplete(start,end){
 const b=analysis?.ball;
 return !!b&&(b.complete||(Number(b.start)<=start+.1&&Number(b.end)>=end-.1));
}
function setBallStatus(text,state='idle'){
 const el=$('wfBallStatus');if(el){el.textContent=text;el.dataset.state=state;}
 const b=$('wfRunBall');
 if(b&&state==='running'){b.textContent='⏳ Calcolo traiettorie in corso…';b.disabled=true;}
 if(b&&state==='done'){b.textContent='✓ Traiettorie pronte — rigenera';b.disabled=false;}
 if(b&&(state==='error'||state==='cancelled'||state==='idle')){b.textContent='Genera tutte le traiettorie';b.disabled=false;}
 if(b&&state==='paused'){b.textContent='▶ Riprendi traiettorie';b.disabled=false;}
 const pause=$('wfPauseBall'),restart=$('wfRestartBall');
 if(pause)pause.hidden=state!=='running';
 if(restart)restart.hidden=state!=='paused';
}
async function runBallAll({manual=false,restart=false}={}){
 if(!analysis||!matched()){setBallStatus('Non sto calcolando: riapri lo stesso video per generare le traiettorie.','error');return;}
 if(!Number.isFinite(mediaDuration())||mediaDuration()<=0){const detail='Attendo la durata del video, poi genero automaticamente tutte le traiettorie.';$('wfBallInfo').textContent=detail;feedbackBar.start({title:'Traiettoria della palla',stage:'Non sto ancora calcolando: attendo il video…',fraction:null,detail},null);ballRetryTimer=setTimeout(()=>{if(typeof document!=='undefined'&&phase()==='ball')runBallAll({manual});},700);return;}
 const start=media.offset,end=media.offset+mediaDuration();
 const key=`${analysis.video_name}:${analysis.video_size}:${start}:${end.toFixed(3)}`;
 if(ballComplete(start,end)&&!manual){const detail=`${ballSegments(analysis.ball.points)} segmenti · ${analysis.ball.observed} punti osservati · ${analysis.ball.estimated} stimati · ${analysis.ball.net_touch} possibile tocco nastro.`;$('wfBallInfo').textContent='Traiettorie già complete, non ricalcolo: '+detail;setBallStatus(`✓ Fatto: ${detail} Le vedi sul video scorri con la barra (verde osservata, arancione stimata), poi continua.`,'done');feedbackBar.finish({title:'Traiettoria della palla',stage:'Traiettorie già pronte per tutto il video.',fraction:1,detail,state:'done'});return;}
 if(activeFeedbackJob){
  $('wfBallInfo').textContent='Non sto ancora calcolando la palla: aspetto che finisca l’elaborazione in corso, poi parto automaticamente.';setBallStatus('⏳ Premuto: aspetto che finisca l’elaborazione in corso, poi calcolo le traiettorie.','running');
  clearTimeout(ballRetryTimer);ballRetryTimer=ballRetryTimer=setTimeout(()=>{if(typeof document!=='undefined'&&phase()==='ball')runBallAll({manual});},700);return;
 }
 const chunks=ballChunks(start,end);
 if(restart){delete analysis.ball;delete analysis.ball_progress;save();}
 const plan=ballResumePlan(analysis.ball_progress,start,end,chunks);
 if(!manual&&plan.done.length&&plan.remaining.length){
  // Paused or interrupted earlier: never auto-restart, wait for Riprendi.
  setBallStatus(`⏸ In pausa: ${plan.done.length} di ${chunks.length} blocchi già calcolati, ${analysis.ball?.points?.length??0} punti salvati. Premi “Riprendi traiettorie”: il già fatto non si ricalcola.`,'paused');
  feedbackBar.finish({title:'Traiettoria della palla',stage:'Calcolo in pausa, blocchi completati salvati.',fraction:plan.done.length/chunks.length,detail:`${plan.done.length} di ${chunks.length} blocchi fatti · premi Riprendi quando vuoi.`,state:'cancelled'});
  return;
 }
 if(!manual&&ballAutoAttempted===key)return;
 ballAutoAttempted=key;ballCancelRequested=false;ballPauseRequested=false;activeFeedbackJob='ball';const job=jobUi.begin(jobIsolation.begin('ball',analysis,currentVideo()));
 const ref=makeTimeReference(media.offset);
 const parts=plan.done.length&&analysis.ball?.points?.length
  ?[{points:analysis.ball.points,model_sha256:analysis.ball.model_sha256??null,time_reference:analysis.ball.time_reference??null}]:[];
 const doneChunks=[...plan.done];
 let unlisten=null,chunkIndex=0;browserAbort=new AbortController();
 const cancelBall=async()=>{ballCancelRequested=true;await cancelNativeJob();};
 setBallStatus(plan.done.length?`⏳ Riprendo dal blocco ${plan.remaining[0]+1} di ${chunks.length}: i ${plan.done.length} blocchi già fatti non si ricalcolano…`:'⏳ Sto calcolando tutte le traiettorie del video…','running');feedbackBar.start({title:'Traiettoria della palla',stage:plan.done.length?'Riprendo le traiettorie dai blocchi salvati…':'Genero automaticamente tutte le traiettorie del video…',fraction:plan.done.length/chunks.length,detail:'Puoi mettere in pausa e riprendere in un secondo momento.'},cancelBall);
 try{
  const eta=createEtaTracker(),totalFrames=Math.max(1,Math.round(mediaDuration()*30));
  const showBallProgress=payload=>{
   if(!jobCurrent(job))return;
   const local=Number.isFinite(payload.fraction)?payload.fraction:0;
   const feedback=jobFeedback(payload);
   const chunkFrames=Math.max(1,Math.round((chunks[chunkIndex].end-chunks[chunkIndex].start)*30));
   const doneFrames=Math.min(totalFrames,chunkIndex*chunkFrames+(Number.isFinite(payload.frames)?payload.frames:Math.round(local*chunkFrames)));
   const estimate=eta.update(doneFrames,totalFrames);
   feedbackBar.update({...feedback,fraction:(chunkIndex+local)/chunks.length,
    detail:`${doneFrames} di ${totalFrames} fotogrammi · ${estimate?estimate.text:'stima tempo in corso…'} · segmenti finora: ${analysis.ball?ballSegments(analysis.ball.points):0}`});
   $('wfBallInfo').textContent='';
  };
  if(window.__TAURI__)unlisten=await window.__TAURI__.event.listen('job-progress',e=>{
   if(e.payload.job==='ball')showBallProgress(e.payload);
  });
  for(chunkIndex of plan.remaining){
   if(ballCancelRequested)throw Error('Cancelled');
   const chunk=chunks[chunkIndex];
   const out=window.__TAURI__
    ?await window.__TAURI__.core.invoke('run_ball_trajectory',{
      ...ref.jobArgs(chunk.start,chunk.end),netX:null,netTopY:null,
      videoName:analysis.video_name,videoSize:analysis.video_size})
    :await runBrowserBall({sourceVideo:video,start:chunk.start,end:chunk.end,offset:media.offset,
      onProgress:progress=>showBallProgress({job:'ball',...progress}),signal:browserAbort.signal});
   if(!out)throw Error('Cancelled');
   if(!jobCurrent(job))return; // late result from another project/video: ignore
   parts.push(parseBall(ref.checkResult(out,chunk.start,chunk.end),{allowEmpty:true}));
   doneChunks.push(chunkIndex);
   analysis.ball_progress=ballProgress(start,end,chunks,doneChunks,false);
   // Show completed chunks immediately; pause/cancel keeps honest partial work.
   if(parts.some(part=>part.points.length)){analysis.ball=mergeBall(parts,start,chunk.end);analysis.ball.complete=doneChunks.length===chunks.length;}
   save();drawPhoto();
   feedbackBar.update({title:'Traiettoria della palla',stage:`Sto calcolando le traiettorie: blocco ${chunkIndex+1} di ${chunks.length} completato.`,fraction:(chunkIndex+1)/chunks.length,detail:`Segmenti trovati finora: ${analysis.ball?ballSegments(analysis.ball.points):0} · ${analysis.ball?.observed??0} punti osservati · ${analysis.ball?.estimated??0} stimati.`,state:'running'});
   $('wfBallInfo').textContent=`Sto calcolando: ${analysis.ball?ballSegments(analysis.ball.points):0} segmenti trovati finora.`;
  }
  if(!jobCurrent(job))return;
  analysis.ball=mergeBall(parts,start,end);analysis.ball_progress=ballProgress(start,end,chunks,doneChunks,false);save();drawPhoto();
  const detail=`${ballSegments(analysis.ball.points)} segmenti · ${analysis.ball.observed} punti osservati · ${analysis.ball.estimated} stimati · ${analysis.ball.net_touch} possibile tocco nastro, su tutto il video.${netEnabled()?'':' Ponti balistici senza vincolo rete (rete facoltativa spenta).'}`;
  $('wfBallInfo').textContent='Traiettorie complete: '+detail;setBallStatus(`✓ Fatto: ${detail} Le vedi sul video scorri con la barra (verde osservata, arancione stimata, rosso possibile tocco nastro), poi continua.`,'done');
  feedbackBar.finish({title:'Traiettoria della palla',stage:'Tutte le traiettorie sono pronte.',fraction:1,detail,state:'done'});
 }catch(e){
  if(!jobCurrent(job))return;
  const cancelled=ballCancelRequested||ballPauseRequested||/cancel/i.test(String(e));
  analysis.ball_progress=ballProgress(start,end,chunks,doneChunks,ballPauseRequested);
  if(parts.some(part=>part.points.length)){analysis.ball=mergeBall(parts,start,chunks[Math.max(0,...doneChunks)].end);analysis.ball.complete=false;}
  save();drawPhoto();
  if(ballPauseRequested){
   const detail=`${doneChunks.length} di ${chunks.length} blocchi fatti · ${analysis.ball?.points?.length??0} punti salvati. Riprendi quando vuoi: il già fatto non si ricalcola.`;
   $('wfBallInfo').textContent='';setBallStatus('⏸ In pausa: '+detail,'paused');
   feedbackBar.finish({title:'Traiettoria della palla',stage:'Calcolo in pausa, stato salvato.',fraction:doneChunks.length/chunks.length,detail,state:'cancelled'});
  }else{
   $('wfBallInfo').textContent=cancelled
    ?`Generazione annullata — conservo ${doneChunks.length} blocchi completati. Premi “Riprendi traiettorie” per continuare.`
    :'Generazione palla non riuscita: '+String(e);
   if(!cancelled)console.error('[rallylab palla]',e);
   setBallStatus(cancelled?'⏹ Annullato: '+$('wfBallInfo').textContent:'✗ Traiettorie non calcolate.',cancelled?'paused':'error');feedbackBar.finish({title:'Traiettoria della palla',stage:cancelled?'Generazione annullata, blocchi salvati.':'Generazione non riuscita.',fraction:doneChunks.length/chunks.length,detail:cancelled?$('wfBallInfo').textContent:friendlyJobError(e),state:cancelled?'cancelled':'error'});
  }
 }finally{
  unlisten?.();jobIsolation.finish(job);
  // Identity-guarded: an invalidated job whose finally runs after a new
  // job started must not touch the new job's controls or feedback.
  if(jobUi.finish(job)){browserAbort=null;if(activeFeedbackJob==='ball')activeFeedbackJob=null;}
 }
}
function maybeRunBallAll(){
 if(phase()!=='ball'||!analysis||!matched())return;
 // Defer out of render(): starting a job updates the feedback bar and
 // must never make entering the step feel frozen.
 const key=`${analysis.video_name}:${analysis.video_size}:${media.offset}:${Number.isFinite(mediaDuration())?mediaDuration().toFixed(3):''}`;
 if(ballAutoKey===key)return;ballAutoKey=key;
 setTimeout(()=>{if(typeof document!=='undefined'&&phase()==='ball')runBallAll();},0);
}
$('wfRunBall').onclick=()=>{setBallStatus('⏳ Premuto: preparo il calcolo di tutte le traiettorie…','running');$('wfBallInfo').textContent='';ballAutoAttempted=null;runBallAll({manual:true,restart:!!analysis?.ball?.complete});};
$('wfPauseBall').onclick=async()=>{ballPauseRequested=true;setBallStatus('⏸ Pausa richiesta: salvo i blocchi completati…','running');await cancelNativeJob();};
$('wfRestartBall').onclick=()=>{ballAutoAttempted=null;runBallAll({manual:true,restart:true});};
