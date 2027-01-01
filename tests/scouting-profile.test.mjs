import test from 'node:test';
import assert from 'node:assert/strict';
import {SCOUTING_PROFILE,evaluationInfo,evaluationOptions,ZONE_SEMANTICS,zoneAllowed,contextWindow,rallyRows,dvwTeamCode} from '../web/scouting-profile.mjs';
import {reviewContact,contactsToCSV,contactsToDVW} from '../web/contact-proposals.mjs';
import {enrichContacts,proposeEvaluation} from '../web/touch-direction.mjs';
import {parseDataVolleyFile} from '../web/vendor/openvolleyscout/parser.mjs';

const base={id:'x',t:70,start:69.75,end:70.25,team:'near',athlete_id:null,jersey:null,
 action:'contact',action_status:'uncertain',contact_status:'uncertain',review_state:'proposed',
 source:'manual',score:null,evidence:{text:'Momento da verificare nel video.'}};
const meta={source:'test',sourceStart:0,sourceEnd:75,duration:75,hasAudio:false};

test('named standard profile with Italian evaluation descriptions (manual pp.54-56)',()=>{
 assert.equal(SCOUTING_PROFILE.id,'datavolley-standard-4.03.13');
 assert.equal(evaluationInfo('pass','#').label,'Perfetta');
 assert.match(evaluationInfo('pass','+').description,/dentro i 3 metri/);
 assert.match(evaluationInfo('set','#').description,/senza muro o con muro a 1/);
 assert.equal(evaluationInfo('spike','!').label,'Copertura');
 assert.equal(evaluationOptions('serve').length,6);
});

test('context window default 3+3, independently editable, beyond rally, video-clamped',()=>{
 assert.deepEqual(contextWindow(70),{start:67,end:73,before:3,after:3});
 assert.deepEqual(contextWindow(61,{before:5,after:1,duration:75}),{start:56,end:62,before:5,after:1});
 assert.deepEqual(contextWindow(1,{before:3,after:3,duration:10}),{start:0,end:4,before:3,after:3});
 assert.equal(contextWindow(74,{before:3,after:3,duration:75}).end,75);
});

test('reception error without contact: no fabricated touch, athlete may stay unknown',()=>{
 const row=reviewContact(base,{state:'confirmed',observable:'no_contact',action:'pass',
  team:'near',jersey:null,evaluation:'=',start_zone:'6',end_zone:'6'});
 assert.equal(row.contact_status,'not_touch');
 assert.equal(row.observable,'no_contact');
 assert.equal(row.jersey,null);
 assert.equal(row.evaluation_status,'confirmed');
 const dvw=contactsToDVW([row],meta,{homeHalf:'near',setNumber:1,rally:{start:60,end:75}});
 const parsed=parseDataVolleyFile(dvw.text);
 assert.equal(parsed.actions.length,1);
 assert.equal(parsed.actions[0].skill,'receive');
 assert.equal(parsed.actions[0].evaluation,'=');
 assert.match(dvw.text,/\*\$\$R~=/);
 assert.match(contactsToCSV([row],{rally:{start:60,end:75}}),/no_contact/);
 // proposal for a declared missed intervention, still not auto-confirmed
 const unrated=reviewContact(base,{state:'confirmed',observable:'no_contact',action:'pass',team:'near',jersey:null,evaluation:''});
 assert.equal(unrated.evaluation_status,'unknown');
 assert.equal(proposeEvaluation(unrated,{chain:[]}).value,'=');
});

test('contact confirmed is not evaluation confirmed; no vote required',()=>{
 const row=reviewContact(base,{state:'confirmed',observable:'contact',action:'dig',team:'far',jersey:null,evaluation:''});
 assert.equal(row.contact_status,'confirmed');
 assert.equal(row.evaluation,'');
 assert.equal(row.evaluation_status,'unknown');
});

test('zone semantics per skill: reception start is serve origin, serve start is back zones',()=>{
 assert.match(ZONE_SEMANTICS.pass.start.description,/da cui proviene la battuta/);
 assert.equal(zoneAllowed('pass','start',6),true);
 assert.equal(zoneAllowed('pass','start',3),false);
 assert.equal(zoneAllowed('serve','start',4),false);
 assert.equal(zoneAllowed('block','end',3),true);
 assert.equal(zoneAllowed('block','end',6),false);
 assert.throws(()=>reviewContact(base,{state:'confirmed',action:'serve',team:'near',evaluation:'',start_zone:'4'}),
  /Zona di partenza battuta/);
});

test('rally interval filter: 6.60 s row out of 60-75 table/counts/CSV/DVW/chains, kept in project rows',()=>{
 const outside={...base,id:'old',t:6.6,start:6.35,end:6.85,action:'spike',team:'near',
  review_state:'confirmed',contact_status:'confirmed',action_status:'confirmed',observable:'contact',
  evaluation:'#',evaluation_status:'confirmed'};
 const inside={...base,id:'in',t:70.5,start:70.25,end:70.75,action:'pass',team:'far',review_state:'confirmed',
  contact_status:'confirmed',action_status:'confirmed',observable:'contact',evaluation:'',evaluation_status:'unknown'};
 const rally={start:60,end:75};
 assert.deepEqual(rallyRows([outside,inside],rally).map(r=>r.id),['in']);
 const csv=contactsToCSV([outside,inside],{rally});
 assert.doesNotMatch(csv,/6\.6/);assert.match(csv,/70\.5/);
 const dvw=contactsToDVW([outside,inside],meta,{homeHalf:'far',setNumber:2,rally});
 const parsed=parseDataVolleyFile(dvw.text);
 assert.equal(parsed.actions.length,1);
 assert.equal(Number(parsed.actions[0].videoTime),70.5);
 // home/away separate from A/B: far is home here, so '*' despite team far
 assert.equal(dvwTeamCode('far','far'),'*');assert.equal(dvwTeamCode('near','far'),'a');
 assert.match(dvw.text,/\*\$\$R~~/); // unknown evaluation stays ~, not invented
 assert.ok(dvw.diagnostics.some(d=>d.code==='unknown_evaluation'));
 // chain: outside confirmed row untouched and cannot support inside vote
 const enriched=enrichContacts([outside,inside],null,null,{rally,outcome:{status:'confirmed',winner:'far'}});
 assert.equal(enriched.find(r=>r.id==='old'),outside);
});

test('non-exportable events are signalled and stay in CSV/JSON rows',()=>{
 const unknownTeam={...base,id:'u',action:'spike',team:'',review_state:'confirmed',
  contact_status:'confirmed',action_status:'confirmed',observable:'contact',evaluation:'#',evaluation_status:'confirmed'};
 const ok={...base,id:'ok',t:71,start:70.75,end:71.25,action:'dig',team:'near',review_state:'confirmed',
  contact_status:'confirmed',action_status:'confirmed',observable:'contact',evaluation:'+',evaluation_status:'confirmed'};
 const dvw=contactsToDVW([unknownTeam,ok],meta,{homeHalf:'near',setNumber:1,rally:{start:60,end:75}});
 assert.equal(parseDataVolleyFile(dvw.text).actions.length,1);
 assert.deepEqual(dvw.manifest.excluded.map(e=>e.reason),['unknown_team']);
 assert.match(contactsToCSV([unknownTeam,ok],{rally:{start:60,end:75}}),/"u"/);
});

test('serve mirror complete from confirmed reception (manual p.54)',()=>{
 const mk=(action,ev)=>({...base,action,team:action==='serve'?'far':'near',review_state:'confirmed',
  contact_status:'confirmed',action_status:'confirmed',observable:'contact',evaluation:ev,evaluation_status:'confirmed'});
 assert.equal(proposeEvaluation(mk('serve',''),{chain:[mk('pass','=')]}).value,'#');
 assert.equal(proposeEvaluation(mk('serve',''),{chain:[mk('pass','/')]}).value,'/');
 assert.equal(proposeEvaluation(mk('serve',''),{chain:[mk('pass','+')]}).value,'-');
 assert.equal(proposeEvaluation(mk('serve',''),{chain:[mk('pass','#')]}).value,'-');
});

test('export -> independent re-read comparison of events',()=>{
 const rows=[
  {...base,id:'a',t:65,start:64.75,end:65.25,action:'serve',team:'near',jersey:5,review_state:'confirmed',contact_status:'confirmed',action_status:'confirmed',observable:'contact',evaluation:'+',evaluation_status:'confirmed',start_zone:'6',end_zone:'6'},
  {...base,id:'b',t:66,start:65.75,end:66.25,action:'pass',team:'far',jersey:null,review_state:'confirmed',contact_status:'confirmed',action_status:'confirmed',observable:'contact',evaluation:'-',evaluation_status:'confirmed'}];
 // start/end zones travel via confirmed schematic direction in contacts;
 // here serve zones are plain fields, so DVW keeps them unknown unless
 // schematic-confirmed: assert events/skills/evaluations/times instead.
 const dvw=contactsToDVW(rows,meta,{homeHalf:'near',setNumber:3,rally:{start:60,end:75}});
 const parsed=parseDataVolleyFile(dvw.text);
 assert.deepEqual(parsed.actions.map(a=>[a.skill,a.evaluation,Number(a.videoTime)]),
  [['serve','+',65],['receive','-',66]]);
 assert.equal(parsed.actions[0].playerNumber,5);
 assert.equal(parsed.actions[1].unknownPlayer,true);
});
