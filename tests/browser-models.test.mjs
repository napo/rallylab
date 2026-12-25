import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  BROWSER_MODELS, decodeBallOutput, filterBallTrajectory, bridgeBallSegments,
  ballGridJson, decodeBrowserPeople, ensureBrowserModel, sha256Hex,
} from '../web/browser-ball.mjs';
import { makeTimeReference } from '../web/time-reference.mjs';

test('browser ball decode mirrors the GridV3 contract', () => {
  const cells = 36 * 64, data = new Float32Array(9 * 4 * cells);
  const at = 10 * 64 + 20;
  data[at] = 0.8; data[cells + at] = 0.5; data[2 * cells + at] = 0.25;
  const points = decodeBallOutput(data);
  assert.equal(points.length, 9);
  assert.ok(Math.abs(points[0].x - 20.5 / 64) < 1e-6);
  assert.ok(Math.abs(points[0].y - 10.25 / 36) < 1e-6);
  assert.equal(decodeBallOutput(new Float32Array(10)), null);
});

test('browser filter and bridge keep observed and estimated separate', () => {
  const raw = Array.from({ length: 90 }, (_, i) => ({ x: 0.5, y: 0.5, score: 0.1 }));
  for (let i = 0; i < 12; i++) raw[i] = { x: 0.95 - 0.002 * i, y: 0.40 - 0.005 * i, score: 0.9 };
  for (let i = 48; i < 62; i++) raw[i] = { x: 0.42, y: 0.31 + 0.004 * (i - 48), score: 0.9 };
  const filtered = filterBallTrajectory(raw, 30);
  assert.equal(bridgeBallSegments(filtered, 30, { x: 0.60, top_y: 0.39 }), 36);
  assert.equal(filtered[30].estimated, true);
  assert.equal(filtered[30].net_touch, false);
  const json = ballGridJson({ raw, start: 132, net: { x: 0.60, top_y: 0.39 } });
  assert.equal(json.schema, 'rallylab-ball-grid/1');
  assert.equal(json.model_sha256, BROWSER_MODELS.ball.sha256);
  assert.ok(json.filtered[0].t >= 132);
  assert.ok(json.filtered_kept > 0 && json.bridged_estimated > 0);
});

test('browser RF-DETR decode uses person class, sigmoid and NMS', () => {
  const people = decodeBrowserPeople(
    new Float32Array([0.5, 0.5, 0.2, 0.6, 0.51, 0.5, 0.2, 0.6]),
    new Float32Array([-5, 4, -5, -5, 3, -5]), 3);
  assert.equal(people.length, 1);
  assert.ok(Math.abs(people[0].bbox[0] - 0.4) < 1e-6);
  assert.equal(decodeBrowserPeople(new Float32Array([0.5]), new Float32Array([0, 1]), 2), null);
});

test('browser model download verifies SHA and then uses cache', async () => {
  const bytes = new TextEncoder().encode('fake-model');
  const spec = BROWSER_MODELS.ball;
  const original = { ...spec };
  spec.size = bytes.length;
  spec.sha256 = await sha256Hex(bytes);
  const store = new Map();
  const cachesFn = {
    open: async () => ({
      match: async key => store.get(key)?.clone(),
      put: async (key, response) => store.set(key, response),
      delete: async key => store.delete(key),
    }),
  };
  let downloads = 0;
  const fetchFn = async () => {
    downloads++;
    return new Response(bytes, { status: 200 });
  };
  try {
    const first = await ensureBrowserModel('ball', { fetchFn, cachesFn });
    const second = await ensureBrowserModel('ball', { fetchFn, cachesFn });
    assert.deepEqual([...first], [...bytes]);
    assert.deepEqual([...second], [...bytes]);
    assert.equal(downloads, 1, 'second load must come from Cache Storage');
    spec.sha256 = '0'.repeat(64);
    store.clear();
    await assert.rejects(() => ensureBrowserModel('ball', { fetchFn, cachesFn }), /SHA-256/);
  } finally {
    Object.assign(spec, original);
  }
});

test('web wizard no longer refuses ball or person generation', async () => {
  const ui = await readFile(new URL('../web/tracking-workflow-ui.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(ui, /Sul web non calcolo le traiettorie/);
  assert.match(ui, /runBrowserBall/);
  assert.match(ui, /runBrowserPerson/);
  assert.match(ui, /nessun server/);
  const worker = await readFile(new URL('../web/browser-models-worker.mjs', import.meta.url), 'utf8');
  assert.match(worker, /onnxruntime-web@\$\{ORT_VERSION\}/);
  assert.match(worker, /executionProviders: \['wasm'\]/);
});


test('browser person and ball results carry project time reference at offsets 0 and 132', async () => {
  const models = await readFile(new URL('../web/browser-models.mjs', import.meta.url), 'utf8');
  assert.match(models, /time_reference: \{ clock: 'project', project_offset_seconds: offset,/);
  for (const [offset, project] of [[0, 120], [132, 252]]) {
    const ref = makeTimeReference(offset);
    const person = { schema: 'rallylab-person-proposals/1', step_seconds: 1,
      time_reference: ref.resultReference(project, project),
      frames: [{ t: project, people: [] }] };
    assert.equal(ref.checkResult(person, project, project).frames[0].t, project);
    assert.equal(person.time_reference.file_start, 120);
    const raw = Array.from({ length: 30 }, () => ({ x: .5, y: .5, score: .1 }));
    const ball = ballGridJson({ raw, start: project, end: project + 1, offset });
    assert.equal(ref.checkResult(ball, project, project + 1).start, project);
    assert.equal(ball.time_reference.file_start, 120);
    assert.equal(ball.time_reference.file_end, 121);
  }
});

test('Persona step starts RF-DETR automatically with explicit feedback', async () => {
  const ui = await readFile(new URL('../web/tracking-workflow-ui.mjs', import.meta.url), 'utf8');
  assert.match(ui, /if\(p==='person'\)maybeRunPerson\(\);/);
  assert.match(ui, /Genero automaticamente le proposte RF-DETR per questo fotogramma/);
  assert.match(ui, /Non sto ancora calcolando le persone/);
  assert.match(ui, /personAutoKey===key/);
});
