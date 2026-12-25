import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBall, ballAt, ballTrail, ballLabel, ballChunks, mergeBall, ballSegments, ballProgress, ballResumePlan} from '../web/ball.mjs';

const sample = {
  schema: 'rallylab-ball-grid/1',
  model_sha256: 'abc',
  start: 60, end: 70,
  filtered: [
    {t: 65.37, x: 0.91, y: 0.35, score: 0.8, estimated: false, net_touch: false},
    null,
    {t: 66.0, x: 0.66, y: 0.19, score: 0.4, estimated: true, net_touch: false},
    {t: 66.9, x: 0.42, y: 0.31, score: 0.9, estimated: false},
  ],
};

test('parses ball-grid output keeping observed and estimated apart', () => {
  const ball = parseBall(sample);
  assert.equal(ball.observed, 2);
  assert.equal(ball.estimated, 1);
  assert.equal(ball.net_touch, 0);
  assert.equal(ball.points.length, 3);
});

test('rejects other schemas', () => {
  assert.throws(() => parseBall({schema: 'other', filtered: []}));
});

test('ballAt does not invent a point inside a gap', () => {
  const ball = parseBall(sample);
  assert.equal(ballAt(ball, 66.0).estimated, true);
  assert.equal(ballAt(ball, 65.7), null);
});

test('trail and labels distinguish bridge and net touch', () => {
  const ball = parseBall(sample);
  assert.equal(ballTrail(ball, 66.0).length, 2);
  assert.match(ballLabel(ball.points[1]), /stimata/);
  assert.match(ballLabel({...ball.points[1], net_touch: true}), /nastro/);
  assert.match(ballLabel(ball.points[0]), /osservata/);
});

test('whole-video ball generation chunks long videos and merges all points', () => {
  assert.deepEqual(ballChunks(132, 432), [{start:132,end:372},{start:372,end:432}]);
  const first=parseBall({...sample,start:0,end:240,filtered:[{t:1,x:.1,y:.2,estimated:true}]});
  const second=parseBall({...sample,start:240,end:300,filtered:[{t:1,x:.2,y:.3,estimated:false},{t:241,x:.4,y:.5,estimated:false}]});
  const merged=mergeBall([first,second],0,300);
  assert.equal(merged.complete,true);
  assert.equal(merged.start,0); assert.equal(merged.end,300);
  assert.equal(merged.points.length,2);
  assert.equal(merged.points[0].x,.2); // observed wins at a boundary
});

test('ballSegments counts continuous trajectories for progress feedback', () => {
  assert.equal(ballSegments([{t:0},{t:.1},{t:.2},{t:1},{t:1.1},{t:3}]),3);
  assert.equal(ballSegments([]),0);
});

test('pause/resume: completed chunks persist and are never recomputed', () => {
  const chunks = ballChunks(0, 600); // 3 chunks of 240 s
  assert.equal(chunks.length, 3);
  const progress = ballProgress(0, 600, chunks, [0, 0, 7], true);
  assert.deepEqual(progress.done_chunks, [0], 'duplicates and out-of-range dropped');
  const plan = ballResumePlan(progress, 0, 600, chunks);
  assert.deepEqual(plan.done, [0]);
  assert.deepEqual(plan.remaining, [1, 2], 'resume skips finished chunk');
  assert.equal(plan.paused, true);
  // Mismatched video/range: no false resume.
  assert.deepEqual(ballResumePlan(progress, 0, 300, ballChunks(0, 300)).remaining, [0, 1]);
  assert.deepEqual(ballResumePlan(null, 0, 600, chunks).remaining, [0, 1, 2]);
});
