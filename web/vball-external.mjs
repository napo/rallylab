// Bidirectional adapter between RallyLab detections (rallylab-detections/1)
// and the vball-external-2 interchange format of kairsato/Volleyball-Metrics.
//
// Honesty rules, mirroring both projects:
// - unassigned detections are exported without a person id, never guessed;
// - imported identity bindings stay proposals, never human observations;
// - anything RallyLab cannot represent (rallies, actions, pose) is preserved
//   under `external_import` instead of being silently dropped.
import {validateAnalysis} from './tracking.mjs';
import {createAthletes} from './athletes.mjs';
import {homography, project, COURT} from './project.mjs';

export const VBALL_FORMAT = 'vball-external-2';
const ACCEPTED = ['vball-external-1', VBALL_FORMAT];
const CORNERS = ['near_left', 'near_right', 'far_right', 'far_left'];
const LANDMARKS = new Set(['near_left','near_right','near3_left','near3_right','mid_left','mid_right','far3_left','far3_right','far_left','far_right','net_left','net_right','netb_left','netb_right','ant_left','ant_right']);
const ACTIONS = {serve:'serve', pass:'receive', set:'set', spike:'attack', block:'block', dig:'dig', freeball:'attack'};

const isBox = b => Array.isArray(b) && b.length === 4 && b.every(x => Number.isFinite(x) && x >= 0 && x <= 1) && b[0] < b[2] && b[1] < b[3];
const ms = t => Math.round(t * 1000);

// Inverse of a 3x3 homography stored row-major, or null when singular.
function invert(h) {
  const [a,b,c,d,e,f,g,i,j] = h;
  const A = e*j - f*i, B = f*g - d*j, C = d*i - e*g;
  const det = a*A + b*B + c*C;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-15) return null;
  return [A, c*i-b*j, b*f-c*e, B, a*j-c*g, c*d-a*f, C, b*g-a*i, a*e-b*d].map(x => x / det);
}

// Court corner points in the picture, from explicit points or by inverting
// the calibration homography. Null when they fall outside the picture.
function courtPoints(points, calibration) {
  let pts = points;
  if (!pts && calibration) {
    const inv = invert(calibration);
    if (!inv) return null;
    try { pts = COURT.map(c => project(inv, c)); } catch { return null; }
  }
  if (!Array.isArray(pts) || pts.length !== 4) return null;
  if (pts.some(p => !Array.isArray(p) || p.length !== 2 || p.some(x => !Number.isFinite(x) || x < -0.05 || x > 1.05))) return null;
  return Object.fromEntries(CORNERS.map((name, i) => [name, [...pts[i]]]));
}

export function rallylabToVball(analysis, options = {}) {
  validateAnalysis(analysis);
  const notes = [];
  const athletes = analysis.athletes || null;
  const numericId = new Map();
  const people = [];
  if (athletes) {
    for (const p of athletes.players) {
      const id = (p.team === 'far' ? 6 : 0) + p.rotation_slot;
      numericId.set(p.id, id);
      people.push({
        id,
        name: p.jersey ? `${p.team} #${p.jersey}` : p.id,
        team: p.team === 'far' ? 2 : 1,
        source: athletes.observations.some(o => o.athlete_id === p.id && o.source === 'human') ? 'manual' : 'model',
      });
    }
  }
  const calibration = athletes?.calibration || options.calibration || null;
  const foot = bbox => {
    if (!calibration) return undefined;
    try {
      const [x, y] = project(calibration, [(bbox[0] + bbox[2]) / 2, bbox[3]]);
      return x >= -1 && x <= 10 && y >= -1 && y <= 19 ? [x, y] : undefined;
    } catch { return undefined; }
  };

  const players = [];
  const bound = new Set();
  if (athletes) {
    for (const o of athletes.observations) {
      if (o.track_id === null || !o.bbox) continue;
      const frame = analysis.frames[o.frame];
      if (!frame) continue;
      bound.add(`${o.frame}/${o.track_id}`);
      const row = {t_ms: ms(frame.t), id: numericId.get(o.athlete_id), box: [...o.bbox]};
      const at = foot(o.bbox); if (at) row.at_m = at;
      players.push(row);
    }
    if (players.length) notes.push('Player rows come from RallyLab athlete observations; human bindings and IoU proposals are not distinguished per row in vball-external-2.');
  }
  let unassigned = 0;
  analysis.frames.forEach((frame, index) => {
    for (const d of frame.detections) {
      if (d.class_id !== 0 || bound.has(`${index}/${d.track_id}`)) continue;
      if (analysis.identities?.[d.track_id]?.excluded) continue;
      const row = {t_ms: ms(frame.t), box: [...d.bbox]};
      const at = foot(d.bbox); if (at) row.at_m = at;
      players.push(row); unassigned++;
    }
  });
  if (unassigned) notes.push(`${unassigned} person detections are exported without an id: RallyLab has not assigned them to an athlete, and they may include referees or spectators.`);
  players.sort((a, b) => a.t_ms - b.t_ms || (a.id ?? 99) - (b.id ?? 99));

  const ball = [];
  for (const frame of analysis.frames) {
    for (const d of frame.detections) {
      if (d.class_id === 32) ball.push({t_ms: ms(frame.t), x: (d.bbox[0] + d.bbox[2]) / 2, y: (d.bbox[1] + d.bbox[3]) / 2});
    }
  }
  if (ball.length) notes.push('Ball sightings are centres of generic COCO sports-ball boxes, not a validated volleyball detector.');

  const actions = [];
  const rows = Array.isArray(options.evidence) ? options.evidence : options.evidence?.rows || [];
  for (const r of rows) {
    if (!ACTIONS[r.action] || r.contact_status !== 'confirmed' || r.action_status !== 'confirmed') continue;
    const action = {t_ms: ms(r.t), action: ACTIONS[r.action], source: 'manual'};
    if (athletes && r.jersey && (r.team === 'near' || r.team === 'far')) {
      const p = athletes.players.find(p => p.team === r.team && p.jersey === r.jersey);
      if (p) action.player = numericId.get(p.id);
    }
    actions.push(action);
  }
  if (rows.length && !actions.length) notes.push('No evidence row was a confirmed, classifiable touch, so no actions are exported.');

  const points = courtPoints(options.calibrationPoints || options.project?.calibration?.points, calibration);
  const out = {
    _notes: notes,
    format: VBALL_FORMAT,
    video: analysis.video_name,
    tool: options.tool || `RallyLab${analysis.model_sha256 ? ` (model sha256 ${analysis.model_sha256.slice(0, 12)})` : ''}`,
    players, ball, rallies: options.rallies || [], actions,
  };
  if (analysis.width && analysis.height) {
    out.picture = {width: analysis.width, height: analysis.height};
    if (options.videoFps) out.picture.fps = options.videoFps;
  }
  if (people.length) out.people = people;
  if (points) {
    out.court = {points};
    if (options.netHeightM) out.court.net_height_m = options.netHeightM;
  }
  return out;
}

export function validateVball(x) {
  const errors = [];
  if (!x || !ACCEPTED.includes(x.format)) errors.push(`format must be ${VBALL_FORMAT}`);
  for (const [i, p] of (x?.people || []).entries()) {
    if (!Number.isInteger(p.id) || p.id < 0) errors.push(`people[${i}].id must be a non-negative integer`);
    if (p.team !== undefined && ![1, 2].includes(p.team)) errors.push(`people[${i}].team must be 1 or 2`);
  }
  for (const [i, p] of (x?.players || []).entries()) {
    if (!Number.isFinite(p.t_ms) || p.t_ms < 0) errors.push(`players[${i}].t_ms must be >= 0`);
    if (p.box !== undefined && !isBox(p.box)) errors.push(`players[${i}].box must be [x1,y1,x2,y2] fractions in 0..1`);
  }
  for (const [i, b] of (x?.ball || []).entries()) {
    if (!Number.isFinite(b.t_ms) || b.t_ms < 0 || ![b.x, b.y].every(v => Number.isFinite(v) && v >= -0.05 && v <= 1.05)) errors.push(`ball[${i}] is not a picture fraction at a valid time`);
  }
  for (const name of Object.keys(x?.court?.points || {})) {
    if (!LANDMARKS.has(name)) errors.push(`court.points.${name} is not a court landmark`);
  }
  if (errors.length) throw Error(`Invalid vball-external file:\n${errors.slice(0, 8).join('\n')}`);
  return x;
}

export function vballToRallylab(external, options = {}) {
  validateVball(external);
  const warnings = [];
  const fromMs = options.fromMs ?? -Infinity, toMs = options.toMs ?? Infinity;
  const inRange = t => t >= fromMs && t < toMs;
  const playerRows = (external.players || []).filter(p => p.box && inRange(p.t_ms));
  const ballRows = (external.ball || []).filter(b => inRange(b.t_ms));
  const times = [...new Set([...playerRows, ...ballRows].map(r => Math.round(r.t_ms)))].sort((a, b) => a - b);
  if (!times.length) throw Error('No player boxes or ball sightings in the selected interval.');
  if (times.length > 4000) throw Error(`${times.length} sampled frames exceed the RallyLab limit of 4000. Select an interval with fromMs/toMs (about ${Math.floor(4000 / Math.max(1, times.length / ((times.at(-1) - times[0]) / 1000 || 1)))} seconds at this sampling rate).`);

  const deltas = times.slice(1).map((t, i) => t - times[i]).filter(d => d > 0).sort((a, b) => a - b);
  const median = deltas.length ? deltas[Math.floor(deltas.length / 2)] : 1000;
  const fps = Math.min(30, Math.max(1, 1000 / median));
  const frameIndex = new Map(times.map((t, i) => [t, i]));
  const frames = times.map(t => ({t: t / 1000, detections: []}));

  const people = new Map((external.people || []).map(p => [p.id, p]));
  const identities = {};
  let anonymous = 0;
  for (const p of playerRows) {
    const frame = frames[frameIndex.get(Math.round(p.t_ms))];
    let trackId = p.id;
    if (!Number.isInteger(trackId) || trackId < 1) { trackId = 100000 + (++anonymous); }
    if (frame.detections.some(d => d.track_id === trackId)) {
      warnings.push(`Duplicate person id ${p.id} at ${p.t_ms} ms: kept as a separate provisional track.`);
      trackId = 200000 + (++anonymous);
    }
    const detection = {track_id: trackId, bbox: [...p.box], class_id: 0};
    if (p.at_m) detection.at_m = [...p.at_m];
    if (p.keypoints) detection.keypoints = p.keypoints;
    if (p.keypoints_m) detection.keypoints_m = p.keypoints_m;
    frame.detections.push(detection);
    const person = people.get(p.id);
    if (person && !identities[trackId]) {
      identities[trackId] = {team: person.team === 1 ? 'near' : person.team === 2 ? 'far' : 'unknown', jersey: null, excluded: false, source: 'vball-external-2', name: person.name || null};
    }
  }
  if (anonymous) warnings.push(`${anonymous} rows had no usable person id and received provisional track ids with no continuity.`);

  let ballSeq = 0;
  for (const b of ballRows) {
    const frame = frames[frameIndex.get(Math.round(b.t_ms))];
    const r = options.ballRadius ?? 0.01;
    const bbox = [Math.max(0, b.x - r), Math.max(0, b.y - r), Math.min(1, b.x + r), Math.min(1, b.y + r)];
    if (bbox[0] >= bbox[2] || bbox[1] >= bbox[3]) continue;
    const detection = {track_id: 900000 + (++ballSeq), bbox, class_id: 32};
    if (b.pos_m) detection.pos_m = [...b.pos_m];
    frame.detections.push(detection);
  }
  if (ballRows.length) warnings.push('Ball boxes are synthetic squares around the imported centre points; RallyLab has no ball radius from vball-external-2.');

  // Athlete registry: first six people of each team become the six slots.
  // Imported bindings are proposals to review, not human observations.
  const athletes = createAthletes();
  const slotOf = new Map();
  for (const [team, label] of [[1, 'near'], [2, 'far']]) {
    const members = [...people.values()].filter(p => p.team === team).sort((a, b) => a.id - b.id);
    if (members.length > 6) warnings.push(`Team ${team} has ${members.length} people; only the first six ids occupy RallyLab slots, the rest stay unbound detections.`);
    members.slice(0, 6).forEach((p, i) => slotOf.set(p.id, `${label}-${i + 1}`));
  }
  for (const p of playerRows) {
    const athleteId = slotOf.get(p.id);
    if (!athleteId || !Number.isInteger(p.id) || p.id < 1) continue;
    const index = frameIndex.get(Math.round(p.t_ms));
    if (athletes.observations.some(o => o.frame === index && (o.athlete_id === athleteId || o.track_id === p.id))) continue;
    athletes.observations.push({frame: index, athlete_id: athleteId, track_id: p.id, bbox: [...p.box], source: 'iou_proposal'});
  }
  const corners = CORNERS.map(name => external.court?.points?.[name]);
  if (corners.every(Boolean)) {
    try { athletes.calibration = homography(corners); } catch { warnings.push('Court corners are not a convex quadrilateral; calibration not imported.'); }
  }

  const start = times[0] / 1000;
  const analysis = {
    schema: 'rallylab-detections/1',
    video_name: options.videoName || external.video || 'video.mp4',
    video_size: options.videoSize ?? 0,
    width: external.picture?.width || null,
    height: external.picture?.height || null,
    has_audio: null,
    start, end: Math.max(start + 1 / fps, times.at(-1) / 1000 + 1 / fps), fps,
    frames, identities, athletes, corrections: [],
    warnings: [
      `Imported from ${external.format}${external.tool ? ` (${external.tool})` : ''}. Identity bindings are proposals to review, not confirmed athletes.`,
      'Team 1 is shown as near and team 2 as far; vball-external-2 teams do not change ends, RallyLab slots are per set.',
      ...warnings,
    ],
    external_import: {
      format: external.format, tool: external.tool || null,
      people: external.people || [], rallies: external.rallies || [],
      actions: external.actions || [], court: external.court || null,
      skeleton: external.skeleton || [],
    },
  };
  if (!options.videoSize) analysis.warnings.push('video_size is 0: set the real file size, or the Tracking view will not match this analysis to the opened video.');
  analysis.raw_frames = structuredClone(frames);
  return validateAnalysis(analysis);
}
