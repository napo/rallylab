import test from 'node:test';
import assert from 'node:assert/strict';
import {proposeContacts,mergeContactProposals,manualContact,reviewContact,contactsToCSV} from '../web/contact-proposals.mjs';

const ball=(estimated=false)=>({points:[
 {t:0,x:.1,y:.5,estimated},{t:.1,x:.2,y:.5,estimated},{t:.2,x:.3,y:.5,estimated},
 {t:.3,x:.3,y:.4,estimated},{t:.4,x:.3,y:.3,estimated}]});
const people=[{t:.2,bbox:[.28,.45,.36,.8],team:'near',athlete_id:'near-1',jersey:7,identity_confirmed:true}];

test('observed proximity and direction change propose, never confirm',()=>{
 const rows=proposeContacts(ball(),people,{start:0,end:1});
 assert.equal(rows.length,1);assert.equal(rows[0].review_state,'proposed');
 assert.equal(rows[0].contact_status,'uncertain');assert.equal(rows[0].action,'contact');
 assert.equal(rows[0].athlete_id,'near-1');assert.match(rows[0].evidence.text,/da confermare/);
});
test('estimated ball points are not contact proof',()=>{
 assert.equal(proposeContacts(ball(true),people,{start:0,end:1}).length,0);
});
test('uncertain identity stays unassigned',()=>{
 const rows=proposeContacts(ball(),[{...people[0],identity_confirmed:false}],{start:0,end:1});
 assert.equal(rows[0].athlete_id,null);assert.equal(rows[0].team,'');assert.equal(rows[0].jersey,null);
});
test('human review confirm correct exclude manual and CSV reuse',()=>{
 const [row]=proposeContacts(ball(),people,{start:0,end:1});
 const unknownAction=reviewContact(row,{state:'confirmed'});assert.equal(unknownAction.contact_status,'confirmed');assert.equal(unknownAction.action_status,'uncertain');assert.equal(unknownAction.action,'contact');
 const confirmed=reviewContact(row,{state:'confirmed',action:'set',team:'far',jersey:4,athlete_id:null});
 assert.equal(confirmed.contact_status,'confirmed');assert.equal(confirmed.action,'set');
 const excluded=reviewContact(row,{state:'excluded'});assert.equal(excluded.contact_status,'not_touch');
 const manual=manualContact(.6,{start:0,end:1});assert.equal(manual.source,'manual');
 const merged=mergeContactProposals([confirmed,manual],[row],{start:0,end:1});
 assert.equal(merged.length,2);
 const csv=contactsToCSV([confirmed,excluded,manual]);
 assert.match(csv,/contact_status/);assert.match(csv,/"confirmed"/);assert.match(csv,/"not_touch"/);assert.match(csv,/"uncertain"/);
});
