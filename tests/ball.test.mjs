import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBall, ballAt, ballTrail, ballLabel} from '../web/ball.mjs';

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
