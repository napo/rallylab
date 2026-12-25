// Lightweight CPU scoring for reference-frame suggestions. It reads small
// grayscale thumbnails only: no model, no upload, and the user always
// chooses. Scores are relative within the scanned opening of one video.

export const FRAME_SCAN_SECONDS = 120;
export const FRAME_SCAN_MAX_SAMPLES = 61;

const clamp01 = value => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
const ramp = (value, low, high) => clamp01((value - low) / (high - low));

export function frameSampleTimes(duration, {
  scanSeconds = FRAME_SCAN_SECONDS,
  maxSamples = FRAME_SCAN_MAX_SAMPLES,
} = {}) {
  const total = Number(duration);
  if (!Number.isFinite(total) || total <= 0) return [];
  const end = Math.min(total, scanSeconds);
  // Keep away from the very last instant, where some decoders return the
  // previous frame or nothing at all.
  const usableEnd = Math.max(0, Math.min(end, total - 0.05));
  if (usableEnd <= 1) return [Math.min(0.1, usableEnd)];
  const count = Math.max(5, Math.min(maxSamples, Math.floor(usableEnd / 2) + 1));
  return Array.from({ length: count }, (_, i) => Number((usableEnd * i / (count - 1)).toFixed(3)));
}

export function grayscaleFromImage(image) {
  const { width, height, data } = image || {};
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 8 || height < 8 || !data || data.length < width * height * 4) {
    throw Error('Miniatura fotogramma non leggibile.');
  }
  const gray = new Float32Array(width * height);
  for (let i = 0; i < gray.length; i++) {
    const p = i * 4;
    gray[i] = (data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114) / 255;
  }
  return { width, height, gray };
}

export function medianGray(samples) {
  if (!samples?.length) return null;
  const { width, height } = samples[0];
  const median = new Float32Array(width * height);
  const values = new Array(samples.length);
  for (let i = 0; i < median.length; i++) {
    for (let k = 0; k < samples.length; k++) values[k] = samples[k].gray[i];
    values.sort((a, b) => a - b);
    median[i] = values[Math.floor(values.length / 2)];
  }
  return { width, height, gray: median };
}

function basicMetrics(sample, median) {
  const { width: w, height: h, gray } = sample;
  let sum = 0;
  let sum2 = 0;
  let gradient = 0;
  let laplacian = 0;
  let edgePixels = 0;
  let courtEdges = 0;
  let courtPixels = 0;
  let netEdges = 0;
  let netPixels = 0;
  let changed = 0;
  let changedLower = 0;
  const changedCells = new Set();
  const cellW = Math.max(1, Math.floor(w / 16));
  const cellH = Math.max(1, Math.floor(h / 9));

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const value = gray[i];
      sum += value;
      sum2 += value * value;
      if (median && Math.abs(value - median.gray[i]) > 0.16) {
        changed++;
        if (y > h * 0.35) changedLower++;
        changedCells.add(`${Math.floor(x / cellW)}:${Math.floor(y / cellH)}`);
      }
      if (x > 0 && x < w - 1 && y > 0 && y < h - 1) {
        const gx = gray[i + 1] - gray[i - 1];
        const gy = gray[i + w] - gray[i - w];
        const mag = Math.hypot(gx, gy);
        gradient += mag;
        laplacian += Math.abs(4 * value - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w]);
        if (mag > 0.16) edgePixels++;
        // Court lines live mostly in the lower two thirds. Long straight
        // floor markings contribute many oriented edges there; a close-up
        // or a wall does not.
        if (y > h * 0.32) {
          courtPixels++;
          if (mag > 0.13 && Math.abs(gy) > Math.abs(gx) * 0.35) courtEdges++;
        }
        // Net tape/posts/antennae: strong edges in the central horizontal
        // band, both orientations. This is evidence, not detection.
        if (y > h * 0.18 && y < h * 0.58 && x > w * 0.08 && x < w * 0.92) {
          netPixels++;
          if (mag > 0.18) netEdges++;
        }
      }
    }
  }

  const pixels = w * h;
  const mean = sum / pixels;
  const variance = Math.max(0, sum2 / pixels - mean * mean);
  return {
    brightness: mean,
    contrast: Math.sqrt(variance),
    sharpness: laplacian / pixels,
    gradient: gradient / pixels,
    edgeDensity: edgePixels / pixels,
    courtEdgeDensity: courtPixels ? courtEdges / courtPixels : 0,
    netEdgeDensity: netPixels ? netEdges / netPixels : 0,
    changedFraction: median ? changed / pixels : 0,
    changedLowerFraction: median ? changedLower / pixels : 0,
    changedCells: changedCells.size,
  };
}

export function scoreFrameSample(sample, median = null) {
  const m = basicMetrics(sample, median);
  // Declared criteria, each 0..1. Occlusion is deliberately not "empty is
  // best": a readable reference still shows athletes spread on court, so
  // both a crowded cluster and a completely empty frame lose a little.
  const brightness = 1 - clamp01(Math.abs(m.brightness - 0.48) / 0.38);
  const contrast = ramp(m.contrast, 0.06, 0.24);
  const sharpness = ramp(m.sharpness, 0.02, 0.12);
  const court = ramp(m.courtEdgeDensity, 0.04, 0.18);
  const net = ramp(m.netEdgeDensity, 0.03, 0.17);
  const changed = m.changedFraction;
  const occlusion = changed < 0.015
    ? 0.72
    : changed <= 0.16
      ? 1 - Math.abs(changed - 0.075) / 0.16
      : clamp01(1 - (changed - 0.16) / 0.22);
  const spread = m.changedCells === 0 ? 0.65 : ramp(m.changedCells, 8, 42);
  const criteria = {
    campo: Number(court.toFixed(3)),
    nitidezza: Number(sharpness.toFixed(3)),
    occlusioni: Number(clamp01(occlusion * 0.72 + spread * 0.28).toFixed(3)),
    rete: Number(net.toFixed(3)),
    luminosita: Number(clamp01(brightness * 0.72 + contrast * 0.28).toFixed(3)),
  };
  const score = criteria.campo * 0.30
    + criteria.nitidezza * 0.22
    + criteria.occlusioni * 0.20
    + criteria.rete * 0.16
    + criteria.luminosita * 0.12;
  const reasons = [];
  if (criteria.campo >= 0.62) reasons.push('righe campo visibili');
  if (criteria.nitidezza >= 0.62) reasons.push('nitida');
  if (criteria.occlusioni >= 0.68) reasons.push('atlete sparse');
  if (criteria.rete >= 0.58) reasons.push('rete/pali leggibili');
  if (criteria.luminosita >= 0.68) reasons.push('luce buona');
  if (!reasons.length) reasons.push('miglior compromesso nei primi secondi');
  return {
    score: Number(score.toFixed(4)),
    criteria,
    reasons,
    metrics: Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Number(v.toFixed(5))])),
  };
}

// A WebView that cannot decode the codec still fires loadedmetadata and
// hands the canvas black frames. Those are not frames: never score them.
export function isBlankSample(sample) {
  const gray = sample?.gray;
  if (!gray?.length) return true;
  let sum = 0, sum2 = 0;
  for (let i = 0; i < gray.length; i++) { sum += gray[i]; sum2 += gray[i] * gray[i]; }
  const mean = sum / gray.length;
  const contrast = Math.sqrt(Math.max(0, sum2 / gray.length - mean * mean));
  return mean < 0.01 && contrast < 0.01;
}

export function rankFrameSuggestions(samples, { limit = 5, minGapSeconds = 4 } = {}) {
  const usable = (samples || []).filter(s => Number.isFinite(s?.t) && s?.gray && !isBlankSample(s));
  if (!usable.length) return [];
  const median = medianGray(usable);
  const scored = usable.map(sample => ({ t: sample.t, thumbnail: sample.thumbnail || '', ...scoreFrameSample(sample, median) }));
  scored.sort((a, b) => b.score - a.score || a.t - b.t);
  const chosen = [];
  for (const candidate of scored) {
    if (chosen.some(item => Math.abs(item.t - candidate.t) < minGapSeconds)) continue;
    chosen.push(candidate);
    if (chosen.length >= limit) break;
  }
  return chosen.sort((a, b) => a.t - b.t).map((item, index) => ({ ...item, rank: index + 1 }));
}

export function frameScanFeedback(stage, done = 0, total = 0, scanSeconds = FRAME_SCAN_SECONDS) {
  const fraction = total > 0 ? clamp01(done / total) : null;
  const stages = {
    preparing: ['Preparo la ricerca dei fotogrammi…', 0, `Analizzo solo i primi ${Math.round(scanSeconds)} secondi, miniature leggere su CPU.`],
    sampling: ['Cerco immagini leggibili…', fraction === null ? null : fraction * 0.86, total ? `${done} di ${total} miniature · campo, nitidezza, occlusioni, rete, luce` : ''],
    ranking: ['Ordino le proposte migliori…', 0.94, 'Confronto ogni fotogramma con il fondo mediano.'],
    done: ['Proposte pronte: scegli tu la foto.', 1, 'Clicca una miniatura oppure scorri liberamente con la barra sotto il video.'],
    cancelled: ['Ricerca fotogrammi annullata.', fraction, 'Puoi scegliere il fotogramma con la barra sotto il video.'],
    error: ['Ricerca automatica non riuscita.', fraction, 'Puoi scegliere il fotogramma con la barra sotto il video.'],
  };
  const [text, value, detail] = stages[stage] || stages.preparing;
  return {
    title: 'Fotogrammi ottimali',
    stage: text,
    fraction: value,
    detail,
    state: stage === 'done' ? 'done' : stage === 'cancelled' ? 'cancelled' : stage === 'error' ? 'error' : 'running',
  };
}

export function formatFrameTime(seconds) {
  const value = Math.max(0, Number(seconds) || 0);
  const minutes = Math.floor(value / 60);
  const rest = value - minutes * 60;
  return minutes ? `${minutes}:${rest.toFixed(1).padStart(4, '0')}` : `${rest.toFixed(1)} s`;
}
