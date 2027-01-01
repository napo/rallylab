// Rally analysis queue: a request made while another job is active is
// really queued (not promised and dropped) and runs as soon as the
// active job releases the busy state, whatever its outcome was
// (done, cancelled or error all clear the busy flag in their finally).
// One queued request at a time: a second click while queued or while
// the rally analysis itself runs never starts a duplicate.

export const JOB_LABELS={
 'frame-scan':'ricerca dei fotogrammi proposti',
 court:'proposta del campo',
 models:'preparazione dei modelli',
 person:'elaborazione delle persone',
 ball:'elaborazione della palla',
};
export const jobLabel=kind=>JOB_LABELS[kind]??`elaborazione in corso (${kind})`;

// Pure decision for one rally-analysis request.
// state: {activeJob, queued, rallyRunning}
export function rallyRequestDecision({activeJob=null,queued=false,rallyRunning=false}={}){
 if(rallyRunning)return 'already-running';
 if(queued)return 'already-queued';
 if(activeJob)return 'queue';
 return 'run';
}

// Watcher queue. isBusy() returns the active job kind or null;
// run(request) starts the queued analysis; onStatus(state, request)
// reports 'waiting' | 'started' | 'cancelled' | 'dropped'.
// Timers are injectable so tests drive completion/cancellation exactly.
export function createRallyQueue({isBusy,run,onStatus=()=>{},intervalMs=200,
 setIntervalFn=setInterval,clearIntervalFn=clearInterval}={}){
 let pending=null,timer=null;
 const stop=()=>{if(timer!==null){clearIntervalFn(timer);timer=null;}};
 const check=()=>{
  if(!pending){stop();return;}
  const busy=isBusy();
  if(busy){ // still waiting: distinct from running; name the current job
   if(pending.waitingFor!==busy){pending.waitingFor=busy;onStatus('waiting',pending);}
   return;
  }
  const request=pending;pending=null;stop();
  onStatus('started',request);
  run(request);
 };
 return {
  request(request){
   if(pending)return false;
   pending=request;
   onStatus('waiting',request);
   stop();timer=setIntervalFn(check,intervalMs);
   check(); // busy may have cleared between decision and queueing
   return true;
  },
  cancel(){
   if(!pending)return false;
   const request=pending;pending=null;stop();
   onStatus('cancelled',request);
   return true;
  },
  // Project/video changed: the queued request belongs to the old work.
  drop(){
   if(!pending)return false;
   const request=pending;pending=null;stop();
   onStatus('dropped',request);
   return true;
  },
  pending:()=>pending,
 };
}
