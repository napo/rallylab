export const META={...DATA.metadata,ballFlights:DATA.ballFlights};
export const SEGMENTS=DATA.segments;
export const PLAYERS=DATA.players;
export const TRACKS=DATA.tracks;
export const EVENTS=DATA.events;
export const BALL_NODES=DATA.ballNodes;
export const BALL_IMAGES=DATA.ballImages;
export const LABELS={observed:'Osservato',estimated:'Stimato',uncertain:'Incerto'};
export function inPilot(t){return Number.isFinite(t)&&DATA.coverage.some(([a,b])=>t>=a&&t<=b);}
export function sampleTrack(track,t){if(!inPilot(t)||!track?.length||t<track[0][0]||t>track.at(-1)[0])return null;let lo=0,hi=track.length-1;while(lo+1<hi){const m=(lo+hi)>>1;if(track[m][0]<=t)lo=m;else hi=m}const a=track[lo],b=track[hi],dt=b[0]-a[0];if(dt>DATA.metadata.maxPlayerGap)return null;const u=dt?Math.max(0,Math.min(1,(t-a[0])/dt)):0;return{x:a[1]+u*(b[1]-a[1]),z:a[2]+u*(b[2]-a[2]),vx:dt?(b[1]-a[1])/dt:0,vz:dt?(b[2]-a[2])/dt:0};}
export function ballAt(t){if(!inPilot(t))return null;const f=DATA.ballFlights.find(f=>t>=f.t0&&t<=f.t1);if(!f)return null;const dt=t-f.t0,g=9.81,p=f.p0.map((v,i)=>v+f.v0[i]*dt-(i===1?.5*g*dt*dt:0)),v=f.v0.map((v,i)=>v-(i===1?g*dt:0));return{p,v,speed:Math.hypot(...v)*3.6,status:'estimated',segment:DATA.ballFlights.indexOf(f)};}
export function eventAt(t){return EVENTS.filter(e=>e.t<=t+.04).at(-1)||null;}
