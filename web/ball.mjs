// Ball trajectory from the ball-grid engine (schema rallylab-ball-grid/1).
// Points are observed, estimated (short interpolation or ballistic
// bridge) or estimated with a likely net-cord touch. Estimated points
// are never presented as observed.

export function parseBall(data, {allowEmpty = false} = {}) {
  if (!data || data.schema !== 'rallylab-ball-grid/1' || !Array.isArray(data.filtered)) {
    throw Error('File palla non riconosciuto: serve un JSON rallylab-ball-grid/1.');
  }
  const points = data.filtered
    .filter(p => p && Number.isFinite(p.t) && Number.isFinite(p.x) && Number.isFinite(p.y))
    .map(p => ({
      t: p.t, x: p.x, y: p.y,
      score: Number.isFinite(p.score) ? p.score : null,
      estimated: !!p.estimated,
      net_touch: !!p.net_touch,
    }))
    .sort((a, b) => a.t - b.t);
  if (!points.length && !allowEmpty) throw Error('Il file palla non contiene punti.');
  return {
    schema: 'rallylab-ball/1',
    source_schema: data.schema,
    model_sha256: data.model_sha256 || null,
    time_reference: data.time_reference ?? null,
    start: data.start ?? points[0].t,
    end: data.end ?? points[points.length - 1].t,
    observed: points.filter(p => !p.estimated).length,
    estimated: points.filter(p => p.estimated && !p.net_touch).length,
    net_touch: points.filter(p => p.net_touch).length,
    points,
  };
}

// Nearest ball point to time t, only within half a frame at 30 fps
// by default: a gap in the trajectory stays a gap.
export function ballAt(ball, t, tolerance = 1 / 60) {
  if (!ball?.points?.length) return null;
  let lo = 0, hi = ball.points.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (ball.points[mid].t < t) lo = mid + 1; else hi = mid;
  }
  const candidates = [ball.points[lo], ball.points[lo - 1]].filter(Boolean);
  const best = candidates.reduce((a, b) => Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a);
  return Math.abs(best.t - t) <= tolerance ? best : null;
}

// Trail of points up to t, for drawing the recent flight.
export function ballTrail(ball, t, seconds = 0.7) {
  if (!ball?.points?.length) return [];
  return ball.points.filter(p => p.t <= t + 1 / 60 && p.t >= t - seconds);
}

export function ballLabel(point) {
  if (!point) return '';
  if (point.net_touch) return 'Palla stimata, possibile tocco del nastro';
  return point.estimated ? 'Palla stimata (ponte balistico)' : 'Palla osservata';
}

// The wizard generates every trajectory in the whole video. The engine
// accepts at most 300 s per command, so longer videos run in sequential
// chunks and their points are merged on the same project clock.
export function ballChunks(start, end, maxSeconds = 240) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    throw Error('Durata video non valida per la traiettoria palla.');
  }
  const chunks = [];
  for (let from = start; from < end - 1e-9; from += maxSeconds) {
    chunks.push({start: from, end: Math.min(end, from + maxSeconds)});
  }
  return chunks;
}

export function mergeBall(parts, start, end) {
  const byTime = new Map();
  for (const part of parts) {
    for (const point of part.points) {
      const key = Math.round(point.t * 30);
      const previous = byTime.get(key);
      // At a chunk boundary an observed point wins over an estimated one.
      if (!previous || (previous.estimated && !point.estimated)) byTime.set(key, point);
    }
  }
  const points = [...byTime.values()].sort((a, b) => a.t - b.t);
  if (!points.length) throw Error('Nessuna traiettoria palla trovata nel video.');
  return {
    schema: 'rallylab-ball/1',
    source_schema: 'rallylab-ball-grid/1',
    model_sha256: parts.find(part => part.model_sha256)?.model_sha256 || null,
    time_reference: parts[0]?.time_reference ?? null,
    start, end, complete: true,
    observed: points.filter(p => !p.estimated).length,
    estimated: points.filter(p => p.estimated && !p.net_touch).length,
    net_touch: points.filter(p => p.net_touch).length,
    segments: ballSegments(points),
    points,
  };
}

// A segment is a continuous run of ball points; a gap over 0.2 s starts
// a new trajectory segment. Used for explicit progress feedback.
export function ballSegments(points, maxGapSeconds = 0.2) {
  let segments = 0, previous = null;
  for (const point of [...points].sort((a, b) => a.t - b.t)) {
    if (previous === null || point.t - previous > maxGapSeconds) segments++;
    previous = point.t;
  }
  return segments;
}

// Persistent pause/resume state for chunked ball generation. Completed
// chunk indices are stored with the work, so resuming later never
// recomputes a finished chunk; points already found stay in analysis.ball.
export function ballProgress(start, end, chunks, doneChunks = [], paused = false) {
  return {
    schema: 'rallylab-ball-progress/1',
    start, end,
    total_chunks: chunks.length,
    done_chunks: [...new Set(doneChunks)].filter(i => Number.isInteger(i) && i >= 0 && i < chunks.length).sort((a, b) => a - b),
    paused: !!paused,
  };
}

export function ballResumePlan(progress, start, end, chunks) {
  const all = chunks.map((_, i) => i);
  if (!progress || progress.schema !== 'rallylab-ball-progress/1'
      || Math.abs(progress.start - start) > 0.1 || Math.abs(progress.end - end) > 0.1
      || progress.total_chunks !== chunks.length || !Array.isArray(progress.done_chunks)) {
    return { done: [], remaining: all, paused: false };
  }
  const done = [...new Set(progress.done_chunks)]
    .filter(i => Number.isInteger(i) && i >= 0 && i < chunks.length).sort((a, b) => a - b);
  return { done, remaining: all.filter(i => !done.includes(i)), paused: !!progress.paused };
}
