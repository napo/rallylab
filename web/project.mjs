export const COURT=[[0,0],[9,0],[9,18],[0,18]];
export function homography(points){
 if(points.length!==4||points.some(p=>p.length!==2||p.some(x=>!Number.isFinite(x)||x<0||x>1)))throw Error('Servono quattro punti normalizzati nel video.');
 let area=0,sign=0;for(let i=0;i<4;i++){const a=points[i],b=points[(i+1)%4],c=points[(i+2)%4];area+=a[0]*b[1]-b[0]*a[1];const cross=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);if(Math.abs(cross)<1e-7||sign&&Math.sign(cross)!==sign)throw Error('I quattro punti devono formare un quadrilatero convesso, in ordine.');sign=Math.sign(cross);}
 if(Math.abs(area)<1e-5)throw Error('Punti troppo vicini o allineati.');
 const a=[],b=[];points.forEach(([x,y],i)=>{const [u,v]=COURT[i];a.push([x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]);b.push(u,v);});
 for(let k=0;k<8;k++){let p=k;for(let j=k+1;j<8;j++)if(Math.abs(a[j][k])>Math.abs(a[p][k]))p=j;if(Math.abs(a[p][k])<1e-12)throw Error('Calibrazione degenere.');[a[k],a[p]]=[a[p],a[k]];[b[k],b[p]]=[b[p],b[k]];const q=a[k][k];for(let j=k;j<8;j++)a[k][j]/=q;b[k]/=q;for(let i=0;i<8;i++){if(i===k)continue;const q=a[i][k];for(let j=k;j<8;j++)a[i][j]-=q*a[k][j];b[i]-=q*b[k];}}
 return [...b,1];
}
export function project(h,[x,y]){const d=h[6]*x+h[7]*y+h[8];if(Math.abs(d)<1e-12)throw Error('Punto all’infinito.');return [(h[0]*x+h[1]*y+h[2])/d,(h[3]*x+h[4]*y+h[5])/d];}
export function validateSession(s){
 if(s?.schema!=='rallylab-project/1')throw Error('Formato progetto sconosciuto.');
 if(!Number.isFinite(s.start)||!Number.isFinite(s.end)||s.start<0||s.end<=s.start)throw Error('Intervallo video non valido.');
 if(s.calibration?.points?.length)homography(s.calibration.points);
 if(!s.source||typeof s.source!=='object')throw Error('Sorgente mancante.');
 if(!Array.isArray(s.sets))throw Error('Set mancanti.');
 const seen=new Set();for(const set of s.sets){if(!Number.isInteger(set.number)||set.number<1||set.number>5||seen.has(set.number))throw Error('Numero set non valido o duplicato.');seen.add(set.number);for(const team of ['near','far']){
 const t=set[team];if(!t||!Array.isArray(t.rotation)||t.rotation.length!==6)throw Error('Servono sei posizioni per squadra.');
 const nums=t.rotation.filter(x=>x!==null);if(nums.some(n=>!Number.isInteger(n)||n<1||n>99)||new Set(nums).size!==nums.length)throw Error('Maglie da 1 a 99, senza duplicati nella stessa squadra.');
 if(t.libero!==null&&(!Number.isInteger(t.libero)||t.libero<1||t.libero>99))throw Error('Numero libero non valido.');
 if(t.libero!==null&&nums.includes(t.libero))throw Error('La formazione indica le sei titolari: assegna il libero separatamente.');}}
 return s;
}
export function createSession(){return {schema:'rallylab-project/1',version:'0.5.0',source:{name:null,size:null,duration:null},start:0,end:1,calibration:{status:'unset',points:[],mapping:'normalized-video-to-court-floor',court:COURT},sets:[{number:1,near:{rotation:Array(6).fill(null),libero:null},far:{rotation:Array(6).fill(null),libero:null}}],analysis:{status:'not_run',models:[],reason:'Esegui il rilevamento nella vista Tracking. Questo progetto non contiene risultati di inferenza.'}};}
