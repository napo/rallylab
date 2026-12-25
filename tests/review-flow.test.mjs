import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewedCase} from './support/reviewed-case.mjs';
import {prepareReview,draftConflicts,pendingLibero,chooseLibero,resumeCursor,frameIssues,acknowledgeDraft} from '../web/review-flow.mjs';
import {evaluate,completeReference} from '../web/athletes.mjs';

test('draft conflict retains near-6 #24 and its human provenance; notes never rewrite references',async()=>{
 const a=await reviewedCase(),before=structuredClone(a),m=prepareReview(a),found=draftConflicts(a);
 assert.equal(found.length,3);assert.equal(found[0].draft_athlete_id,'near-1');assert.equal(found[0].chosen_athlete_id,'near-6');assert.equal(found[0].chosen_source,'human');
 assert.ok(found.every(c=>c.excluded_from_ground_truth));assert.deepEqual(a.athletes,before.athletes);assert.deepEqual(a.corrections,before.corrections);assert.equal(m.reference_reviews.length,3);
 prepareReview(a);assert.equal(m.reference_reviews.length,3);acknowledgeDraft(a,found[0].id);assert.deepEqual(a.athletes,before.athletes);assert.equal(m.reference_reviews[0].status,'needs_reference_review');assert.equal(evaluate(a).reviewed_frames,0);
});
test('libero is an explicit choice, never inferred from confirmed shirt color',async()=>{
 const a=await reviewedCase();assert.equal(a.athletes.players.filter(p=>p.is_libero).length,0);assert.equal(pendingLibero(a),'near');
 chooseLibero(a,'near','unknown');assert.equal(a.athletes.players.filter(p=>p.is_libero).length,0);assert.equal(pendingLibero(a),'far');
 const old=structuredClone(a.athletes.players);chooseLibero(a,'far','far-1',null);assert.equal(a.athletes.players.find(p=>p.id==='far-1').is_libero,true);assert.equal(a.athletes.players.find(p=>p.id==='far-1').starter_jersey,null);assert.deepEqual(a.corrections.at(-1).before,old);
});
test('legacy export resumes at unassigned T6; subsequent stable proposals do not create repeated tasks',async()=>{
 const a=await reviewedCase(),cursor=resumeCursor(a);assert.equal(cursor.frame,0);assert.equal(cursor.track,6);assert.equal(cursor.mode,'person');
 assert.deepEqual(frameIssues(a,1),[]);assert.ok(frameIssues(a,5).some(i=>i.kind==='lost'&&i.athlete_id==='near-4'));assert.ok(a.athletes.observations.filter(o=>o.frame===1).every(o=>o.source==='iou_proposal'));
});
test('even a complete flag cannot promote manual_visual_draft to verified metrics',async()=>{
 const a=await reviewedCase(),ref=a.athletes.references[0];for(const l of ref.labels)if(l.visibility==='unreviewed'){l.visibility='out_of_frame';l.bbox=null;}
 assert.throws(()=>completeReference(a,0),/bozza/i);ref.complete=true;assert.equal(evaluate(a).reviewed_frames,0);assert.equal(evaluate(a).precision,null);
});
