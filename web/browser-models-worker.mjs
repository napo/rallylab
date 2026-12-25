// ONNX Runtime Web worker: WASM CPU inference stays off the UI thread.
// The runtime is pinned to the same 1.22.0 line as the desktop library;
// model bytes arrive from the page after download + SHA-256 verification.
import { decodeBallOutput, decodeBrowserPeople, BALL_SEQ, BALL_WIDTH, BALL_HEIGHT } from './browser-ball.mjs';

const ORT_VERSION = '1.22.0';
const ORT_BASE = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VERSION}/dist/`;
let ortPromise = null;
const sessions = new Map();

async function loadOrt() {
  if (!ortPromise) {
    ortPromise = import(`${ORT_BASE}ort.wasm.min.mjs`).then(ort => {
      ort.env.wasm.wasmPaths = ORT_BASE;
      // Threads need cross-origin isolation (not available on GitHub
      // Pages); one WASM CPU thread is the portable local baseline.
      ort.env.wasm.numThreads = globalThis.crossOriginIsolated
        ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
      ort.env.wasm.simd = true;
      return ort;
    });
  }
  return ortPromise;
}

async function session(kind, modelBytes) {
  if (!sessions.has(kind)) {
    const ort = await loadOrt();
    sessions.set(kind, await ort.InferenceSession.create(modelBytes, {
      executionProviders: ['wasm'],
      graphOptimizationLevel: 'all',
    }));
  }
  return sessions.get(kind);
}

async function runBall({ modelBytes, frames }) {
  if (!Array.isArray(frames) || frames.length !== BALL_SEQ) throw Error('Finestra palla non valida: servono 9 fotogrammi.');
  const ort = await loadOrt();
  const sess = await session('ball', modelBytes);
  const input = new Float32Array(BALL_SEQ * BALL_WIDTH * BALL_HEIGHT);
  frames.forEach((frame, index) => {
    const gray = new Uint8Array(frame);
    if (gray.length !== BALL_WIDTH * BALL_HEIGHT) throw Error('Fotogramma palla di dimensione non valida.');
    const base = index * gray.length;
    for (let i = 0; i < gray.length; i++) input[base + i] = gray[i] / 255;
  });
  const tensor = new ort.Tensor('float32', input, [1, BALL_SEQ, BALL_HEIGHT, BALL_WIDTH]);
  const outputs = await sess.run({ [sess.inputNames[0]]: tensor });
  const output = outputs[sess.outputNames[0]];
  const points = decodeBallOutput(output.data);
  if (!points) throw Error(`Output VballNet non valido (${output.dims?.join('×') || 'forma sconosciuta'}).`);
  return points;
}

async function runPerson({ modelBytes, rgb }) {
  const size = 384;
  const pixels = new Uint8Array(rgb);
  if (pixels.length !== size * size * 3) throw Error('Fotogramma persone di dimensione non valida.');
  const ort = await loadOrt();
  const sess = await session('person', modelBytes);
  const input = new Float32Array(3 * size * size);
  for (let i = 0; i < size * size; i++) {
    input[i] = pixels[i * 3] / 255;
    input[size * size + i] = pixels[i * 3 + 1] / 255;
    input[2 * size * size + i] = pixels[i * 3 + 2] / 255;
  }
  const tensor = new ort.Tensor('float32', input, [1, 3, size, size]);
  const outputs = await sess.run({ [sess.inputNames[0]]: tensor });
  const tensors = sess.outputNames.map(name => outputs[name]);
  const boxes = tensors.find(t => t.dims?.at(-1) === 4);
  const logits = tensors.find(t => t !== boxes && t.dims?.length === 3);
  if (!boxes || !logits) throw Error('Output RF-DETR non valido: attesi box e logit.');
  const people = decodeBrowserPeople(boxes.data, logits.data, logits.dims[2], 0.3);
  if (!people) throw Error('Output RF-DETR con forma non valida.');
  return people;
}

self.onmessage = async event => {
  const { id, kind, payload } = event.data || {};
  try {
    const result = kind === 'ball-window' ? await runBall(payload)
      : kind === 'person-frame' ? await runPerson(payload)
        : (() => { throw Error(`Lavoro browser sconosciuto: ${kind}`); })();
    self.postMessage({ id, ok: true, result });
  } catch (error) {
    self.postMessage({ id, ok: false, error: String(error?.message || error) });
  }
};
