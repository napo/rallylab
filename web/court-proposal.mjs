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
// Clip a segment to the image frame: no line is ever prolonged outside
// the photo or beyond its real endpoints.
export function clipSegment(a,b){
 let [x0,y0]=a,[x1,y1]=b;const dx=x1-x0,dy=y1-y0;
 let t0=0,t1=1;
 for(const [p,q] of [[-dx,x0],[dx,1-x0],[-dy,y0],[dy,1-y0]]){
  if(Math.abs(p)<1e-12){if(q<0)return null;continue;}
  const r=q/p;if(p<0)t0=Math.max(t0,r);else t1=Math.min(t1,r);
  if(t0>t1)return null;
 }
 return [[x0+dx*t0,y0+dy*t0],[x0+dx*t1,y0+dy*t1]];
}
// Only real net segments: tape between its two ends, mesh bottom clipped
// to the tape span (never prolonged past the posts), posts base->tape.
export function netDrawSegments(net){
 const tape=clipSegment(net.tops[0],net.tops[1]);
 const span=(seg)=>{
  const d=[net.tops[1][0]-net.tops[0][0],net.tops[1][1]-net.tops[0][1]];
  const len2=d[0]*d[0]+d[1]*d[1]||1;
  const at=t=>[seg[0][0]+(seg[1][0]-seg[0][0])*t,seg[0][1]+(seg[1][1]-seg[0][1])*t];
  const proj=p=>((p[0]-net.tops[0][0])*d[0]+(p[1]-net.tops[0][1])*d[1])/len2;
  let a=proj(seg[0]),b=proj(seg[1]);if(a>b)[a,b]=[b,a];
  a=Math.max(0,a);b=Math.min(1,b);if(a>=b)return null;
  // map tape-span parameters back onto the bottom segment proportionally
  const pa=proj(seg[0]),pb=proj(seg[1]);
  const t=a===pa?0:(a-pa)/((pb-pa)||1),u=b===pb?1:(b-pa)/((pb-pa)||1);
  return clipSegment(at(Math.min(t,u)),at(Math.max(t,u)));
 };
 return {tape,bottom:span(net.meshBottom),
  posts:net.bases.map((base,i)=>clipSegment(base,net.tops[i])),
  antennae:net.antennaBases.map((base,i)=>clipSegment(base,net.antennaTops[i]))};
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
export function netGeometry(points,heightM=2.24,detected=null){
 const inv=inverse(homography(points));
 const left=project(inv,[0,9]),right=project(inv,[9,9]);
 if(detected?.tape?.length===2&&detected?.meshBottom?.length===2){
  // Observed rectangle: tape and mesh bottom as detected/corrected.
  const tape=detected.tape,bottom=detected.meshBottom;
  const at=(seg,t)=>[seg[0][0]+(seg[1][0]-seg[0][0])*t,seg[0][1]+(seg[1][1]-seg[0][1])*t];
  // Sidelines sit 0.75 m inside the posts along the 10.5 m post span.
  const antennaBases=[left,right];
  const antennaTops=[0.75/10.5,9.75/10.5].map(t=>{
   const top=at(tape,t),bot=at(bottom,t),d=[top[0]-bot[0],top[1]-bot[1]];
   return [top[0]+d[0]*.8,top[1]+d[1]*.8];
  });
  return {height_m:heightM,bases:detected.bases??netPosts(points),tops:tape,tape,
   meshBottom:bottom,antennaBases,antennaTops,
   label:at(tape,.5),detected:true,confidence:detected.confidence??null};
 }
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

// Net rectangle detection on the median background. The net is a known
// rectangle: tape at the confirmed height, mesh bottom 1.00 m below it
// (tolerance 3 cm), posts outside the sidelines. Vertical image scale
// differs at the two posts under perspective, so each post gets its own
// pixels-per-metre D: tape = base + height*D, bottom = tape - 1.00*D.
// Candidates are scored on oriented edges along tape and bottom cord,
// mesh texture inside the rectangle and a capped white-tape term; a
// view-dependent prior on D (from the court homography: longitudinal vs
// transverse scale at the centre) stops wall/floor lines impersonating
// the net. Proposal to correct with zoom, never silent calibration.
export function detectNet(image,points,heightM=2.24){
 if(!image||!Number.isInteger(image.width)||!Number.isInteger(image.height)||image.width<32||image.height<18||!image.data||image.data.length<image.width*image.height*4)
  throw Error('Fotogramma non leggibile per il rilievo della rete.');
 const inv=inverse(homography(points));
 const left=project(inv,[0,9]),right=project(inv,[9,9]);
 const centre=project(inv,[4.5,9]),widthStep=project(inv,[5.5,9]),lengthStep=project(inv,[4.5,10]);
 const widthScale=Math.hypot(widthStep[0]-centre[0],widthStep[1]-centre[1]);
 const lengthScale=Math.hypot(lengthStep[0]-centre[0],lengthStep[1]-centre[1]);
 const ratio=widthScale>0?lengthScale/widthScale:.5;
 return detectNetFromCentre(image,left,right,heightM,ratio);
}

export function detectNetFromCentre(image,left,right,heightM=2.24,ratio=.5){
 const scale=Math.min(1,320/image.width),w=Math.max(32,Math.round(image.width*scale)),h=Math.max(18,Math.round(image.height*scale));
 const gray=new Float32Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const sx=Math.min(image.width-1,Math.floor(x/scale)),sy=Math.min(image.height-1,Math.floor(y/scale)),i=(sy*image.width+sx)*4;
  gray[y*w+x]=(image.data[i]*.299+image.data[i+1]*.587+image.data[i+2]*.114)/255;
 }
 const gx=new Float32Array(w*h),gy=new Float32Array(w*h),mag=new Float32Array(w*h);
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;
  gx[i]=(gray[i+1]-gray[i-1])/2;gy[i]=(gray[i+w]-gray[i-w])/2;mag[i]=Math.hypot(gx[i],gy[i]);}
 const sample=(arr,x,y)=>{
  if(x<0||y<0||x>w-1||y>h-1)return 0;
  const x0=Math.floor(x),y0=Math.floor(y),x1=Math.min(w-1,x0+1),y1=Math.min(h-1,y0+1),fx=x-x0,fy=y-y0;
  return (arr[y0*w+x0]*(1-fx)+arr[y0*w+x1]*fx)*(1-fy)+(arr[y1*w+x0]*(1-fx)+arr[y1*w+x1]*fx)*fy;
 };
 const L=[left[0]*image.width*scale,left[1]*image.height*scale],R=[right[0]*image.width*scale,right[1]*image.height*scale];
 const d=[R[0]-L[0],R[1]-L[1]],width=Math.hypot(d[0],d[1]),u=[d[0]/width,d[1]/width],per=width/9;
 const bases=[[L[0]-u[0]*per*.75,L[1]-u[1]*per*.75],[R[0]+u[0]*per*.75,R[1]+u[1]*per*.75]];
 const segScore=(a,b)=>{
  const vals=[];
  for(let i=0;i<49;i++){const t=.03+.94*i/48;vals.push(Math.abs(sample(gy,a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t)));}
  const sorted=[...vals].sort((p,q)=>p-q);
  return {score:vals.reduce((s,v)=>s+Math.min(v,.35),0)/vals.length+.5*sorted[Math.floor(.7*vals.length)],
          coverage:vals.filter(v=>v>.05).length/vals.length};
 };
 const bright=(a,b,dy)=>{let s=0;for(let i=0;i<49;i++){const t=.03+.94*i/48;s+=sample(gray,a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t+dy);}return s/49;};
 const meshScore=(tops,bots)=>{
  let s=0,n=0;
  for(let i=0;i<33;i++){const t=.05+.9*i/32;
   const top=[tops[0][0]+(tops[1][0]-tops[0][0])*t,tops[0][1]+(tops[1][1]-tops[0][1])*t];
   const bot=[bots[0][0]+(bots[1][0]-bots[0][0])*t,bots[0][1]+(bots[1][1]-bots[0][1])*t];
   for(let j=0;j<5;j++){const q=.15+.7*j/4;s+=Math.min(sample(mag,top[0]+(bot[0]-top[0])*q,top[1]+(bot[1]-top[1])*q),.25);n++;}}
  return s/n;
 };
 const f0=clamp(1.5*Math.sqrt(Math.max(.01,ratio)),.4,1.4);
 const evaluate=(f1,f2,shift,dx)=>{
  const Ds=[per*f1,per*f2];
  const tops=bases.map((b,i)=>[b[0]+dx*per,b[1]-Ds[i]*(heightM+shift)]);
  const bots=tops.map((t,i)=>[t[0],t[1]+Ds[i]*1.0]);
  if(tops.some(p=>p[1]<2)||bots.some(p=>p[1]>h-2))return null;
  const top=segScore(tops[0],tops[1]),bot=segScore(bots[0],bots[1]),mesh=meshScore(tops,bots);
  const white=bright(tops[0],tops[1],2)-bright(tops[0],tops[1],-3);
  const score=2.4*top.score+1.3*bot.score+1.2*mesh+.5*Math.min(.12,Math.max(0,white))
   -.8*Math.abs(Math.log(Math.sqrt(f1*f2)/f0))-.15*Math.abs(Math.log(f1/f2))-.2*Math.abs(dx)-.05*Math.abs(shift);
  return {score,f1,f2,shift,dx,tops,bots,top,bot,mesh,white};
 };
 let best=null;
 const search=(f1s,f2s,shifts,dxs)=>{
  for(const f1 of f1s)for(const f2 of f2s){
   if(Math.abs(Math.log(f1/f2))>1)continue;
   for(const shift of shifts)for(const dx of dxs){
    const c=evaluate(f1,f2,shift,dx);
    if(c&&(!best||c.score>best.score))best=c;
   }
  }
 };
 const range=(a,b,s)=>{const out=[];for(let v=a;v<=b+1e-9;v+=s)out.push(Number(v.toFixed(4)));return out;};
 search(range(.45,1.9,.05),range(.45,1.9,.05),[-.25,0,.25],[-.3,0,.3]);
 if(best)search(range(best.f1-.05,best.f1+.05,.025),range(best.f2-.05,best.f2+.05,.025),
   [best.shift-.125,best.shift,best.shift+.125],[best.dx]);
 if(!best)throw Error('Rete non rilevata nel fotogramma.');
 const norm=p=>[p[0]/(image.width*scale),p[1]/(image.height*scale)];
 const confidence=best.top.coverage>=.65&&best.mesh>=.035?'media':best.top.coverage>=.4?'bassa':'molto bassa';
 return {
  source:'auto_net_proposal',height_m:heightM,mesh_m:1,mesh_tolerance_m:.03,
  tape:best.tops.map(norm),meshBottom:best.bots.map(norm),bases:bases.map(norm),
  vertical_scale:[best.f1,best.f2].map(f=>Number(f.toFixed(3))),
  coverage:Number(best.top.coverage.toFixed(2)),bottom_coverage:Number(best.bot.coverage.toFixed(2)),
  mesh_score:Number(best.mesh.toFixed(3)),score:Number(best.score.toFixed(3)),confidence,
 };
}
