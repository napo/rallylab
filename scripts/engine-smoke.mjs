// Real-inference smoke: bundled YOLO on the bundled clip through the
// distributed multi-model manifest. Fails if manifest loading, checksum
// or the YOLO tensor contract regress.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const out = join(mkdtempSync(join(tmpdir(), 'rallylab-smoke-')), 'result.json');
const run = spawnSync('cargo', [
  'run', '--locked', '--manifest-path', 'engine/Cargo.toml', '--',
  'web/examples/clip-132-134.mp4', 'models/yolov8n.onnx', '0', '2', '3', out,
], { stdio: 'inherit' });
if (run.status !== 0) process.exit(run.status ?? 1);

const analysis = JSON.parse(readFileSync(out, 'utf8'));
const manifest = JSON.parse(readFileSync('models/manifest.json', 'utf8'));
const yolo = manifest.models.find(m => m.contract === 'yolo-detect');
const fail = message => { console.error(`engine-smoke: ${message}`); process.exit(1); };
if (analysis.schema !== 'rallylab-detections/1') fail('unexpected analysis schema');
if (!analysis.frames?.length) fail('no frames decoded');
if (analysis.model_sha256 !== yolo.sha256) fail('model checksum differs from manifest');
if (analysis.provenance?.model_id !== yolo.id) fail('provenance model id mismatch');
const detections = analysis.frames.reduce((n, f) => n + f.detections.length, 0);
console.log(`engine-smoke ok: ${analysis.frames.length} frames, ${detections} detections, model ${yolo.id}`);
