import {test} from 'node:test';
import assert from 'node:assert/strict';
import {proposeCourt,netPosts,courtLines,netGeometry} from '../web/court-proposal.mjs';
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
