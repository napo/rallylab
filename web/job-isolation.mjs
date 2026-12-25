// Job isolation: every person/ball/conversion job belongs to the exact
// project object and video it started from. Opening another project (or
// another video) invalidates it; a late completion is then ignored and
// can never apply or save results into the project now on screen.
const videoKey=video=>video?`${video.name??''}:${video.size??''}:${video.offset??0}`:null;

export function createJobIsolation(){
 let generation=0,current=null;
 return {
  begin(kind,project,video){
   const job={id:++generation,kind,project,video:video?{...video}:null};
   current=job;return job;
  },
  isCurrent(job,project,video){
   return !!job&&current===job&&job.project===project&&videoKey(job.video)===videoKey(video);
  },
  apply(job,project,video,fn){
   if(!this.isCurrent(job,project,video))return false;
   fn();return true;
  },
  invalidate(){generation++;current=null;},
  finish(job){if(current===job)current=null;},
  current:()=>current
 };
}

// UI state for the active person/ball job, keyed by job identity.
// Invalidating (project/video change) restores the controls at once:
// run buttons usable again, every Annulla hidden, active feedback
// removed and the step status reset. The old job's finally then calls
// finish(oldJob), which is a no-op if a new job already owns the UI,
// so it can never re-disable buttons, hide the new Annulla or clear
// the new feedback. Finishing the current job restores buttons/cancel
// only: terminal feedback (done/error) stays visible and coherent.
export function createJobUiState({runButtons=[],cancelButtons=[],hideFeedback=()=>{},resetStatus=()=>{}}={}){
 let active=null;
 const restoreControls=()=>{
  runButtons.forEach(button=>{if(button)button.disabled=false;});
  cancelButtons.forEach(button=>{if(button)button.hidden=true;});
 };
 return {
  begin(job){
   active=job;
   runButtons.forEach(button=>{if(button)button.disabled=true;});
   cancelButtons.forEach(button=>{if(button)button.hidden=false;});
   return job;
  },
  invalidate(){
   if(!active)return null;
   const job=active;active=null;
   restoreControls();hideFeedback();resetStatus(job.kind);
   return job;
  },
  finish(job){
   if(active!==job)return false;
   active=null;restoreControls();
   return true;
  },
  active:()=>active
 };
}
