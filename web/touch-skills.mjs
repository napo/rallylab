// CPU-only rally context for existing touch candidates. See also kairsato's
// Volleyball-Analytics, crates/events/src/touch.rs (side, order, net, timing).
// Suggestions are computed views: they never change a contact or its rating.
import {project} from './project.mjs';
import {SKILLS} from './evidence.mjs';
import {inRally} from './scouting-profile.mjs';

const MAX_FLIGHT = 2.5;
const halfAt = y => y < 8.7 ? 'y0' : y > 9.3 ? 'y18' : null;

function courtPoint(matrix, image) {
 if (!matrix) return null;
 try {
  const [x,y] = project(matrix,image);
  return x >= -3 && x <= 12 && y >= -3 && y <= 21 ? [x,y] : null;
 } catch { return null; }
}

function contactLocation(row, observed, frames, matrix, teamAHalf) {
 let ball = null;
 for (const point of observed) {
  const dt = Math.abs(point.t-row.t);
  if (dt <= .15 && (!ball || dt < Math.abs(ball.t-row.t))) ball = point;
 }
 const nearby = [];
 if (ball && matrix) for (const frame of frames) {
  const dt = Math.abs(frame.t-row.t);
  if (dt > .28) continue;
  for (const person of frame.people) {
   if (!Array.isArray(person.bbox)) continue;
   const [l,t,r,b] = person.bbox;
   const distance = Math.hypot(Math.max(l-ball.x,0,ball.x-r),Math.max(t-ball.y,0,ball.y-b));
   if (distance > .065) continue;
   const position = courtPoint(matrix,[(l+r)/2,b]);
   if (position) nearby.push({position,rank:distance+.12*dt,excluded:person.non_player===true});
  }
 }
 nearby.sort((a,b)=>a.rank-b.rank);
 const best = nearby[0];
 const team = ['near','far'].includes(row.team) ? row.team : null;
 const teamHalf = team && teamAHalf ? (team==='near' ? teamAHalf : teamAHalf==='y0' ? 'y18' : 'y0') : null;
 // Overlapping detections on the same side are fine for side inference.
 // A similarly close candidate across the net or marked non-player is not.
 const bestHalf = best ? halfAt(best.position[1]) : null;
 const ambiguous = best && nearby.some(other=>other.rank<=best.rank+.015 &&
  (other.excluded || halfAt(other.position[1])!==bestHalf));
 const position = best && !ambiguous && !(teamHalf && bestHalf && bestHalf!==teamHalf) ? best.position : null;
 return {team,half:(position && halfAt(position[1])) || teamHalf,position};
}

function sameSide(a,b) {
 if (!a || !b) return null;
 if (a.team && b.team) return a.team===b.team;
 return a.half && b.half ? a.half===b.half : null;
}

function softArc(points,from,to) {
 if (to-from < 1.15 || points.length < 5) return false;
 const first = points[0], last = points.at(-1);
 if (first.t-from > .22 || to-last.t > .22 || points.some((p,i)=>i>0 && p.t-points[i-1].t>.25)) return false;
 return points.some(p=>{
  const fraction = (p.t-first.t)/(last.t-first.t);
  return fraction>.2 && fraction<.8 && first.y+(last.y-first.y)*fraction-p.y>.025;
 });
}

function fromServiceZone(current, next, observed, matrix) {
 const p = current.position;
 if (!p || p[0]<-.25 || p[0]>9.25 || (p[1]>=-.2 && p[1]<=18.2)) return false;
 if (sameSide(current,next)===false) return true;
 // Allow a serve without a following contact if the observed ball travels
 // into court. A toss above a server's head is not sufficient evidence.
 const inward = observed.filter(q=>q.t>=current.row.t+.08 && q.t<=current.row.t+.65)
  .map(q=>courtPoint(matrix,[q.x,q.y]));
 return inward.filter(q=>q && q[0]>=0 && q[0]<=9 && (p[1]<0 ? q[1]>2 && q[1]<=18 : q[1]>=0 && q[1]<16)).length>=2;
}

const suggest = (actions,reason) => ({actions,reason});

function classify(current,previous,next,first,observed,matrix) {
 const samePrevious = sameSide(current,previous);
 const sameNext = sameSide(current,next);
 const nearNet = current.position && Math.abs(current.position[1]-9)<=1.5;
 if (first && fromServiceZone(current,next,observed,matrix)) {
  return suggest(['serve'],'Primo momento da fondo campo, con palla diretta verso il gioco.');
 }
 if (samePrevious===false && previous.action==='serve') {
  return suggest(['pass'],'Primo contatto dall’altro lato dopo una possibile battuta.');
 }
 if (samePrevious===false && previous.action==='block') {
  return suggest(['dig'],'Ripresa della palla dopo un possibile muro avversario. Verifica la copertura.');
 }
 if (samePrevious===false && (previous.action==='spike' || previous.crossed)) {
  if (previous.soft && previous.confirmedAction!=='spike') {
   return suggest(['freeball','dig'],'Arrivo dall’altro campo con traiettoria lunga e alta. Distingui una palla facile da un attacco.');
  }
  const quick = current.row.t-previous.row.t<=.5;
  if (nearNet && quick) {
   const returned = sameNext===false && next.row.t-current.row.t<=.65;
   return returned
    ? suggest(['block'],'Contatto rapido a rete dopo un attacco o rinvio, seguito da un ritorno immediato. Verifica il tocco sulle mani.')
    : suggest(['block','dig'],'Contatto rapido vicino alla rete dopo un attacco o rinvio: verifica se è muro o difesa.');
  }
  if (previous.action!=='spike' && sameNext===false) {
   return suggest(['spike','dig'],'La palla torna all’altro lato con un solo contatto candidato. Verifica se è un attacco diretto o una difesa che rimbalza oltre rete.');
  }
  if (previous.action==='spike' || !previous.first) {
   return suggest(['dig'],'Contatto dall’altro lato dopo un attacco o rinvio avversario.');
  }
 }
 if (samePrevious===true && previous.action==='block') {
  return suggest(['dig'],'Primo tocco della squadra dopo il proprio possibile muro, che non conta tra i tre.');
 }
 if (samePrevious===true && sameNext===false) {
  if (current.count>=3 && !current.soft) {
   return suggest(['spike'],'Terzo tocco consecutivo, seguito da un contatto avversario. Verifica se la palla è attaccata o solo rimessa in gioco.');
  }
  const choices = current.soft || next.row.t-current.row.t>=1.15 ? ['set','spike'] : ['spike','set'];
  return current.soft
   ? suggest(choices,'La palla passa nell’altro campo con un arco lento. Verifica attacco, alzata oltre rete o semplice rinvio.')
   : suggest(choices,'Il tocco precede un contatto avversario. Verifica se è un attacco, anche di seconda, o un’alzata oltre rete.');
 }
 if (samePrevious===true && sameNext===true && current.count===2) {
  return suggest(['set'],'Secondo contatto consecutivo con un altro tocco sullo stesso lato.');
 }
 if (samePrevious===true && current.count===3 && sameNext!==true) {
  return suggest(['spike'],'Terzo tocco consecutivo della squadra. Verifica se la palla è attaccata o solo rimessa in gioco.');
 }
 return suggest([],first ? 'L’inizio dello scambio non è identificabile da questo momento.'
  : 'La sequenza o il lato del contatto non danno indizi sufficienti.');
}

function neighbouringContact(current, neighbour) {
 return neighbour && neighbour.row.review_state!=='undetermined' &&
  Math.abs(current.row.t-neighbour.row.t)<=MAX_FLIGHT ? neighbour : null;
}

export function proposeTouchSkills(rally, {ball,frames=[],matrix=null,orientation=null}={}) {
 const observed = (ball?.points??[]).filter(p=>inRally(p,rally) && !p.estimated && !p.net_touch).sort((a,b)=>a.t-b.t);
 const scopedFrames = frames.filter(f=>f.t>=rally.start-.28 && f.t<=rally.end+.28);
 const contacts = (rally.contacts??[]).filter(row=>inRally(row,rally) && row.review_state!=='excluded' &&
  row.contact_status!=='not_touch' && row.observable!=='no_contact')
  .sort((a,b)=>a.t-b.t);
 const teamAHalf = ['y0','y18'].includes(orientation?.team_a_physical_half) ? orientation.team_a_physical_half : null;
 const contextual = contacts.map(row=>({row,...contactLocation(row,observed,scopedFrames,matrix,teamAHalf),
  confirmedAction:row.review_state==='confirmed' && row.action_status==='confirmed' && SKILLS[row.action] ? row.action : null}));
 const proposals = new Map();
 for (const [i,current] of contextual.entries()) {
  if (current.row.review_state==='undetermined') continue;
  const previous = neighbouringContact(current,contextual[i-1]);
  const next = neighbouringContact(current,contextual[i+1]);
  current.first = i===0;
  const samePrevious = sameSide(current,previous);
  current.count = samePrevious===true && previous.action!=='block' ? previous.count+1 : 1;
  current.crossed = sameSide(current,next)===false;
  current.soft = current.crossed && softArc(observed.filter(p=>p.t>=current.row.t&&p.t<=next.row.t),current.row.t,next.row.t);
  const proposal = current.confirmedAction ? null : classify(current,previous,next,current.first,observed,matrix);
  current.action = current.confirmedAction ?? (proposal.actions.length===1 ? proposal.actions[0] : null);
  if (proposal) proposals.set(current.row.id,proposal);
 }
 return proposals;
}
