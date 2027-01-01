import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {defaultRallyRange,clampRallyRange} from '../web/rally-range.mjs';
import {makeTimeReference} from '../web/time-reference.mjs';

test('default rally stays inside the two-second demo clip and is accepted by the jobs', () => {
  const range = defaultRallyRange({time: 132, offset: 132, duration: 2});
  assert.deepEqual(range, {start: 132, end: 134});
  assert.doesNotThrow(() => makeTimeReference(132).jobArgs(range.start, range.end));
});

test('default rally keeps 5 s before and 10 s after when the video allows it', () => {
  assert.deepEqual(defaultRallyRange({time: 60, offset: 0, duration: 600}), {start: 55, end: 70});
  assert.deepEqual(defaultRallyRange({time: 2, offset: 0, duration: 600}), {start: 0, end: 12});
  assert.deepEqual(defaultRallyRange({time: 60, offset: 0, duration: NaN}), {start: 55, end: 70});
});

test('an old saved interval is cut to the video; one entirely outside is refused', () => {
  assert.deepEqual(clampRallyRange({start: 127, end: 142, offset: 132, duration: 2}), {start: 132, end: 134});
  assert.equal(clampRallyRange({start: 10, end: 20, offset: 132, duration: 2}), null);
  assert.equal(clampRallyRange({start: 133, end: 133, offset: 132, duration: 2}), null);
  assert.equal(clampRallyRange({start: NaN, end: 133, offset: 132, duration: 2}), null);
});

test('touch answers come before playback settings; phone steps are stacked', async () => {
  const html = await readFile(new URL('../web/index.html', import.meta.url), 'utf8');
  assert.ok(html.indexOf('class="touch-decisions"') < html.indexOf('class="touch-playback"'));
  const css = await readFile(new URL('../web/tracking-workflow.css', import.meta.url), 'utf8');
  assert.match(css, /@media\(max-width:600px\)\{[\s\S]*\.workspace\{display:flex;flex-direction:column/);
});
