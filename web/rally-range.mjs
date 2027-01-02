// Rally interval kept inside the video actually open. Times are project
// seconds: the file starts at `offset` and lasts `duration`. When the
// duration is not known yet only the lower bound is applied.
const floor2=value=>Math.floor(value*100+1e-6)/100;
const videoEnd=(offset,duration)=>Number.isFinite(duration)&&duration>0?floor2(offset+duration):Infinity;

export function defaultRallyRange({time,offset=0,duration}={}){
 const center=Number.isFinite(time)?time:offset;
 const range=clampRallyRange({start:center-5,end:center+10,offset,duration});
 return range??{start:offset,end:Math.min(offset+15,videoEnd(offset,duration))};
}

// Returns the part of the interval covered by the video, or null when
// the interval is invalid or entirely outside it.
export function clampRallyRange({start,end,offset=0,duration}={}){
 if(!Number.isFinite(start)||!Number.isFinite(end))return null;
 const from=Math.max(offset,start),to=Math.min(videoEnd(offset,duration),end);
 return to>from?{start:from,end:to}:null;
}
