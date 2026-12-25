import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTimeReference } from '../web/time-reference.mjs';
import { parsePersonProposals, proposalsAt } from '../web/person-proposals.mjs';
import { parseBall, ballAt } from '../web/ball.mjs';

// Regression: offset 0 and 132, the requested frame must receive results
// for the same physical instant (file time 65 s in both cases).
for (const [offset, project] of [[0, 65], [132, 197]]) {
  test(`offset ${offset}: requested frame gets same-instant results`, () => {
    const ref = makeTimeReference(offset);
    assert.equal(ref.fileTime(project), 65);
    assert.equal(ref.projectTime(65), project);
    assert.deepEqual(ref.jobArgs(project, project),
      { start: project, end: project, projectOffsetSeconds: offset });
    // Engine output is remapped to project time.
    const person = parsePersonProposals(ref.checkResult({
      schema: 'rallylab-person-proposals/1', step_seconds: 1,
      time_reference: { clock: 'project', project_offset_seconds: offset,
        project_start: project, project_end: project, file_start: 65, file_end: 65 },
      frames: [{ t: project, people: [{ bbox: [0.1, 0.1, 0.2, 0.5], score: 0.9 }] }],
    }, project, project));
    assert.equal(proposalsAt(person, project).t, project);
    assert.equal(proposalsAt(person, 65) === null, offset !== 0);
    const ball = parseBall(ref.checkResult({
      schema: 'rallylab-ball-grid/1', start: project, end: project + 1,
      time_reference: { clock: 'project', project_offset_seconds: offset,
        project_start: project, project_end: project + 1, file_start: 65, file_end: 66 },
      filtered: [{ t: project, x: 0.5, y: 0.4, score: 0.9, estimated: false }],
    }, project, project + 1));
    assert.equal(ballAt(ball, project).t, project);
    assert.equal(ball.time_reference.project_offset_seconds, offset);
  });
}
test('project time before file start is rejected, wrong-clock result discarded', () => {
  const ref = makeTimeReference(132);
  assert.throws(() => ref.jobArgs(100, 101));
  assert.throws(() => ref.checkResult({ time_reference: { clock: 'project',
    project_offset_seconds: 0, project_start: 197, project_end: 197 } }, 197, 197));
});
