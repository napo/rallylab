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
