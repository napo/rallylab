import {test} from 'node:test';
import assert from 'node:assert/strict';
import {proposeCourt,netPosts,courtLines,netGeometry,detectNet,detectNetFromCentre,clipSegment,netDrawSegments} from '../web/court-proposal.mjs';
import {homography,project} from '../web/project.mjs';
import {inverse} from '../web/court-setup.mjs';

function synthetic(points,w=320,h=180){
 const data=new Uint8ClampedArray(w*h*4).fill(30);
 const inv=inverse(homography(points));
 const draw=(a,b)=>{const n=400;for(let i=0;i<=n;i++){
  const [x,y]=project(inv,[a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n]);
  const px=Math.round(x*(w-1)),py=Math.round(y*(h-1));
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
   const xx=px+dx,yy=py+dy;if(xx<0||yy<0||xx>=w||yy>=h)continue;
   const j=(yy*w+xx)*4;data[j]=data[j+1]=data[j+2]=240;data[j+3]=255;}}};
 for(const y of [0,6,9,12,18])draw([0,y],[9,y]);
 draw([0,0],[0,18]);draw([9,0],[9,18]);
 return {width:w,height:h,data};
}

test('auto proposal recovers a known court from edges, not from zero clicks',()=>{
 const truth=[[.18,.82],[.78,.88],[.88,.30],[.30,.24]];
 const proposal=proposeCourt(synthetic(truth));
 assert.equal(proposal.source,'auto_proposal');
 proposal.points.forEach((p,i)=>{
  assert.ok(Math.abs(p[0]-truth[i][0])<.06,`corner ${i} x ${p[0]} vs ${truth[i][0]}`);
  assert.ok(Math.abs(p[1]-truth[i][1])<.06,`corner ${i} y ${p[1]} vs ${truth[i][1]}`);
 });
 assert.ok(proposal.score_px<12);
});

test('net posts derive from centre line outside sidelines; lines are 6-3-3-6',()=>{
 const points=[[.15,.85],[.85,.85],[.85,.15],[.15,.15]];
 const posts=netPosts(points);
 assert.ok(posts[0][0]<.15&&posts[1][0]>.85);
 assert.ok(Math.abs(posts[0][1]-.5)<1e-9&&Math.abs(posts[1][1]-.5)<1e-9);
 assert.deepEqual(courtLines(points).map(l=>l.y),[0,6,9,12,18]);
 assert.equal(courtLines(points)[2].kind,'net');
});

test('unreadable frame is refused, not invented',()=>{
 assert.throws(()=>proposeCourt({width:10,height:10,data:new Uint8Array(4)}),/non leggibile/);
});

test('net geometry draws tape at confirmed height with posts and antennae',()=>{
 const points=[[.15,.85],[.85,.85],[.85,.15],[.15,.15]];
 const net=netGeometry(points,2.24);
 // centre line y=.5, width .7 => per metre .0777; tape 2.24m above bases
 assert.ok(Math.abs(net.tops[0][1]-(.5-.7/9*2.24))<1e-9);
 assert.ok(net.antennaTops[0][1]<net.tops[0][1]); // antenna above tape
 assert.ok(Math.abs(net.antennaBases[0][0]-.15)<1e-9);
 const higher=netGeometry(points,2.43);
 assert.ok(higher.tops[0][1]<net.tops[0][1]); // men's tape higher in image
});

function syntheticNet(){
 // Behind-end view: centre line y=.55, tape y=.30, mesh bottom y=.41
 // (1 m mesh, tape 2.24 m: D=.11 of height per metre).
 const w=640,h=360,data=new Uint8ClampedArray(w*h*4);
 for(let i=0;i<w*h;i++){data[i*4]=90;data[i*4+1]=110;data[i*4+2]=130;data[i*4+3]=255;}
 const set=(x,y,v)=>{if(x<0||y<0||x>=w||y>=h)return;const j=(y*w+x)*4;data[j]=data[j+1]=data[j+2]=v;};
 for(let x=70;x<=570;x++){
  for(let dy=-2;dy<=2;dy++)set(x,Math.round(.30*h)+dy,245);       // white tape
  for(let dy=-1;dy<=1;dy++)set(x,Math.round(.41*h)+dy,220);       // bottom cord
 }
 for(let x=70;x<=570;x+=8)for(let y=Math.round(.30*h);y<=Math.round(.41*h);y++)set(x,y,40); // mesh cords
 for(let y=Math.round(.30*h);y<=Math.round(.41*h);y+=8)for(let x=70;x<=570;x++)set(x,y,60);
 return {width:w,height:h,data};
}

test('net detection finds tape and 1 m mesh bottom, not from manual alignment',()=>{
 const net=detectNetFromCentre(syntheticNet(),[.17,.55],[.83,.55],2.24,.17);
 assert.equal(net.source,'auto_net_proposal');
 assert.equal(net.mesh_m,1);
 assert.ok(Math.abs(net.tape[0][1]-.30)<.03,`tape y ${net.tape[0][1]}`);
 assert.ok(Math.abs(net.meshBottom[0][1]-.41)<.03,`bottom y ${net.meshBottom[0][1]}`);
 assert.ok(net.coverage>.5);
});

test('net geometry uses the detected rectangle and antennae above tape',()=>{
 const points=[[.15,.85],[.85,.85],[.85,.15],[.15,.15]];
 const detected={tape:[[.1,.3],[.9,.3]],meshBottom:[[.1,.41],[.9,.41]],bases:[[.1,.55],[.9,.55]],confidence:'media'};
 const net=netGeometry(points,2.24,detected);
 assert.deepEqual(net.tape,detected.tape);
 assert.deepEqual(net.meshBottom,detected.meshBottom);
 assert.ok(net.antennaTops[0][1]<net.tape[0][1]);
 assert.equal(net.detected,true);
});

test('lines are clipped to real segments, never prolonged past posts or frame',()=>{
 assert.deepEqual(clipSegment([-.5,.5],[.5,.5]),[[0,.5],[.5,.5]]);
 assert.equal(clipSegment([-1,-1],[-.5,-.5]),null);
 const net={tops:[[.2,.3],[.8,.3]],meshBottom:[[-.2,.41],[1.2,.41]],bases:[[.2,.55],[.8,.55]],antennaBases:[[.25,.5],[.75,.5]],antennaTops:[[.25,.22],[.75,.22]]};
 const draw=netDrawSegments(net);
 assert.ok(draw.bottom[0][0]>=.2&&draw.bottom[1][0]<=.8,`bottom ${draw.bottom}`);
 assert.ok(draw.tape[0][0]>=0&&draw.tape[1][0]<=1);
});
