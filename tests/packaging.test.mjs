import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const read = async (p) => readFile(new URL(p, root), 'utf8');

test('Linux installer bundles ONNX Runtime and depends on FFmpeg', async () => {
  const conf = JSON.parse(await read('src-tauri/tauri.linux.conf.json'));
  assert.equal(conf.bundle.resources['resources/ort/libonnxruntime.so.1'], 'ort/libonnxruntime.so.1');
  assert.deepEqual(conf.bundle.linux.deb.depends, ['ffmpeg']);
  assert.match(conf.build.beforeBuildCommand, /prepare-ort/);
  // Tauri validates bundle resources even in dev, and the ORT staging is
  // gitignored: desktop:dev on a clean clone must stage it first.
  assert.match(conf.build.beforeDevCommand, /^node scripts\/prepare-ort\.mjs && npm run dev$/);
});

test('ort loads the bundled library explicitly, no build-machine download', async () => {
  const cargo = await read('engine/Cargo.toml');
  assert.match(cargo, /load-dynamic/);
  assert.doesNotMatch(cargo, /download-binaries/);
  const script = await read('scripts/prepare-ort.mjs');
  assert.match(script, /sha256: '[0-9a-f]{64}'/);
  assert.match(script, /microsoft\/onnxruntime\/releases/);
});
