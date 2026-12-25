// Browser-local VballNet/RF-DETR contracts. The decoding, thresholds,
// trajectory filter and ballistic bridges mirror engine/src/ball_grid.rs
// and engine/src/person_rfdetr.rs; desktop and web must not drift.

export const BROWSER_MODELS = {
  ball: {
    id: 'vballnet-gridv3',
    url: 'https://raw.githubusercontent.com/asigatchov/fast-volleyball-tracking-inference/master/models/VballNetGridV3_seq9_grayscale_20260908_225156.onnx',
    sha256: '5a3a03a490700c215257f8219c8975b636a8b0b199d08ce8f8749b736c618743',
    size: 4720178,
  },
  person: {
    id: 'rfdetr-nano-quantized',
    url: 'https://huggingface.co/onnx-community/rfdetr_nano-ONNX/resolve/main/onnx/model_quantized.onnx',
    sha256: '2981aa0a57781c0f1a5be171c3fded504c38fe8611326bc5e3d0f8a2e9a57085',
    size: 28826010,
  },
};

export const BALL_SEQ = 9;
export const BALL_WIDTH = 1024;
export const BALL_HEIGHT = 576;
const ROWS = 36, COLS = 64, PLANES = 4;

export function decodeBallOutput(data) {
  const cells = ROWS * COLS, perFrame = PLANES * cells;
  if (!data || data.length !== BALL_SEQ * perFrame) return null;
  const points = [];
  for (let frame = 0; frame < BALL_SEQ; frame++) {
    const base = frame * perFrame;
    let at = -1, score = -Infinity;
    for (let i = 0; i < cells; i++) {
      const value = data[base + i];
      if (Number.isFinite(value) && value > score) { score = value; at = i; }
    }
    if (at < 0) return null;
    const row = Math.floor(at / COLS), col = at % COLS;
    points.push({
      x: Math.min(1, Math.max(0, (col + data[base + cells + at]) / COLS)),
      y: Math.min(1, Math.max(0, (row + data[base + 2 * cells + at]) / ROWS)),
      score,
    });
  }
  return points;
}

export function filterBallTrajectory(points, fps = 30, {
  minScore = 0.35, maxGapFrames = 5, maxSpeed = 1.0, minSegmentFrames = 8,
} = {}) {
  const n = points.length, out = Array(n).fill(null);
  const candidate = points.map(p => p.score >= minScore), used = Array(n).fill(false);
  for (;;) {
    let seed = -1;
    for (let i = 0; i < n; i++) {
      if (candidate[i] && !used[i] && (seed < 0 || points[i].score > points[seed].score)) seed = i;
    }
    if (seed < 0) break;
    const segment = [seed]; used[seed] = true;
    for (const forward of [true, false]) {
      for (;;) {
        const edge = forward ? segment[segment.length - 1] : segment[0];
        const prev = segment.length >= 2 ? (forward ? segment[segment.length - 2] : segment[1]) : null;
        let best = null;
        for (let gap = 1; gap <= maxGapFrames + 1; gap++) {
          const idx = forward ? edge + gap : edge - gap;
          if (idx < 0 || idx >= n) break;
          if (!candidate[idx] || used[idx]) continue;
          let px = points[edge].x, py = points[edge].y;
          if (prev !== null) {
            const step = Math.max(1, Math.abs(edge - prev)), dir = forward ? 1 : -1;
            px += dir * (points[edge].x - points[prev].x) / step * gap;
            py += dir * (points[edge].y - points[prev].y) / step * gap;
          }
          const dist = Math.hypot(points[idx].x - px, points[idx].y - py);
          const gate = 0.012 + maxSpeed * gap / fps;
          if (dist <= gate) {
            const cost = dist - 0.02 * points[idx].score;
            if (!best || cost < best.cost) best = { idx, cost };
          }
        }
        if (!best) break;
        used[best.idx] = true;
        if (forward) segment.push(best.idx); else segment.unshift(best.idx);
      }
    }
    if (segment.length < minSegmentFrames) continue;
    segment.forEach((i, k) => {
      out[i] = { ...points[i], estimated: false, net_touch: false };
      const next = segment[k + 1];
      if (next === undefined) return;
      for (let j = i + 1; j < next; j++) {
        const f = (j - i) / (next - i);
        out[j] = {
          x: points[i].x + f * (points[next].x - points[i].x),
          y: points[i].y + f * (points[next].y - points[i].y),
          score: Math.min(points[i].score, points[next].score),
          estimated: true, net_touch: false,
        };
      }
    });
  }
  return out;
}

export function bridgeBallSegments(points, fps = 30, net = null) {
  const segments = [];
  for (let i = 0; i < points.length;) {
    if (!points[i]) { i++; continue; }
    const start = i;
    while (i < points.length && points[i]) i++;
    segments.push([start, i - 1]);
  }
  const accels = [];
  for (const [start, end] of segments) {
    for (let j = start + 1; j < end; j++) {
      const [a, b, c] = [points[j - 1], points[j], points[j + 1]];
      if (a.estimated || b.estimated || c.estimated) continue;
      const acc = (a.y - 2 * b.y + c.y) * fps * fps;
      if (acc > 0.02 && acc < 2.0) accels.push(acc);
    }
  }
  accels.sort((a, b) => a - b);
  const gravity = Math.min(0.8, Math.max(0.1, accels.length ? accels[Math.floor(accels.length / 2)] : 0.35));
  const parabola = (ya, yb, g, t, span) => {
    const vy = (yb - ya - 0.5 * g * span * span) / span;
    return ya + vy * t + 0.5 * g * t * t;
  };
  let bridged = 0;
  for (let s = 0; s + 1 < segments.length; s++) {
    const [aStart, aEnd] = segments[s], [bStart, bEnd] = segments[s + 1];
    const gapSeconds = (bStart - aEnd - 1) / fps;
    if (gapSeconds < 0.3 || gapSeconds > 1.5) continue;
    if (aEnd - aStart + 1 < 8 || bEnd - bStart + 1 < 8) continue;
    const a = points[aEnd], b = points[bStart];
    if (Math.hypot(b.x - a.x, b.y - a.y) / gapSeconds > 1.2) continue;
    let crossing = null;
    if (net && (a.x - net.x) * (b.x - net.x) < 0) {
      crossing = { net, t: (net.x - a.x) / (b.x - a.x) * gapSeconds };
    }
    let g = gravity, netTouch = false;
    if (crossing) {
      while (parabola(a.y, b.y, g, crossing.t, gapSeconds) > crossing.net.top_y - 0.01 && g < 1.2) g += 0.05;
      netTouch = parabola(a.y, b.y, g, crossing.t, gapSeconds) > crossing.net.top_y - 0.01;
    }
    for (let j = aEnd + 1; j < bStart; j++) {
      const t = (j - aEnd) / fps, f = t / gapSeconds;
      const y = netTouch
        ? (t <= crossing.t
          ? parabola(a.y, crossing.net.top_y, g, t, crossing.t)
          : parabola(crossing.net.top_y, b.y, g, t - crossing.t, gapSeconds - crossing.t))
        : parabola(a.y, b.y, g, t, gapSeconds);
      points[j] = {
        x: Math.min(1, Math.max(0, a.x + f * (b.x - a.x))),
        y: Math.min(1, Math.max(0, y)),
        score: Math.min(a.score, b.score) * 0.5,
        estimated: true, net_touch: netTouch,
      };
      bridged++;
    }
  }
  return bridged;
}

export function ballGridJson({ raw, start, end = null, offset = 0, fps = 30, net = null, inferenceSeconds = null }) {
  const filtered = filterBallTrajectory(raw, fps);
  const bridged = bridgeBallSegments(filtered, fps, net);
  const points = filtered.map((p, i) => p ? { t: start + i / fps, ...p } : null).filter(Boolean);
  return {
    schema: 'rallylab-ball-grid/1',
    model_id: BROWSER_MODELS.ball.id,
    model_sha256: BROWSER_MODELS.ball.sha256,
    runtime: 'onnxruntime-web-wasm-cpu',
    start, end: end ?? start + raw.length / fps, fps,
    time_reference: { clock: 'project', project_offset_seconds: offset,
      project_start: start, project_end: end ?? start + raw.length / fps,
      file_start: start - offset, file_end: (end ?? start + raw.length / fps) - offset },
    inference_seconds: inferenceSeconds,
    detections: raw.map((p, i) => ({ t: start + i / fps, ...p })),
    filtered: points,
    filtered_kept: points.filter(p => !p.estimated).length,
    filtered_estimated: points.filter(p => p.estimated).length,
    bridged_estimated: bridged,
    warnings: ['Estimated points are interpolated/bridged, not observed.',
      'Browser-local ONNX Runtime Web WASM CPU inference; no server.'],
  };
}

const clamp01 = value => Math.min(1, Math.max(0, value));
function iou(a, b) {
  const inter = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]))
    * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const area = r => Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]);
  const union = area(a) + area(b) - inter;
  return union > 0 ? inter / union : 0;
}

export function decodeBrowserPeople(boxes, logits, classes, threshold = 0.3) {
  if (!boxes || !logits || classes <= 1 || boxes.length % 4) return null;
  const n = boxes.length / 4;
  if (logits.length !== n * classes) return null;
  const proposals = [];
  for (let i = 0; i < n; i++) {
    const logit = logits[i * classes + 1];
    if (!Number.isFinite(logit)) continue;
    const score = 1 / (1 + Math.exp(-logit));
    if (score <= threshold) continue;
    const [cx, cy, w, h] = boxes.slice(i * 4, i * 4 + 4);
    if (![cx, cy, w, h].every(Number.isFinite) || w <= 0 || h <= 0) continue;
    const bbox = [clamp01(cx - w / 2), clamp01(cy - h / 2), clamp01(cx + w / 2), clamp01(cy + h / 2)];
    if (bbox[2] - bbox[0] < 0.005 || bbox[3] - bbox[1] < 0.01) continue;
    proposals.push({ bbox, score });
  }
  proposals.sort((a, b) => b.score - a.score);
  const kept = [];
  for (const proposal of proposals) {
    if (kept.every(q => iou(q.bbox, proposal.bbox) <= 0.5)) kept.push(proposal);
  }
  return kept;
}

export async function sha256Hex(bytes, subtle = globalThis.crypto?.subtle) {
  if (!subtle) throw Error('SHA-256 non disponibile in questo browser.');
  const digest = await subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map(v => v.toString(16).padStart(2, '0')).join('');
}

// Download once, verify SHA-256, then keep the model in Cache Storage.
// Cache Storage is origin-local; inference itself never leaves the device.
export async function ensureBrowserModel(kind, {
  onProgress = () => {}, signal = null, fetchFn = globalThis.fetch,
  cachesFn = globalThis.caches, subtle = globalThis.crypto?.subtle,
} = {}) {
  const spec = BROWSER_MODELS[kind];
  if (!spec) throw Error(`Modello browser sconosciuto: ${kind}`);
  const cacheKey = `https://rallylab.invalid/models/${spec.id}/${spec.sha256}.onnx`;
  let cache = null;
  try { cache = cachesFn ? await cachesFn.open('rallylab-models-v1') : null; } catch {}
  if (cache) {
    const hit = await cache.match(cacheKey).catch(() => null);
    if (hit) {
      onProgress({ state: 'verifying', downloaded: spec.size, total: spec.size, fraction: 0.9 });
      const bytes = new Uint8Array(await hit.arrayBuffer());
      if (bytes.length === spec.size && await sha256Hex(bytes, subtle) === spec.sha256) {
        onProgress({ state: 'cached', downloaded: spec.size, total: spec.size, fraction: 1 });
        return bytes;
      }
      await cache.delete(cacheKey).catch(() => {});
    }
  }
  onProgress({ state: 'downloading', downloaded: 0, total: spec.size, fraction: 0 });
  const response = await fetchFn(spec.url, { signal, credentials: 'omit' });
  if (!response?.ok) throw Error(`Download modello ${spec.id} fallito (${response?.status ?? 'rete'}).`);
  let bytes;
  if (response.body?.getReader) {
    const reader = response.body.getReader(), chunks = [];
    let downloaded = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); downloaded += value.length;
      onProgress({ state: 'downloading', downloaded, total: spec.size,
        fraction: Math.min(0.9, downloaded / spec.size * 0.9) });
    }
    bytes = new Uint8Array(downloaded);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  } else {
    bytes = new Uint8Array(await response.arrayBuffer());
  }
  onProgress({ state: 'verifying', downloaded: bytes.length, total: spec.size, fraction: 0.95 });
  if (bytes.length !== spec.size) throw Error(`Modello ${spec.id}: dimensione ${bytes.length}, attesi ${spec.size} byte.`);
  const sha = await sha256Hex(bytes, subtle);
  if (sha !== spec.sha256) throw Error(`Modello ${spec.id}: SHA-256 non coincide, file rifiutato.`);
  if (cache) {
    await cache.put(cacheKey, new Response(bytes, {
      headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': String(bytes.length) },
    })).catch(() => {});
  }
  onProgress({ state: 'ready', downloaded: bytes.length, total: spec.size, fraction: 1 });
  return bytes;
}
