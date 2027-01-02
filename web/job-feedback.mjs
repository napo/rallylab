// One accessible progress bar for every model job in the current wizard
// step. Pure formatting/state helpers are exported for tests; the DOM
// controller only renders state and never blocks the rest of the UI.

export const MODEL_NAMES = {
  'rfdetr-nano-quantized': 'RF-DETR persone',
  'vballnet-gridv3': 'VballNet palla',
};

export function clampFraction(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(1, Math.max(0, n));
}

export function formatBytes(bytes) {
  const n = Number(bytes);
  if (!Number.isFinite(n) || n < 0) return '';
  if (n < 1024) return `${Math.round(n)} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = n / 1024;
  let unit = units[0];
  for (let i = 1; i < units.length && value >= 1024; i++) {
    value /= 1024;
    unit = units[i];
  }
  return `${value.toLocaleString('it-IT', { maximumFractionDigits: 1 })} ${unit}`;
}

export function modelFeedback(payload, overallFraction = null) {
  const name = MODEL_NAMES[payload?.id] || payload?.id || 'Modello';
  const fraction = clampFraction(overallFraction ?? payload?.fraction);
  const downloaded = formatBytes(payload?.downloaded);
  const total = formatBytes(payload?.total);
  const size = downloaded && total ? `${downloaded} di ${total}` : '';
  switch (payload?.state) {
    case 'preparing':
      return { title: 'Preparazione modelli', stage: `Controllo ${name} nella cache…`, fraction, detail: 'Se manca, lo scarico una sola volta e verifico SHA-256.', state: 'running' };
    case 'downloading':
      return { title: 'Download modelli', stage: `Scarico ${name}…`, fraction, detail: size, state: 'running' };
    case 'verifying':
      return { title: 'Verifica modelli', stage: `Verifico SHA-256 di ${name}…`, fraction, detail: size, state: 'running' };
    case 'cached':
      return { title: 'Modelli pronti', stage: `${name} già in cache, SHA verificata.`, fraction, detail: '', state: 'running' };
    case 'ready':
      return { title: 'Modelli pronti', stage: `${name} pronto, SHA verificata.`, fraction, detail: '', state: 'running' };
    case 'cancelled':
      return { title: 'Download annullato', stage: `${name} non è stato installato.`, fraction, detail: 'Puoi riprovare quando vuoi.', state: 'cancelled' };
    case 'error':
      return { title: 'Download non riuscito', stage: `${name} non è pronto.`, fraction, detail: 'Riprova oppure installalo da file locale nelle Avanzate.', state: 'error' };
    default:
      return { title: 'Preparazione modelli', stage: `Preparo ${name}…`, fraction, detail: '', state: 'running' };
  }
}

export function formatDurationIt(seconds) {
  const s = Number(seconds);
  if (!Number.isFinite(s) || s < 0) return '';
  if (s < 55) return `circa ${Math.max(5, Math.round(s / 5) * 5)} s`;
  if (s < 3600) return `circa ${Math.max(1, Math.round(s / 60))} min`;
  const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60);
  return m ? `circa ${h} h ${String(m).padStart(2, '0')} min` : `circa ${h} h`;
}

// Honest remaining-time estimate from the measured frame rate over a
// recent window. Returns null until enough work has been measured, so
// the UI says "stima in corso" instead of inventing a number.
export function createEtaTracker({ windowMs = 30000, minDone = 60, minElapsedMs = 3000 } = {}) {
  const samples = [];
  return {
    update(done, total, nowMs = Date.now()) {
      done = Number(done); total = Number(total);
      if (!Number.isFinite(done) || !Number.isFinite(total) || total <= 0 || done < 0) return null;
      if (!samples.length || done > samples[samples.length - 1].done) samples.push({ done, at: nowMs });
      while (samples.length > 2 && nowMs - samples[0].at > windowMs) samples.shift();
      const first = samples[0], last = samples[samples.length - 1];
      const elapsedMs = last.at - first.at, measured = last.done - first.done;
      if (done < minDone || elapsedMs < minElapsedMs || measured <= 0) return null;
      const ratePerSecond = measured / (elapsedMs / 1000);
      const remainingSeconds = Math.max(0, total - done) / ratePerSecond;
      return {
        ratePerSecond,
        remainingSeconds,
        text: `${formatDurationIt(remainingSeconds)} rimanenti (stima da ${Math.round(ratePerSecond)} fotogrammi/s misurati)`,
      };
    },
  };
}

export function jobFeedback(payload) {
  const job = payload?.job;
  const title = job === 'person' ? 'Ricerca delle persone'
    : job === 'ball' ? 'Traiettoria della palla'
      : job === 'yolo' ? 'YOLO · analisi video'
        : 'Elaborazione modello';
  const frames = Number(payload?.frames);
  const total = Number(payload?.total);
  const frameDetail = Number.isFinite(frames) && Number.isFinite(total) && total > 0
    ? `${frames} di ${total} fotogrammi` : '';
  const stages = {
    preparing: 'Preparazione del modello…',
    selecting: 'Preparo il video già scelto…',
    decoding: 'Leggo il video…',
    inference: job === 'ball' ? 'Cerco la palla nei fotogrammi…'
      : job === 'person' ? 'Cerco le persone…'
        : 'Analizzo i fotogrammi…',
    filtering: job === 'ball' ? 'Ripulisco la traiettoria e stimo i tratti nascosti…'
      : 'Filtro e ordinamento dei risultati…',
    applying: 'Inserisco i risultati nel passo corrente…',
    done: 'Fatto.',
    cancelled: 'Operazione annullata.',
    error: 'Operazione non riuscita.',
  };
  return {
    title,
    stage: stages[payload?.stage] || stages.inference,
    fraction: clampFraction(payload?.fraction),
    detail: payload?.detail || frameDetail,
    state: payload?.stage === 'done' ? 'done'
      : payload?.stage === 'cancelled' ? 'cancelled'
        : payload?.stage === 'error' ? 'error' : 'running',
  };
}

export function courtFeedback(stage, done = 0, total = 0) {
  const fraction = total > 0 ? clampFraction(done / total) : null;
  const stages = {
    preparing: ['Preparazione del rilievo…', null, ''],
    sampling: [`Campiono il video per togliere le atlete…`, fraction, total ? `${done} di ${total} fotogrammi` : ''],
    median: ['Ricostruisco il campo senza persone…', 0.78, 'Le persone in movimento spariscono dal pavimento.'],
    fitting: ['Adatto il campo 18×9 m alle righe…', 0.88, 'Trasversali 0 · 6 · 9 · 12 · 18 m, parallele.'],
    net: ['Rilevo il rettangolo della rete…', 0.95, 'Nastro all’altezza confermata, fondo telo 1 m sotto.'],
    done: ['Proposta pronta: controllala e conferma.', 1, 'Resta una bozza finché non confermi.'],
    cancelled: ['Rilievo annullato.', fraction, 'La proposta precedente resta modificabile.'],
    error: ['Rilievo automatico non riuscito.', fraction, 'Puoi correggere la proposta generica con zoom.'],
  };
  const [text, value, detail] = stages[stage] || stages.preparing;
  return {
    title: 'Ricerca del campo',
    stage: text,
    fraction: value,
    detail,
    state: stage === 'done' ? 'done' : stage === 'cancelled' ? 'cancelled' : stage === 'error' ? 'error' : 'running',
  };
}

export function createJobFeedback(elements) {
  const { root, title, stage, bar, percent, detail, live, cancel } = elements;
  let currentFraction = null;
  let lastAnnouncement = '';
  let cancelHandler = null;

  function render(next) {
    const fraction = clampFraction(next.fraction);
    // A running job never moves backwards because a later phase reports a
    // smaller local fraction; terminal states keep the reached position,
    // except done which is always 100%.
    if (next.state === 'done') currentFraction = 1;
    else if (fraction !== null) {
      currentFraction = currentFraction === null ? fraction : Math.max(currentFraction, fraction);
    }
    root.hidden = false;
    root.dataset.state = next.state || 'running';
    title.textContent = next.title || 'Elaborazione';
    stage.textContent = next.stage || '';
    detail.textContent = next.detail || '';
    if (currentFraction === null) {
      bar.removeAttribute('value');
      percent.textContent = '…';
      bar.setAttribute('aria-valuetext', next.stage || 'In corso');
    } else {
      bar.value = currentFraction;
      const pct = Math.round(currentFraction * 100);
      percent.textContent = `${pct}%`;
      bar.setAttribute('aria-valuetext', `${pct}% · ${next.stage || ''}`);
    }
    bar.setAttribute('aria-label', `${next.title || 'Elaborazione'}: ${next.stage || ''}`);
    // Screen readers hear phase changes and coarse milestones, not every
    // downloaded chunk or frame.
    const milestone = currentFraction === null ? '' : String(Math.floor(currentFraction * 4));
    const announcement = `${next.title}|${next.stage}|${next.state === 'running' ? milestone : next.state}`;
    if (announcement !== lastAnnouncement) {
      lastAnnouncement = announcement;
      live.textContent = `${next.title}. ${next.stage}${currentFraction === null ? '' : ` ${Math.round(currentFraction * 100)}%.`}`;
    }
  }

  return {
    start(next, onCancel = null) {
      currentFraction = null;
      lastAnnouncement = '';
      cancelHandler = onCancel;
      cancel.hidden = !onCancel;
      cancel.disabled = false;
      cancel.textContent = 'Annulla';
      render({ state: 'running', ...next });
    },
    update(next) {
      if (next.state && next.state !== 'running') cancel.hidden = true;
      render(next);
    },
    finish(next) {
      cancel.hidden = true;
      cancelHandler = null;
      render(next);
    },
    setCancelling() {
      cancel.disabled = true;
      cancel.textContent = 'Annullamento…';
      render({ title: title.textContent, stage: 'Annullamento in corso…', fraction: currentFraction, detail: detail.textContent, state: 'running' });
    },
    async requestCancel() {
      if (!cancelHandler || cancel.disabled) return;
      this.setCancelling();
      await cancelHandler();
    },
    hide() {
      root.hidden = true;
      cancel.hidden = true;
      cancelHandler = null;
      currentFraction = null;
      lastAnnouncement = '';
    },
    get visible() { return !root.hidden; },
  };
}
