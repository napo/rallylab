// SPDX-License-Identifier: AGPL-3.0-or-later
import test from 'node:test';
import assert from 'node:assert/strict';
import {seedEvidence,validateEvidence,countConfirmed,toCSV,reviewMoments} from '../web/evidence.mjs';
import {exportEvidenceToDVW} from '../web/dvw-export.mjs';
import {parseDataVolleyFile} from '../web/vendor/openvolleyscout/parser.mjs';
import {EVENTS,META} from '../web/data.mjs';
const config={homeHalf:'near',setNumber:2,generatedAt:Date.UTC(2026,11,19,12)};
function touch(overrides={}){return{id:'t1',t:4.48,start:4.3,end:4.65,team:'near',jersey:null,action:'set',action_status:'confirmed',contact_status:'confirmed',outcome:'',evaluation:'',start_zone:'',end_zone:'',visual_evidence:'Synthetic test: visible ball-hand contact.',audio_clue:'Traccia audio assente',review_reason:'Synthetic fixture, not a match observation.',model_ref:'N2',...overrides}}

test('Visible gestures are not automatically confirmed contacts; non-contact moments stay separate',()=>{
 const rows=seedEvidence(EVENTS,META);assert.equal(countConfirmed(rows).total,0);assert.equal(rows.filter(r=>r.contact_status==='not_touch').length,2);assert(rows.every(r=>r.jersey===null));assert.equal(reviewMoments(rows).length,3);assert.equal(rows.find(r=>r.action==='block').contact_status,'uncertain');
});
test('Actual OVS serializer -> actual OVS parser keeps an unknown player, unknown grade and original video seconds',()=>{
 const out=exportEvidenceToDVW([touch()],META,config);const parsed=parseDataVolleyFile(out.text);
 assert.equal(parsed.actions.length,1);const a=parsed.actions[0];assert.equal(a.skill,'set');assert.equal(a.unknownPlayer,true);assert.equal(a.playerNumber,undefined);assert.equal(a.evaluation,undefined);assert.equal(a.setNumber,2);assert.equal(Number(a.videoTime),136.48);assert.equal(a.customCode,'RL000001');assert.equal(a.time,undefined);assert.equal(parsed.players.length,0);assert.equal(parsed.scoutRows.filter(r=>r.type==='point').length,0);
 const row=out.text.split('[3SCOUT]\r\n')[1].split('\r\n')[0];assert.equal(row.split(';').length,27);assert(!out.text.replaceAll('\r\n','').includes('\n'));assert.equal(out.manifest.rows[0].id,'t1');
});
test('Uncertain contact, uncertain action, context and unknown team are excluded; nothing is synthesized',()=>{
 const rows=[touch(),touch({id:'uncertain',contact_status:'uncertain'}),touch({id:'action',action_status:'uncertain'}),touch({id:'floor',action:'ground',contact_status:'not_touch'}),touch({id:'team',team:''})];
 const out=exportEvidenceToDVW(rows,META,config);assert.equal(parseDataVolleyFile(out.text).actions.length,1);assert.equal(out.manifest.excluded.length,4);assert(out.diagnostics.some(d=>d.code==='unknown_team'));
});
test('Mid-rally reception is exported without inventing a preceding serve; downstream inference is disclosed',()=>{
 const out=exportEvidenceToDVW([touch({action:'pass',evaluation:'#'})],META,config);const parsed=parseDataVolleyFile(out.text);assert.deepEqual(parsed.actions.map(a=>a.skill),['receive']);assert(out.diagnostics.some(d=>d.code==='downstream_inference'));
});
test('A confirmed readable jersey is preserved; 3D IDs never become shirt numbers',()=>{
 const out=exportEvidenceToDVW([touch({id:'a',jersey:14}),touch({id:'b',team:'far',jersey:null,action:'cover',t:6.42,start:6.2,end:6.7})],META,config);const parsed=parseDataVolleyFile(out.text);assert.deepEqual(parsed.players.map(p=>p.jerseyNumber),[14]);assert.equal(parsed.actions[0].playerNumber,14);assert.equal(parsed.actions[1].unknownPlayer,true);assert.equal(parsed.actions[1].dataVolleySkill,'D');assert.equal(parsed.actions[1].skillSubtypeCode,'C');
});
test('No neutral grade, wall clock, zone, score or lineup is invented',()=>{
 const out=exportEvidenceToDVW([touch()],META,config);const p=parseDataVolleyFile(out.text);const a=p.actions[0];assert.equal(a.evaluation,undefined);assert.equal(a.startZone,undefined);assert.equal(a.endZone,undefined);assert.deepEqual(a.lineup.home,[]);assert.deepEqual(a.lineup.away,[]);assert(p.sets.every(s=>!s.score));assert(!out.text.includes('0-0'));assert.equal(p.metadata.date,undefined);
});
test('CSV preserves all rows, unknown jersey and quoted textual evidence',()=>{
 const rows=[touch({jersey:null,visual_evidence:'Palla, braccia "vicine"\nContatto?'}),touch({id:'u',contact_status:'uncertain'})];const csv=toCSV(rows,META);assert(csv.startsWith('\uFEFFid,'));assert(csv.includes('"Palla, braccia ""vicine""\nContatto?"'));assert(csv.includes('"near","","set"'));assert(csv.includes('"uncertain"'));assert(csv.includes('"136.48"'));
});
test('Audio alone, out-of-range times and invented shirt numbers cannot become a confirmed contact',()=>{
 assert.throws(()=>validateEvidence([touch({visual_evidence:'',audio_clue:'colpo'})],{...META,hasAudio:true}));assert.throws(()=>validateEvidence([touch({audio_clue:'colpo'})],META));assert.throws(()=>validateEvidence([touch({jersey:0})],META));assert.throws(()=>validateEvidence([touch({jersey:1.5})],META));assert.throws(()=>validateEvidence([touch({t:-1})],META));assert.throws(()=>validateEvidence([touch({start:5})],META));
});
test('Home/away mapping and actual set are explicit requirements, not camera assumptions',()=>{
 assert.throws(()=>exportEvidenceToDVW([touch()],META,{}),/Casa/);assert.throws(()=>exportEvidenceToDVW([touch()],META,{homeHalf:'near'}),/set/);assert.throws(()=>exportEvidenceToDVW([touch({contact_status:'uncertain'})],META,config),/confermati/);
});
