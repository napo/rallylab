import * as T from './vendor/three.module.js';
// Fit the court, service area and entire plausible player height to the viewport.
// This changes only camera/display geometry, never recorded player positions.
export function fitOverview(camera,aspect){
  camera.aspect=aspect;camera.up.set(0,1,0);camera.updateProjectionMatrix();
  const target=new T.Vector3(0,1.3,0);
  const direction=aspect<1?new T.Vector3(.12,1.8,1.35):new T.Vector3(1.45,1.9,.22);direction.normalize();
  const bounds=[];for(const x of [-5.4,5.4])for(const y of [0,3.8])for(const z of [-10.5,10])bounds.push(new T.Vector3(x,y,z));
  let radius=17;
  for(;radius<70;radius+=.25){camera.position.copy(target).addScaledVector(direction,radius);camera.lookAt(target);camera.updateMatrixWorld();if(bounds.every(p=>{const q=p.clone().project(camera);return Math.abs(q.x)<.88&&Math.abs(q.y)<.82&&q.z<1&&q.z>-1}))break;}
  return {radius,target,direction};
}
// Simple rectangle placement for labels. Leaders keep displaced labels tied to their athlete.
export function placeLabels(anchors,width,height){
  const placed=[];const lw=44,lh=24;
  for(const a of anchors){let best=null;for(const [dx,dy] of [[0,-24],[35,-24],[-35,-24],[0,-52],[40,-52],[-40,-52],[0,20],[45,20],[-45,20],[0,-80]]){
    const x=Math.max(lw/2+4,Math.min(width-lw/2-4,a.x+dx));const y=Math.max(55,Math.min(height-46,a.y+dy));
    const overlap=placed.reduce((sum,b)=>sum+Math.max(0,lw+5-Math.abs(x-b.x))*Math.max(0,lh+5-Math.abs(y-b.y)),0);
    const cost=overlap*50+Math.hypot(x-a.x,y-a.y);if(!best||cost<best.cost)best={...a,x,y,cost};
  }placed.push(best);}return placed;
}
