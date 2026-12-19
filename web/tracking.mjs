import {validateAthletes} from './athletes.mjs';
export function validateAnalysis(a){
 if(a?.schema!=='rallylab-detections/1'||!Array.isArray(a.frames)||a.frames.length>4000)throw Error('Formato risultati non supportato.');
 if(!Number.isFinite(a.start)||!Number.isFinite(a.end)||a.end<=a.start||!Number.isFinite(a.fps)||a.fps<1||a.fps>30||typeof a.video_name!=='string'||!Number.isFinite(a.video_size))throw Error('Metadati risultati non validi.');
 let prev=-Infinity;for(const f of a.frames){if(!Number.isFinite(f.t)||f.t<prev||f.t<a.start||f.t>=a.end||!Array.isArray(f.detections)||f.detections.length>500)throw Error('Sequenza fotogrammi non valida.');prev=f.t;const ids=new Set();for(const d of f.detections){if(!Number.isInteger(d.track_id)||d.track_id<1||ids.has(d.track_id)||![0,32].includes(d.class_id)||!Array.isArray(d.bbox)||d.bbox.length!==4||d.bbox.some(n=>!Number.isFinite(n)||n<0||n>1)||d.bbox[0]>=d.bbox[2]||d.bbox[1]>=d.bbox[3])throw Error('Rilevamento non valido.');ids.add(d.track_id);}}
 if(a.athletes)validateAthletes(a.athletes,a);
 return a;
}
export function nearestFrame(a,t){if(!a.frames.length)return -1;let lo=0,hi=a.frames.length-1;while(lo<hi){const m=Math.floor((lo+hi)/2);if(a.frames[m].t<t)lo=m+1;else hi=m;}if(lo>0&&Math.abs(a.frames[lo-1].t-t)<Math.abs(a.frames[lo].t-t))lo--;return Math.abs(a.frames[lo].t-t)<=0.55/a.fps?lo:-1;}
export function correctId(a,index,oldId,newId){if(!Number.isInteger(newId)||newId<1)throw Error('ID positivo richiesto.');const frame=a.frames[index];if(frame.detections.some(d=>d.track_id===newId&&d.track_id!==oldId))throw Error('Questo ID è già presente nel fotogramma.');const d=frame.detections.find(d=>d.track_id===oldId);if(!d)throw Error('Rilevamento non trovato.');d.track_id=newId;}
export function initializeReview(a){validateAnalysis(a);a.raw_frames??=structuredClone(a.frames);a.identities??={};a.corrections??=[];return a;}
