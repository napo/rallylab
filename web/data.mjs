// Coordinates are authored estimates in metres, NOT automatic player tracking.
// Local time 0 = source video 02:12. Sampled image evidence is separate.
export const META={source:'compresso.mp4',sourceStart:132,sourceEnd:1694,duration:1562,sourceFPS:60,previewFPS:30,hasAudio:false,reconstructed:[0,8.5],gravity:9.81,netHeight:2.24,netHeightStatus:'assumed',calibration:'unvalidated',identityStatus:'provisional'};
export const SEGMENTS=[{start:0,end:308.333333,file:'media/part-00.mp4'},{start:308.333333,end:608.333333,file:'media/part-01.mp4'},{start:608.333333,end:908.333333,file:'media/part-02.mp4'},{start:908.333333,end:1208.333333,file:'media/part-03.mp4'},{start:1208.333333,end:1508.333333,file:'media/part-04.mp4'},{start:1508.333333,end:1562,file:'media/part-05.mp4'}];
// N = camera-near half; F = far half. These are analysis IDs, not shirt numbers.
export const PLAYERS=[
{id:'N1',team:'near',role:'Attaccante sul lato sinistro',number:null,color:'#243b66'},
{id:'N2',team:'near',role:'Alzata nel primo scambio',number:null,color:'#243b66'},
{id:'N3',team:'near',role:'Prima linea destra',number:null,color:'#243b66'},
{id:'N4',team:'near',role:'Ricezione sul lato destro',number:null,color:'#243b66'},
{id:'N5',team:'near',role:'Maglia chiara / libero probabile',number:null,color:'#eeeeef',libero:true},
{id:'N6',team:'near',role:'Ultimo tentativo di recupero',number:null,numberCandidate:'66 o 68; lettura non confermata',color:'#243b66'},
{id:'F1',team:'far',role:'Muro sinistro',number:null,color:'#412633'},
{id:'F2',team:'far',role:'Muro centrale',number:null,color:'#412633'},
{id:'F3',team:'far',role:'Prima linea destra',number:null,color:'#412633'},
{id:'F4',team:'far',role:'Seconda linea',number:null,color:'#412633'},
{id:'F5',team:'far',role:'Maglia verde / libero probabile',number:null,color:'#315f4c',libero:true},
{id:'F6',team:'far',role:'Battuta iniziale probabile',number:null,color:'#412633'}];
// Hand-authored floor positions guided by sampled footage; identities can be ambiguous.
// Keys: [time, x, z]. No observations exist beyond the pilot window.
// N6 estimated support positions revised to avoid a physically impossible overlap
// with N4 at 6.5 s. This is a geometric correction, not new video evidence.
export const TRACKS={
N1:[[0,-3.3,1.3],[1.3,-3.2,1.5],[2.5,-3.7,3.8],[3.5,-4,4],[4.4,-3.9,3.3],[5,-3.5,2.1],[5.8,-3.1,.5],[6.1,-3.1,.6],[6.5,-3,1.1],[7.4,-2.8,1.3],[8.5,-2.8,1.3]],
N2:[[0,1.1,.7],[1.3,1.2,.9],[2.5,1.8,1],[3.5,2,.8],[4.4,1.9,.55],[5,1.7,.7],[5.8,.8,1],[6.5,0,1.5],[7.4,.2,1.5],[8.5,.4,1.5]],
N3:[[0,3.6,.9],[1.3,3.5,.8],[2.5,3.7,.8],[3.5,3.2,1.5],[4.4,3.5,1.2],[5.8,3.2,1],[6.5,2.9,1.8],[7.4,3,2],[8.5,3,2]],
N4:[[0,2.8,5.7],[1.3,2.9,5.4],[2.45,2.9,5.2],[3.5,2.3,4.7],[4.4,2.6,4.2],[5.8,2.1,3.7],[6.5,1.8,3.8],[7.4,2,4.2],[8.5,2,4.2]],
N5:[[0,.1,4.7],[1.3,.3,4.4],[2.5,.6,4.9],[3.5,1.6,5],[4.4,1.9,5.2],[5,1.2,3.4],[5.8,-.4,2.7],[6.3,-1.7,1.6],[6.5,-1.8,1.5],[7.4,-1.8,1.8],[8.5,-1.8,1.8]],
N6:[[0,-2,5.4],[1.3,-2,5.3],[2.5,-1.6,4.8],[3.5,-1,4.5],[4.4,3.6,6.6],[5.8,3.7,6],[6.5,3.2,5.6],[7,1.2,4.2],[7.4,.4,4.7],[7.8,.1,4.9],[8.5,.1,4.9]],
F1:[[0,-2.7,-.7],[2.5,-2.5,-.7],[4.4,-2.4,-.7],[5,-3,-.6],[5.8,-3.2,-.4],[6.1,-3.2,-.4],[6.5,-3,-.7],[7.4,-2.9,-1],[8.5,-2.7,-1.3]],
F2:[[0,.2,-.6],[2.5,.1,-.6],[4.4,-.3,-.6],[5,-1.3,-.5],[5.8,-2.5,-.4],[6.1,-2.5,-.4],[6.5,-2.4,-.8],[7.4,-2,-1.3],[8.5,-1.8,-1.3]],
F3:[[0,2.8,-.9],[2.5,2.4,-.9],[4.4,2.1,-1.4],[5.8,1.4,-1.9],[6.5,1.3,-1.6],[7.4,.8,-1.8],[8.5,0,-1.8]],
F4:[[0,2.5,-5.7],[2.5,2.3,-4.8],[4.4,1.9,-4.8],[5.8,1.5,-4.4],[6.5,1.4,-4.5],[7.4,1,-3.7],[8.5,.8,-2.5]],
F5:[[0,-2.8,-5.4],[2.5,-2.5,-4.6],[4.4,-3.1,-4.4],[5.8,-3.3,-3.2],[6.5,-3.1,-3.5],[7.4,-2.8,-3.2],[8.5,-2.3,-2.2]],
F6:[[0,-3,-9.6],[1.25,-3,-9.4],[2.5,-2,-6.5],[4.4,-1,-5.8],[5.8,-.8,-4.8],[6.5,-.9,-4.6],[7.4,-1,-4],[8.5,-1.3,-2.5]]};
export const EVENTS=[
{t:1.25,title:'Battuta',type:'serve',player:'F6',status:'estimated',window:[1,1.6],detail:'Inizio dell’azione della squadra lontana. Istante di contatto stimato dalle immagini; il servizio non è risolto fotogramma per fotogramma.'},
{t:2.45,title:'Ricezione',type:'pass',player:'N4',status:'estimated',window:[2.2,2.7],detail:'La palla viene indirizzata in alto dal lato destro del campo vicino. Atleta e istante sono associazioni provvisorie.'},
{t:4.48,title:'Alzata in salto',type:'set',player:'N2',status:'observed',window:[4.3,4.65],detail:'Alle 02:16.5 è visibile un’alzata a due mani vicino alla rete. L’istante esatto del contatto resta stimato.'},
{t:5.82,title:'Attacco da sinistra',type:'spike',player:'N1',status:'observed',window:[5.65,5.98],detail:'Rincorsa e attacco in salto sul lato sinistro. La posa 3D è procedurale, non una misura degli arti.'},
{t:5.98,title:'Muro / deviazione',type:'block',player:'F1',status:'estimated',window:[5.8,6.2],detail:'Due giocatrici a muro sono visibili. Il ritorno della palla suggerisce una deviazione; mani, numero di tocchi e responsabilità non sono distinguibili con certezza.'},
{t:6.42,title:'Copertura probabile',type:'dig',player:'N5',status:'uncertain',window:[6.2,6.7],detail:'Azione bassa vicino all’attaccante. La palla risale, ma il contatto è parzialmente coperto. ID e traiettoria sono ipotesi modificabili.'},
{t:7.38,title:'Palla a terra',type:'ground',player:null,status:'observed',window:[7.25,7.45],detail:'Alle 02:19.4 la palla è a terra nel campo vicino. Il tuffo dell’ultima difendente arriva dopo il rimbalzo. Tempi e coordinate 3D sono stimati.'},
{t:8.4,title:'Punto alla squadra lontana',type:'point',player:null,status:'estimated',window:[8,9],detail:'Esito dedotto dalla palla a terra e dalla reazione delle squadre. Non è stato letto un aggiornamento affidabile del tabellone.'}
];
export const BALL_NODES=[
{t:1.25,p:[-3,2.15,-9.4],type:'serve'},
{t:2.45,p:[2.9,1.0,5.2],type:'pass'},
{t:4.48,p:[1.9,2.65,.55],type:'set'},
{t:5.82,p:[-3.1,2.95,.45],type:'spike'},
{t:5.98,p:[-3.1,2.88,-.08],type:'block'},
{t:6.42,p:[-1.8,.65,1.5],type:'dig'},
{t:7.38,p:[-.2,.105,4.65],type:'ground'},
// Ground rebound selected to be consistent with visible rebound, no invented player touch.
{t:8.5,p:[4.8,.105,6.4],type:'ground'}];
export const BALL_IMAGES=[
[2,652,234],[3,862,130],[3.5,811,91],[4,777,202],[4.5,723,245],[5,620,136],[5.5,528,187],[5.8,491,273],[5.967,504,282],[6.467,524,315],[6.633,558,290],[7,626,314],[7.4,714,446],[7.567,751,392],[7.733,792,358],[8,868,355],[8.5,1010,457]
].map(([t,x,y])=>({t,x,y,status:'observed',note:'Centro palla individuato manualmente su un fotogramma; precisione pixel non validata.'}));
export const LABELS={observed:'Osservato',estimated:'Stimato',uncertain:'Incerto'};
export function inPilot(t){return Number.isFinite(t)&&t>=0&&t<=8.5;}
export function sampleTrack(track,t){if(!inPilot(t)||!track?.length)return null;let i=0;while(i<track.length-2&&track[i+1][0]<t)i++;const a=track[i],b=track[Math.min(i+1,track.length-1)];const u=Math.max(0,Math.min(1,(t-a[0])/(b[0]-a[0]||1)));return {x:a[1]+(b[1]-a[1])*u,z:a[2]+(b[2]-a[2])*u,vx:(b[1]-a[1])/(b[0]-a[0]||1),vz:(b[2]-a[2])/(b[0]-a[0]||1)};}
export function ballAt(t,nodes=BALL_NODES){if(!inPilot(t)||t<nodes[0].t||t>nodes.at(-1).t)return null;let i=0;while(i<nodes.length-2&&nodes[i+1].t<t)i++;const a=nodes[i],b=nodes[i+1],T=b.t-a.t,u=(t-a.t)/T;const vx=(b.p[0]-a.p[0])/T,vz=(b.p[2]-a.p[2])/T,vy0=(b.p[1]-a.p[1])/T+META.gravity*T/2;const vy=vy0-META.gravity*(t-a.t);return {p:[a.p[0]+u*(b.p[0]-a.p[0]),a.p[1]+vy0*(t-a.t)-META.gravity*(t-a.t)**2/2,a.p[2]+u*(b.p[2]-a.p[2])],v:[vx,vy,vz],speed:Math.hypot(vx,vy,vz)*3.6,status:'estimated',segment:i};}
export function eventAt(t){return EVENTS.filter(e=>e.t<=t+.04).at(-1)||null;}
