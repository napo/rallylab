// RF-DETR person proposals for the wizard Persona step.
// Proposals are never identities: the user confirms each person, and
// referees/bench are excluded with the existing "Non è un giocatore" flow.

const finite01 = n => Number.isFinite(n) && n >= 0 && n <= 1;

export function parsePersonProposals(json) {
  if (!json || json.schema !== 'rallylab-person-proposals/1' || !Array.isArray(json.frames))
    throw Error('File proposte persone non valido (schema rallylab-person-proposals/1 atteso).');
  const frames = json.frames.map(f => {
    if (!Number.isFinite(f?.t) || !Array.isArray(f.people)) throw Error('Fotogramma proposte non valido.');
    const people = f.people.map(p => {
      if (!Array.isArray(p?.bbox) || p.bbox.length !== 4 || !p.bbox.every(finite01)
        || p.bbox[2] <= p.bbox[0] || p.bbox[3] <= p.bbox[1] || !finite01(p.score))
        throw Error('Proposta persona non valida.');
      return { bbox: [...p.bbox], point: [(p.bbox[0] + p.bbox[2]) / 2, p.bbox[3]], score: p.score };
    });
    return { t: f.t, people };
  }).sort((a, b) => a.t - b.t);
  if (!frames.length) throw Error('Nessun fotogramma nelle proposte.');
  return { schema: json.schema, model_id: json.model_id ?? null, model_sha256: json.model_sha256 ?? null,
    step_seconds: Number.isFinite(json.step_seconds) ? json.step_seconds : null,
    time_reference: json.time_reference ?? null, frames };
}

export function proposalsAt(proposals, t, tolerance = null) {
  // Same-frame only: a proposal half a second away is another instant and
  // its boxes visibly shift against the still. Generated proposals carry
  // the exact frame time; 40 ms only absorbs timestamp rounding.
  const tol = tolerance ?? 0.04;
  let best = null;
  for (const f of proposals.frames) {
    const d = Math.abs(f.t - t);
    if (d <= tol && (!best || d < best.d)) best = { frame: f, d };
  }
  return best?.frame ?? null;
}

const iou = (a, b) => {
  const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[2], b[2]), y2 = Math.min(a[3], b[3]);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const area = r => Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]);
  const union = area(a) + area(b) - inter;
  return union > 0 ? inter / union : 0;
};

const center = bbox => [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2];
// Same-frame regeneration only: an excluded detection must not come back as
// new when the model box shifts a little. This association is deliberately
// local to this frame; exclusions never propagate across frames by proximity.
const sameExcludedDetection = (q, p) => {
  const box = q.exclusion?.bbox ?? q.bbox;
  if (!box) return false;
  if (iou(box, p.bbox) > 0.25) return true;
  const [ax, ay] = center(box), [bx, by] = center(p.bbox);
  const tolerance = Math.max(0.03, Math.min(box[2] - box[0], p.bbox[2] - p.bbox[0]) / 2);
  return Math.hypot(ax - bx, ay - by) <= tolerance;
};

// Merge proposals into one workflow frame without touching confirmed people.
// Duplicates (IoU > 0.5 with an existing box) are skipped, never overwritten.
export function applyPersonProposals(frame, proposalFrame) {
  if (!frame || !Array.isArray(frame.people) || !proposalFrame) throw Error('Fotogramma non valido.');
  if (!Number.isFinite(frame.t) || !Number.isFinite(proposalFrame.t) || Math.abs(proposalFrame.t - frame.t) > 0.04)
    throw Error(`Proposte a ${proposalFrame.t} s non applicabili al fotogramma ${frame.t} s: sarebbero spostate rispetto alla foto.`);
  let added = 0, skipped = 0, suppressedExcluded = 0;
  for (const p of proposalFrame.people) {
    if (frame.people.some(q => q.non_player && sameExcludedDetection(q, p))) { skipped++; suppressedExcluded++; continue; }
    if (frame.people.some(q => q.bbox && iou(q.bbox, p.bbox) > 0.5)) { skipped++; continue; }
    let id = 1;
    while (frame.people.some(q => q.id === `R${id}`)) id++;
    frame.people.push({ id: `R${id}`, track: null, bbox: [...p.bbox], point: [...p.point],
      identity: null, identity_source: 'unknown', source: 'rfdetr_proposal', score: p.score,
      proposal_t: proposalFrame.t, proposal_delta_seconds: proposalFrame.t - frame.t });
    added++;
  }
  return { added, skipped, suppressedExcluded };
}
