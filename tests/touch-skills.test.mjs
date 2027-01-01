import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {proposeTouchSkills} from '../web/touch-skills.mjs';

const matrix = [9,0,0,0,22,-2,0,0,1];
const orientation = {team_a_physical_half:'y0'};
const imageY = worldY => (worldY+2)/22;
const contact = (id,t,team='',action='contact') => ({id,t,team,action,
 review_state:action==='contact'?'proposed':'confirmed',
 action_status:action==='contact'?'uncertain':'confirmed',
 contact_status:action==='contact'?'uncertain':'confirmed'});
const frame = (t,y) => ({t,people:[{bbox:[.46,imageY(y)-.08,.54,imageY(y)]}]});
const observed = (t,y) => ({t,x:.5,y:imageY(y)-.035});
const run = (contacts,{frames=[],points=[],start=0,end=20}={}) =>
 proposeTouchSkills({start,end,contacts},{matrix,orientation,frames,ball:{points}});

test('a serve from behind the end line, reception, set and attack are proposed on the original rows',()=>{
 const contacts = [contact('s',1),contact('r',1.8,'far'),contact('e',2.4,'far'),
  contact('a',2.9,'far'),contact('d',3.65,'near')];
 const before = structuredClone(contacts);
 const results = run(contacts,{frames:[frame(1,-.8)],points:[observed(1,-.8)]});
 assert.deepEqual([...results.values()].map(proposal=>proposal.actions),[['serve'],['pass'],['set'],['spike'],['dig']]);
 assert.deepEqual(contacts,before);
});

test('rapid returns at the net suggest block; a possible dig remains without a clear return',()=>{
 const contacts = [contact('a',1,'near','spike'),contact('b',1.35,'far'),contact('d',1.8,'near')];
 const geometry = {frames:[frame(1.35,9.95)],points:[observed(1.35,9.95)]};
 const result = run(contacts,geometry);
 assert.equal(result.has('a'),false);
 assert.deepEqual(result.get('b').actions,['block']);
 assert.deepEqual(result.get('d').actions,['dig']);
 assert.deepEqual(run(contacts.slice(0,2),geometry).get('b').actions,['block','dig']);
 assert.deepEqual(run(contacts,{...geometry,points:geometry.points.map(p=>({...p,estimated:true}))}).get('b').actions,['dig']);
});

test('slow observed high return offers free ball at reception; a confirmed attack stays an attack',()=>{
 const contacts = [contact('send',2,'near'),contact('f',3.5,'far')];
 const points = Array.from({length:11},(_,i)=>({t:2+i*.15,x:.5,y:.6-.1*Math.sin(Math.PI*i/10)}));
 assert.deepEqual(run(contacts,{points}).get('f').actions,['freeball','dig']);
 assert.deepEqual(run([contact('send',2,'near','spike'),contacts[1]],{points}).get('f').actions,['dig']);
 assert.deepEqual(run(contacts,{points:points.map(p=>({...p,estimated:true}))}).get('f').actions,[]);
});

test('partial rallies, a toss, missed interventions and uncertain contacts do not invent a sequence',()=>{
 const contacts = [contact('prior',1,'far','serve'),contact('first',3,'near'),
  {...contact('miss',3.2,'near','pass'),observable:'no_contact',contact_status:'not_touch'},
  {...contact('maybe',3.8,'near'),review_state:'undetermined'},contact('last',4.4,'near')];
 const result = run(contacts,{start:2,frames:[frame(3,-.8)],points:[observed(3,-.8),observed(3.2,-.8),observed(3.3,-.6)]});
 assert.deepEqual([...result.keys()],['first','last']);
 assert.deepEqual([...result.values()].map(p=>p.actions),[[],[]]);
});

test('four existing part-02 contacts are proposed independently of their reviewed labels',async()=>{
 const example = JSON.parse(await readFile(new URL('../web/examples/part02-rally-3d-extension.json',import.meta.url)));
 const contacts = example.contacts.map(row=>({...row,review_state:'proposed',action:'contact',contact_status:'uncertain',action_status:'uncertain'}));
 const result = run(contacts,{start:60,end:75});
 assert.deepEqual([...result.values()].map(p=>p.actions),[[],['set','spike'],['spike','dig'],['dig']]);
 assert.equal(run(example.contacts,{start:60,end:75}).size,0);
});
