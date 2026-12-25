// Automatic court proposal: fit the rigid 18x9 m template (transverse lines
// at 0/6/9/12/18 m, parallel families by construction) to image edges.
// This is a proposal to correct with zoom, never a silent calibration.
import {homography,project} from './project.mjs';
import {inverse} from './court-setup.mjs';

const COURT=[[0,0],[9,0],[9,18],[0,18]];
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));

function edgeDistance(image){
 const scale=Math.min(1,192/image.width),w=Math.max(32,Math.round(image.width*scale)),h=Math.max(18,Math.round(image.height*scale));
 const gray=new Float32Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const sx=Math.min(image.width-1,Math.floor(x/scale)),sy=Math.min(image.height-1,Math.floor(y/scale)),i=(sy*image.width+sx)*4;
  gray[y*w+x]=(image.data[i]*.299+image.data[i+1]*.587+image.data[i+2]*.114)/255;
 }
 // Eight gradient-orientation bins: a court line only scores against edges
 // whose gradient is perpendicular to it, so arcs and the net cannot
 // impersonate straight floor lines by proximity alone.
 const bins=Array.from({length:8},()=>new Float32Array(w*h).fill(1e6));
 let peak=0;const mag=new Float32Array(w*h),ang=new Float32Array(w*h);
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
  const gx=gray[(y-1)*w+x+1]+2*gray[y*w+x+1]+gray[(y+1)*w+x+1]-gray[(y-1)*w+x-1]-2*gray[y*w+x-1]-gray[(y+1)*w+x-1];
  const gy=gray[(y+1)*w+x-1]+2*gray[(y+1)*w+x]+gray[(y+1)*w+x+1]-gray[(y-1)*w+x-1]-2*gray[(y-1)*w+x]-gray[(y-1)*w+x+1];
  mag[y*w+x]=Math.hypot(gx,gy);ang[y*w+x]=Math.atan2(gy,gx);peak=Math.max(peak,mag[y*w+x]);
 }
 const threshold=Math.max(.08,peak*.18);
 for(let i=0;i<w*h;i++)if(mag[i]>=threshold){
  let a=ang[i]%Math.PI;if(a<0)a+=Math.PI;
  bins[Math.min(7,Math.floor(a/Math.PI*8))][i]=0;
 }
 for(const dist of bins){
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=y*w+x;
   if(x)dist[i]=Math.min(dist[i],dist[i-1]+1);
   if(y)dist[i]=Math.min(dist[i],dist[i-w]+1);
   if(x&&y)dist[i]=Math.min(dist[i],dist[i-w-1]+1.414);
   if(x<w-1&&y)dist[i]=Math.min(dist[i],dist[i-w+1]+1.414);}
  for(let y=h-1;y>=0;y--)for(let x=w-1;x>=0;x--){const i=y*w+x;
   if(x<w-1)dist[i]=Math.min(dist[i],dist[i+1]+1);
   if(y<h-1)dist[i]=Math.min(dist[i],dist[i+w]+1);
   if(x<w-1&&y<h-1)dist[i]=Math.min(dist[i],dist[i+w+1]+1.414);
   if(x&&y<h-1)dist[i]=Math.min(dist[i],dist[i+w-1]+1.414);}
 }
 return {w,h,bins,scale};
}

function templateSamples(){
 const samples=[];
 const line=(a,b,n)=>{for(let i=0;i<=n;i++)samples.push({p:[a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n],d:[b[0]-a[0],b[1]-a[1]]});};
 for(const y of [0,6,9,12,18])line([0,y],[9,y],36);
 line([0,0],[0,18],54);line([9,0],[9,18],54);
 return samples;
}
const SAMPLES=templateSamples();

function score(points,edges){
 let inv;try{inv=inverse(homography(points));}catch{return 1e6;}
 // Reject degenerate / tiny / self-crossing quadrilaterals.
 const area=Math.abs(points.reduce((s,p,i)=>{const q=points[(i+1)%4];return s+p[0]*q[1]-q[0]*p[1];},0)/2);
 if(area<.08||area>.95)return 1e6;
 const edgesLen=points.map((p,i)=>{const q=points[(i+1)%4];return Math.hypot(p[0]-q[0],p[1]-q[1]);});
 if(Math.min(...edgesLen)<.16)return 1e6;
 let total=0,inside=0;
 for(const sample of SAMPLES){
  const [x,y]=project(inv,sample.p);
  if(x<0||x>1||y<0||y>1){total+=18;continue;}
  inside++;
  const [x2,y2]=project(inv,[sample.p[0]+sample.d[0]*.02,sample.p[1]+sample.d[1]*.02]);
  let a=Math.atan2(y2-y,x2-x)+Math.PI/2;a%=Math.PI;if(a<0)a+=Math.PI;
  const bin=Math.min(7,Math.floor(a/Math.PI*8));
  const px=Math.min(edges.w-1,Math.round(x*(edges.w-1))),py=Math.min(edges.h-1,Math.round(y*(edges.h-1)));
  const near=Math.min(edges.bins[bin][py*edges.w+px],edges.bins[(bin+1)%8][py*edges.w+px],edges.bins[(bin+7)%8][py*edges.w+px]);
  total+=Math.min(18,near);
 }
 if(inside<SAMPLES.length*.55)return 1e6;
 // Mild prior against corners far outside the frame.
 for(const [x,y] of points)total+=40*(Math.max(0,-x)+Math.max(0,x-1)+Math.max(0,-y)+Math.max(0,y-1));
 return total/SAMPLES.length;
}

const regularize=(points,start)=>3*points.reduce((sum,p,i)=>sum+Math.hypot(p[0]-start[i][0],p[1]-start[i][1]),0)/4;
const PRIORS=[
 [[.15,.85],[.85,.85],[.85,.15],[.15,.15]],
 [[.18,.53],[.63,.73],[.90,.58],[.44,.49]],   // side view, length across frame
 [[.82,.53],[.37,.73],[.10,.58],[.56,.49]],   // mirrored side view
 [[.08,.55],[.62,.78],[.92,.34],[.38,.24]],
 [[.38,.24],[.92,.34],[.62,.78],[.08,.55]],
 [[.12,.92],[.88,.92],[.68,.28],[.32,.28]],   // behind end line
 [[.05,.78],[.55,.95],[.95,.55],[.45,.30]],
 [[.45,.30],[.95,.55],[.55,.95],[.05,.78]],
];

export function proposeCourt(image,{prior=null}={}){
 if(!image||!Number.isInteger(image.width)||!Number.isInteger(image.height)||image.width<32||image.height<18||!image.data||image.data.length<image.width*image.height*4)
  throw Error('Fotogramma non leggibile per il rilievo del campo.');
 const edges=edgeDistance(image);
 const starts=prior?[prior,...PRIORS]:PRIORS;
 let best=null;
 for(const start of starts){
  let points=start.map(p=>[...p]),value=score(points,edges)+regularize(points,start);
  for(let step=.09;step>=.004;step*=.62){
   let improved=true;
   while(improved){improved=false;
    for(let i=0;i<4;i++)for(let axis=0;axis<2;axis++)for(const sign of [-1,1]){
     const candidate=points.map(p=>[...p]);
     candidate[i][axis]=clamp(candidate[i][axis]+sign*step,-.25,1.25);
     const next=score(candidate,edges)+regularize(candidate,start);
     if(next<value-.0001){points=candidate;value=next;improved=true;}
    }
   }
  }
  if(!best||value<best.value)best={points,value};
 }
 const scorePx=best.value/edges.scale;
 return {
  points:best.points.map(p=>[clamp(p[0],0,1),clamp(p[1],0,1)]),
  score_px:Number(scorePx.toFixed(1)),
  confidence:best.value<1.1?'media':'bassa',
  source:'auto_proposal',
 };
}

export function scoreCourtProposal(image,points){const edges=edgeDistance(image);return score(points,edges)/edges.scale;}
// Net posts sit outside the sidelines on the centre line: derived from the
// proposed court geometry, labelled as such, corrected via the corners.
export function netPosts(points){
 const inv=inverse(homography(points));
 return [project(inv,[-.75,9]),project(inv,[9.75,9])];
}
export function courtLines(points){
 const inv=inverse(homography(points));
 return [0,6,9,12,18].map(y=>({y,kind:y===9?'net':y===0||y===18?'end':'attack',
  points:[project(inv,[0,y]),project(inv,[9,y])]}));
}
// Net elevation drawn from the confirmed height: post bases on the centre
// line, tape at height_m, antennae 0.80 m above the tape over the sidelines.
// Vertical image scale is estimated from the centre-line width (9 m), so
// this is a labelled reference to check against the real net, not a
// camera-calibrated measurement.
export function netGeometry(points,heightM=2.24){
 const inv=inverse(homography(points));
 const left=project(inv,[0,9]),right=project(inv,[9,9]);
 const width=Math.hypot(right[0]-left[0],right[1]-left[1]);
 const perMetre=width/9;
 // Up = perpendicular to the centre line, pointing to smaller image y.
 let up=[-(right[1]-left[1])/width,(right[0]-left[0])/width];
 if(up[1]>0)up=[-up[0],-up[1]];
 const raise=(p,m)=>[p[0]+up[0]*perMetre*m,p[1]+up[1]*perMetre*m];
 const bases=netPosts(points);
 const tops=bases.map(p=>raise(p,heightM));
 const antennaBases=[left,right];
 return {
  height_m:heightM,bases,tops,tape:tops,
  meshBottom:bases.map(p=>raise(p,Math.max(0,heightM-1))),
  antennaBases,
  antennaTops:antennaBases.map(p=>raise(p,heightM+0.8)),
  label:raise([(left[0]+right[0])/2,(left[1]+right[1])/2],heightM),
 };
}
