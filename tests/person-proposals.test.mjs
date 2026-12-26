import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePersonProposals, proposalsAt, applyPersonProposals } from '../web/person-proposals.mjs';

const sample = () => parsePersonProposals({
  schema: 'rallylab-person-proposals/1', model_id: 'rfdetr-nano-quantized', step_seconds: 1,
  frames: [{ t: 65, people: [
    { bbox: [0.1, 0.2, 0.2, 0.7], score: 0.9 },
    { bbox: [0.8, 0.1, 0.9, 0.6], score: 0.8 },
  ] }],
});

test('parses proposals and finds the nearest frame only within tolerance', () => {
  const p = sample();
  assert.equal(proposalsAt(p, 65.2).people.length, 2);
  assert.equal(proposalsAt(p, 70), null);
  assert.throws(() => parsePersonProposals({ schema: 'other', frames: [] }));
  assert.throws(() => parsePersonProposals({ schema: 'rallylab-person-proposals/1',
    frames: [{ t: 0, people: [{ bbox: [0.5, 0.5, 0.4, 0.9], score: 0.9 }] }] }));
});

test('applying proposals adds unconfirmed people and skips duplicates', () => {
  const frame = { t: 65, people: [{ id: 'T1', bbox: [0.1, 0.2, 0.2, 0.7], point: [0.15, 0.7],
    identity: 'near-7', identity_source: 'human' }] };
  const result = applyPersonProposals(frame, proposalsAt(sample(), 65));
  assert.deepEqual(result, { added: 1, skipped: 1, suppressedExcluded: 0 });
  const added = frame.people.find(p => p.source === 'rfdetr_proposal');
  assert.equal(added.identity, null);
  assert.equal(added.identity_source, 'unknown');
  assert.equal(frame.people[0].identity, 'near-7'); // confirmed person untouched
});

test('excluded detection does not reappear as new on same-frame regeneration, but exclusion does not propagate frames', () => {
  const excluded = { id: 'R1', bbox: [0.1, 0.2, 0.2, 0.7], point: [0.15, 0.7], identity: null,
    identity_source: 'unknown', source: 'rfdetr_proposal', score: 0.9, non_player: true,
    exclusion: { decision: 'excluded', frame_t: 65, source: 'rfdetr_proposal', score: 0.9,
      bbox: [0.1, 0.2, 0.2, 0.7], point: [0.15, 0.7], previous: { identity: null, identity_source: 'unknown', placement: null, unrecognizable: false } } };
  const frame = { t: 65, people: [structuredClone(excluded)] };
  const shifted = parsePersonProposals({ schema: 'rallylab-person-proposals/1', frames: [{ t: 65, people: [{ bbox: [0.13, 0.2, 0.23, 0.7], score: 0.88 }] }] });
  assert.deepEqual(applyPersonProposals(frame, shifted.frames[0]), { added: 0, skipped: 1, suppressedExcluded: 1 });
  assert.equal(frame.people.length, 1); assert.equal(frame.people[0].id, 'R1');
  const otherFrame = { t: 66, people: [] };
  assert.equal(applyPersonProposals(otherFrame, shifted.frames[0]).added, 1);
});
