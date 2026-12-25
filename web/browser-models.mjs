// Browser-local model jobs for the web wizard. No server: the model is
// downloaded once, SHA-256 verified, cached in Cache Storage, and run by
// ONNX Runtime Web (WASM CPU) in a worker on frames decoded locally.
import {
  BROWSER_MODELS, BALL_SEQ, BALL_WIDTH, BALL_HEIGHT,
  ballGridJson, ensureBrowserModel,
} from './browser-ball.mjs';

let worker = null, nextId = 1;
const pending = new Map();
const modelBytes = new Map();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL('./browser-models-worker.mjs', import.meta.url), { type: 'module' });
    worker.onmessage = event => {
      const { id, ok, result, error } = event.data || {};
      const entry = pending.get(id);
      if (!entry) return;
      pending.delete(id);
      if (ok) entry.resolve(result); else entry.reject(Error(error || 'Inferenza browser non riuscita.'));
    };
    worker.onerror = event => {
      const error = Error(`Worker modelli browser non avviato: ${event.message || 'errore sconosciuto'}`);
      for (const entry of pending.values()) entry.reject(error);
      pending.clear();
      worker?.terminate(); worker = null;
    };
  }
  return worker;
}

export function cancelBrowserModels() {
  if (!worker) return;
  worker.terminate(); worker = null;
  for (const entry of pending.values()) entry.reject(Error('Cancelled'));
  pending.clear();
}

function callWorker(kind, payload, transfer = []) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, kind, payload }, transfer);
  });
}

async function model(kind, onProgress, signal) {
  if (!modelBytes.has(kind)) {
    modelBytes.set(kind, await ensureBrowserModel(kind, { onProgress, signal }));
  } else {
    const spec = BROWSER_MODELS[kind];
    onProgress({ state: 'cached', downloaded: spec.size, total: spec.size, fraction: 1 });
  }
  return modelBytes.get(kind);
}

function cloneVideo(source) {
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.preload = 'auto';
  video.crossOrigin = source.crossOrigin || null;
  video.src = source.currentSrc || source.src;
  return video;
}

async function seek(video, time, signal) {
  if (signal?.aborted) throw Error('Cancelled');
  const target = Math.min(Math.max(0, time), Math.max(0, video.duration - 0.001));
  if (Math.abs(video.currentTime - target) > 0.0005 || video.readyState < 2) {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => done(Error('Timeout decodifica fotogramma nel browser.')), 15000);
      const done = error => {
        clearTimeout(timer);
        video.removeEventListener('seeked', onSeeked);
        video.removeEventListener('error', onError);
        signal?.removeEventListener('abort', onAbort);
        if (error) reject(error); else resolve();
      };
      const onSeeked = () => done();
      const onError = () => done(Error('Il browser non riesce a decodificare questo fotogramma.'));
      const onAbort = () => done(Error('Cancelled'));
      video.addEventListener('seeked', onSeeked);
      video.addEventListener('error', onError);
      signal?.addEventListener('abort', onAbort, { once: true });
      video.currentTime = target;
    });
  }
  if (video.readyState < 2 || !video.videoWidth) throw Error('Fotogramma video non decodificato nel browser.');
}

async function ready(video, signal) {
  if (video.readyState >= 1 && Number.isFinite(video.duration)) return;
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(Error('Timeout apertura video nel browser.')), 20000);
    const done = error => {
      clearTimeout(timer);
      video.removeEventListener('loadedmetadata', onReady);
      video.removeEventListener('error', onError);
      signal?.removeEventListener('abort', onAbort);
      if (error) reject(error); else resolve();
    };
    const onReady = () => done();
    const onError = () => done(Error('Il browser non riesce ad aprire questo video.'));
    const onAbort = () => done(Error('Cancelled'));
    video.addEventListener('loadedmetadata', onReady);
    video.addEventListener('error', onError);
    signal?.addEventListener('abort', onAbort, { once: true });
    video.load();
  });
}

function canvas(width, height) {
  const element = document.createElement('canvas');
  element.width = width; element.height = height;
  return [element, element.getContext('2d', { willReadFrequently: true })];
}

function grayscaleFrame(video, element, ctx) {
  ctx.drawImage(video, 0, 0, BALL_WIDTH, BALL_HEIGHT);
  const rgba = ctx.getImageData(0, 0, BALL_WIDTH, BALL_HEIGHT).data;
  const gray = new Uint8Array(BALL_WIDTH * BALL_HEIGHT);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    // Same luma family as FFmpeg grayscale conversion, close enough for
    // the seq9 model and declared in the result warnings.
    gray[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
  }
  return gray;
}

function rgbFrame(video, element, ctx) {
  const size = 384;
  ctx.drawImage(video, 0, 0, size, size);
  const rgba = ctx.getImageData(0, 0, size, size).data;
  const rgb = new Uint8Array(size * size * 3);
  for (let i = 0, p = 0; p < rgba.length; i += 3, p += 4) {
    rgb[i] = rgba[p]; rgb[i + 1] = rgba[p + 1]; rgb[i + 2] = rgba[p + 2];
  }
  return rgb;
}

function provisionalSegments(raw, fps) {
  let segments = 0, previous = null;
  raw.forEach((point, index) => {
    if (point.score < 0.35) return;
    if (previous === null || index - previous > fps * 0.2) segments++;
    previous = index;
  });
  return segments;
}

// Generate one chunk (project-clock start/end) entirely in the browser.
// Frames are sampled at 30 fps like the desktop FFmpeg path.
export async function runBrowserBall({ sourceVideo, start, end, offset = 0, net = null,
  onProgress = () => {}, signal = null }) {
  const started = performance.now();
  const bytes = await model('ball', progress => onProgress({
    stage: progress.state === 'cached' ? 'preparing' : 'preparing',
    fraction: progress.fraction * 0.05,
    detail: progress.state === 'cached'
      ? 'VballNet già in cache locale, SHA verificata.'
      : `Scarico VballNet una sola volta (${Math.round(progress.fraction * 100)}%), SHA-256 verificata.`,
  }), signal);
  const video = cloneVideo(sourceVideo);
  const [element, ctx] = canvas(BALL_WIDTH, BALL_HEIGHT);
  try {
    await ready(video, signal);
    const fps = 30;
    const total = Math.max(1, Math.round((end - start) * fps));
    const raw = [], ring = [];
    let emitted = 0;
    const runWindow = async (frames, emitStart, emitCount) => {
      const copies = frames.map(frame => frame.slice());
      const points = await callWorker('ball-window',
        { modelBytes: bytes, frames: copies.map(frame => frame.buffer) },
        copies.map(frame => frame.buffer));
      for (let i = 0; i < emitCount; i++) raw[emitStart + i] = points[frames.emitOffset + i];
      emitted = Math.max(emitted, emitStart + emitCount);
      onProgress({
        stage: 'inference', frames: emitted, total,
        fraction: 0.05 + 0.85 * emitted / total,
        detail: `${emitted} di ${total} fotogrammi · segmenti candidati finora: ${provisionalSegments(raw.filter(Boolean), fps)} · CPU locale (WASM), nessun server`,
      });
    };
    for (let index = 0; index < total; index++) {
      if (signal?.aborted) throw Error('Cancelled');
      await seek(video, start - offset + index / fps + 0.001, signal);
      const frame = grayscaleFrame(video, element, ctx);
      ring.push(frame);
      if (ring.length > BALL_SEQ) ring.shift();
      if ((index + 1) % BALL_SEQ === 0) {
        const frames = ring.slice(); frames.emitOffset = 0;
        await runWindow(frames, index + 1 - BALL_SEQ, BALL_SEQ);
      } else if (index % 30 === 0) {
        onProgress({ stage: 'decoding', frames: index, total,
          fraction: 0.05 + 0.85 * index / total,
          detail: `Decodifico localmente ${index} di ${total} fotogrammi…` });
      }
    }
    const tail = total % BALL_SEQ;
    if (tail) {
      // Mirror desktop run_window: a whole clip under SEQ emits its first
      // N outputs (final padding); a longer sequence tail emits the last
      // N outputs of the final window.
      const frames = [];
      for (let i = 0; i < BALL_SEQ; i++) frames.push(ring[Math.min(i, ring.length - 1)]);
      frames.emitOffset = total < BALL_SEQ ? 0 : BALL_SEQ - tail;
      await runWindow(frames, total - tail, tail);
    }
    onProgress({ stage: 'filtering', frames: total, total, fraction: 0.95,
      detail: 'Filtro traiettoria e ponti balistici…' });
    const result = ballGridJson({
      raw, start, end, offset, fps, net,
      inferenceSeconds: (performance.now() - started) / 1000,
    });
    result.warnings.push('Frames sampled at 30 fps by browser seeking; grayscale luma conversion in canvas.');
    return result;
  } finally {
    video.removeAttribute('src'); video.load();
  }
}

export async function runBrowserPerson({ sourceVideo, projectTime, offset = 0,
  onProgress = () => {}, signal = null }) {
  const bytes = await model('person', progress => onProgress({
    stage: 'preparing', fraction: progress.fraction * 0.4,
    detail: progress.state === 'cached'
      ? 'RF-DETR già in cache locale, SHA verificata.'
      : `Scarico RF-DETR una sola volta (${Math.round(progress.fraction * 100)}%), SHA-256 verificata.`,
  }), signal);
  const video = cloneVideo(sourceVideo);
  const [element, ctx] = canvas(384, 384);
  try {
    await ready(video, signal);
    onProgress({ stage: 'decoding', fraction: 0.5, detail: 'Decodifico il fotogramma localmente…' });
    await seek(video, projectTime - offset + 0.001, signal);
    const rgb = rgbFrame(video, element, ctx);
    onProgress({ stage: 'inference', frames: 0, total: 1, fraction: 0.65,
      detail: 'Inferenza RF-DETR su CPU locale (WASM), nessun server…' });
    const people = await callWorker('person-frame',
      { modelBytes: bytes, rgb: rgb.buffer }, [rgb.buffer]);
    return {
      schema: 'rallylab-person-proposals/1',
      model_id: BROWSER_MODELS.person.id,
      model_sha256: BROWSER_MODELS.person.sha256,
      runtime: 'onnxruntime-web-wasm-cpu',
      step_seconds: 1,
      time_reference: { clock: 'project', project_offset_seconds: offset,
        project_start: projectTime, project_end: projectTime,
        file_start: projectTime - offset, file_end: projectTime - offset },
      frames: [{ t: projectTime, people }],
      warnings: ['Proposals only: confirm each person; referees and bench may be included.',
        'Browser-local ONNX Runtime Web WASM CPU inference; no server.'],
    };
  } finally {
    video.removeAttribute('src'); video.load();
  }
}
