import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('models/manifest.json', root)));

test('distributed manifest declares three distinct model contracts', () => {
  assert.equal(manifest.schema, 'rallylab-model-manifest/1');
  assert.deepEqual(manifest.models.map(m => m.contract),
    ['yolo-detect', 'rf-detr', 'vballnet-grid']);
  for (const model of manifest.models) {
    assert.match(model.sha256, /^[0-9a-f]{64}$/);
    assert.ok(model.id && model.version && model.license && model.file);
  }
});

test('YOLO fields exist only on the yolo-detect entry', () => {
  const [yolo, rfdetr, vball] = manifest.models;
  assert.equal(yolo.class_count, 80);
  assert.equal(yolo.person_class, 0);
  assert.equal(yolo.ball_class, 32);
  assert.deepEqual(yolo.input, [1, 3, 480, 640]);
  assert.equal(yolo.bundled, true);
  for (const model of [rfdetr, vball]) {
    for (const field of ['class_count', 'person_class', 'ball_class']) {
      assert.ok(!(field in model), `${model.id} must not carry invented YOLO field ${field}`);
    }
    assert.equal(model.bundled, false);
  }
});

test('RF-DETR and VballNet carry their own tensor contracts', () => {
  const [, rfdetr, vball] = manifest.models;
  assert.deepEqual(rfdetr.input, [1, 3, 384, 384]);
  assert.equal(rfdetr.outputs.length, 2);
  assert.equal(rfdetr.person_class_index, 1);
  assert.equal(rfdetr.score, 'sigmoid');
  assert.deepEqual(vball.input, [1, 9, 576, 1024]);
  assert.deepEqual(vball.output, [1, 36, 36, 64]);
  assert.equal(vball.output[1], vball.sequence_frames * vball.planes);
  assert.deepEqual(vball.grid, [36, 64]);
});

test('bundled YOLO checksum matches the manifest', async () => {
  const model = await readFile(new URL('models/yolov8n.onnx', root));
  assert.equal(createHash('sha256').update(model).digest('hex'),
    manifest.models[0].sha256);
});

test('non-bundled models download on first use with SHA and size', () => {
  for (const model of manifest.models.slice(1)) {
    assert.match(model.download_url, /^https:\/\//);
    assert.ok(model.size_bytes > 0);
  }
});
