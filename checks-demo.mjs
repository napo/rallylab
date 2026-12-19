import assert from 'node:assert/strict';
import {META,PLAYERS,TRACKS,BALL_NODES,BALL_IMAGES,EVENTS,SEGMENTS,ballAt,sampleTrack} from './web/data.mjs';
assert.equal(PLAYERS.length,12);assert.equal(new Set(PLAYERS.map(p=>p.id)).size,12);
assert.equal(PLAYERS.filter(p=>p.team==='near').length,6);assert.equal(PLAYERS.filter(p=>p.team==='far').length,6);
for(const p of PLAYERS){assert.equal(p.number,null);assert(TRACKS[p.id]);assert.equal(sampleTrack(TRACKS[p.id],9),null);assert.equal(sampleTrack(TRACKS[p.id],-1),null);for(const t of [0,2,4,6,8.5]){const k=sampleTrack(TRACKS[p.id],t);assert(Number.isFinite(k.x)&&Number.isFinite(k.z))}}
for(const n of BALL_NODES){const b=ballAt(n.t);b.p.forEach((v,i)=>assert(Math.abs(v-n.p[i])<1e-8,'Contact position continuity'));}
for(let i=0;i<BALL_NODES.length-1;i++){const a=BALL_NODES[i],b=BALL_NODES[i+1];for(let j=1;j<10;j++){const t=a.t+(b.t-a.t)*j/10,h=.00001,c=ballAt(t),l=ballAt(t-h),r=ballAt(t+h);assert(c.p[1]>=.1049,'Ball must remain above floor');assert(Math.abs((r.v[1]-l.v[1])/(2*h)+META.gravity)<1e-6,'Gravity');assert(Math.abs((r.p[0]-l.p[0])/(2*h)-c.v[0])<1e-6,'Horizontal velocity')}}
for(const t of [-1,0,1.24,8.51,1000])assert.equal(ballAt(t),null);
assert.equal(META.hasAudio,false);assert.equal(META.duration,META.sourceEnd-META.sourceStart);assert.equal(SEGMENTS[0].start,0);assert.equal(SEGMENTS.at(-1).end,META.duration);for(let i=1;i<SEGMENTS.length;i++)assert.equal(SEGMENTS[i-1].end,SEGMENTS[i].start);
for(const p of BALL_IMAGES){assert(p.x>=0&&p.x<=1280&&p.y>=0&&p.y<=720);assert.equal(p.status,'observed')}
assert(EVENTS.every(e=>e.t>=0&&e.t<=8.5&&e.window[0]<=e.t&&e.window[1]>=e.t));
console.log('PASS: 12 provisional identities; no unsupported tracking; ball-contact continuity; floor clearance; gravity and velocity; media coverage; evidence bounds.');

for(let t=0;t<=8.5;t+=1/60){const near=PLAYERS.filter(p=>p.team==="near").map(p=>sampleTrack(TRACKS[p.id],t)),far=PLAYERS.filter(p=>p.team==="far").map(p=>sampleTrack(TRACKS[p.id],t));assert.equal(near.filter(Boolean).length,6);assert.equal(far.filter(Boolean).length,6);for(let i=0;i<near.length;i++)for(let j=i+1;j<near.length;j++)assert(Math.hypot(near[i].x-near[j].x,near[i].z-near[j].z)>.42,"Near-side avatar overlap");}
console.log("PASS: six athletes per team at every pilot frame; no overlapping near-side bodies.");

// Verify actual projected frame bounds, not only the number of dataset entries.
const T=await import('./web/vendor/three.module.js');
const {fitOverview,placeLabels}=await import('./web/view.mjs');
for(const aspect of [0.8,1.1,1.6,1.75,2.4]){
  const camera=new T.PerspectiveCamera(42,aspect,.05,110);fitOverview(camera,aspect);
  for(let t=0;t<=8.5;t+=1/30){
    const anchors=[];
    for(const p of PLAYERS){const s=sampleTrack(TRACKS[p.id],t);
      for(const y of [0,1.7,3.8]){const q=new T.Vector3(s.x,y,s.z).project(camera);assert(Math.abs(q.x)<.9&&Math.abs(q.y)<.9&&q.z<1&&q.z>-1,'Athlete outside overview frustum');}
      const q=new T.Vector3(s.x,2,s.z).project(camera);anchors.push({id:p.id,x:(q.x+1)*900/2,y:(1-q.y)*(900/aspect)/2});
    }
    const labels=placeLabels(anchors,900,900/aspect);assert.equal(labels.length,12);assert.equal(new Set(labels.map(p=>p.id)).size,12);
  }
}
console.log('PASS: all twelve projected athletes remain inside overview at five aspect ratios, throughout the pilot.');
