// SPDX-License-Identifier: AGPL-3.0-or-later
import {ballAt} from './ball.mjs';
import {project} from './project.mjs';
import {evaluationInfo} from './scouting-profile.mjs';
import {RATINGS} from './evidence.mjs';

const NEAR_FRAME = 1 / 30;
const COURT = [[-4.5,0,-9],[4.5,0,-9],[4.5,0,9],[-4.5,0,9]];
const CAMERAS = {overview:[.75,.65],end:[0,.48],side:[Math.PI/2,.48]};

export function canReplayTouch(row) {
 return row?.review_state==='confirmed' && row.contact_status==='confirmed' &&
  row.action_status==='confirmed' && row.evaluation_status==='confirmed' &&
  RATINGS.includes(row.evaluation) && !!evaluationInfo(row.action,row.evaluation);
}

function courtPosition(matrix,image) {
 if (!matrix || !image?.every(Number.isFinite)) return null;
 try {
  const [x,y]=project(matrix,image);
  if (x>=-3 && x<=12 && y>=-3 && y<=21) return [x-4.5,0,y-9];
 } catch { /* A ray at the horizon cannot be placed on the court. */ }
 return null;
}

function closestFrame(frames,time) {
 let best=null, distance=.35;
 for(const frame of frames){
  const gap=Math.abs(frame.t-time);
  if(gap<=distance){best=frame;distance=gap;}
 }
 return best;
}

export function touchReplayAt(time, {row,ball,reviewedFrames=[],personFrames=[],calibration}={}) {
 const matrix=calibration?.matrix;
 const reviewed=closestFrame(reviewedFrames,time);
 const detected=closestFrame(personFrames,time);
 const frame=reviewed && (!detected || Math.abs(reviewed.t-time)<=Math.abs(detected.t-time)) ? reviewed : detected;
 const people=(frame?.people??[]).flatMap(person=>{
  if(person.non_player||person.placement?.source==='human_unknown')return [];
  const box=person.bbox;
  const image=person.placement?.image??person.point??(box&&[(box[0]+box[2])/2,box[3]]);
  const position=courtPosition(frame.calibration?.matrix??matrix,image);
  return position?[position]:[];
 });
 const atTouch=canReplayTouch(row)&&Math.abs(time-row.t)<=NEAR_FRAME;
 const saved=atTouch&&Array.isArray(row.position)&&row.position.length===3&&row.position.every(Number.isFinite)?row.position:null;
 const point=ballAt(ball,time,NEAR_FRAME);
 const projected=point&&courtPosition(matrix,[point.x,point.y]);
 const marker=saved ? {position:saved,basis:'estimated_3d'} : projected ?
  {position:projected,basis:point.estimated||point.net_touch?'estimated_projection':'observed_projection'} : null;
 return {time,atTouch,people,peopleTime:people.length?frame.t:null,marker,netHeight:calibration?.net_height_m??2.24};
}

export function paintTouchReplay(canvas, scene, view='overview') {
 const ctx=canvas.getContext('2d');
 if(!ctx)return;
 const {width,height}=canvas;
 ctx.fillStyle='#101d2a';ctx.fillRect(0,0,width,height);
 if(!scene)return;
 const [yaw,pitch]=CAMERAS[view]??CAMERAS.overview;
 const sin=Math.sin(yaw),cos=Math.cos(yaw),tilt=Math.sin(pitch),up=Math.cos(pitch);
 const unit=Math.min(width/24,height/14);
 const screen=([x,y,z])=>[width/2+(x*cos+z*sin)*unit,height*.55+((-x*sin+z*cos)*tilt-y*up)*unit];
 const trace=points=>{ctx.beginPath();points.forEach((point,i)=>{const [x,y]=screen(point);if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});};
 trace([...COURT,COURT[0]]);ctx.fillStyle='#28516a';ctx.fill();ctx.strokeStyle='#c9e2e8';ctx.lineWidth=2;ctx.stroke();
 for(const z of [-3,0,3]){trace([[-4.5,0,z],[4.5,0,z]]);ctx.stroke();}
 const net=Number.isFinite(scene.netHeight)?scene.netHeight:2.24;
 trace([[-4.75,0,0],[-4.75,net,0],[4.75,net,0],[4.75,0,0]]);ctx.strokeStyle='#e6c6df';ctx.stroke();
 const people=[...scene.people].sort((a,b)=>screen(a)[1]-screen(b)[1]);
 for(const person of people){
  const [x,y]=screen(person),[hx,hy]=screen([person[0],1.7,person[2]]);
  ctx.strokeStyle='#8de2cc';ctx.lineWidth=Math.max(2,unit*.26);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(hx,hy);ctx.stroke();
  ctx.fillStyle='#8de2cc';ctx.beginPath();ctx.arc(hx,hy,Math.max(3,unit*.17),0,2*Math.PI);ctx.fill();
 }
 if(scene.marker){
  const {position,basis}=scene.marker,[x,y]=screen(position);
  ctx.beginPath();ctx.arc(x,y,Math.max(5,unit*.20),0,2*Math.PI);
  ctx.lineWidth=2;ctx.strokeStyle=basis==='observed_projection'?'#d7f796':'#ffe09b';
  ctx.setLineDash(basis==='observed_projection'?[]:[4,3]);ctx.stroke();ctx.setLineDash([]);
 }
}
