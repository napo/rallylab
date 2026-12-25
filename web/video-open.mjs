// Diagnosing a video the WebView cannot play. The browser only reports a
// generic MediaError; the useful facts are the file the user chose, its
// container/type and whether this WebView claims it can play that type.
// A file can be perfectly valid (FFmpeg reads it) while the WebView lacks
// the codec: HEVC in MOV/MP4 and most MKV/AVI on Linux WebKitGTK are the
// classic cases. Never blame the file without saying what was seen.

export function formatBytes(size) {
  if (!Number.isFinite(size) || size < 0) return 'dimensione sconosciuta';
  if (size < 1024) return `${size} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = size / 1024, unit = units[0];
  for (let i = 1; i < units.length && value >= 1024; i++) { value /= 1024; unit = units[i]; }
  return `${value.toFixed(value >= 100 ? 0 : 1).replace('.', ',')} ${unit}`;
}

export function fileExtension(name = '') {
  const match = /\.([a-z0-9]{2,5})$/i.exec(name.trim());
  return match ? match[1].toLowerCase() : '';
}

const CODEC_HINTS = {
  mov: 'I MOV spesso contengono HEVC/H.265, che questa WebView potrebbe non decodificare.',
  mkv: 'Il contenitore MKV di solito non è riproducibile direttamente nella WebView.',
  avi: 'Il contenitore AVI di solito non è riproducibile direttamente nella WebView.',
  mp4: 'Un MP4 può contenere HEVC/H.265 o AV1 invece di H.264: il contenitore è giusto, il codec potrebbe no.',
  m4v: 'Un M4V può contenere HEVC/H.265 invece di H.264.',
  webm: 'Un WebM può usare VP9/AV1, non sempre decodificati da questa WebView.',
  ts: 'Il contenitore TS di solito non è riproducibile direttamente nella WebView.',
  mts: 'Il contenitore MTS delle videocamere di solito non è riproducibile direttamente nella WebView.',
};

const ERROR_MEANINGS = {
  1: 'caricamento interrotto',
  2: 'errore di lettura del file',
  3: 'decodifica fallita: codec non supportato o file danneggiato',
  4: 'formato o codec non supportato da questa WebView',
};

// file: {name, size, type}; errorCode: video.error?.code;
// canPlay: result of video.canPlayType(file.type) ('' | 'maybe' | 'probably');
// desktop: true inside the Tauri app, where the FFmpeg fallback exists.
export function describeVideoError({ file, errorCode, canPlay = '', desktop = false } = {}) {
  const name = file?.name || 'file senza nome';
  const ext = fileExtension(name);
  const type = file?.type || 'tipo non dichiarato dal sistema';
  const meaning = ERROR_MEANINGS[errorCode] || 'errore non specificato dalla WebView';
  const parts = [
    `Non riesco a riprodurre “${name}” (${formatBytes(file?.size)}, ${type}${ext ? `, .${ext}` : ''}).`,
    `La WebView dice: ${meaning}${errorCode ? ` (codice ${errorCode})` : ''}.`,
  ];
  if (CODEC_HINTS[ext]) parts.push(CODEC_HINTS[ext]);
  if (file?.type && canPlay === '') parts.push('Questa WebView dichiara di non saper riprodurre questo tipo.');
  if (desktop) parts.push('Il file può essere valido: uso fotogrammi FFmpeg su richiesta, senza copia intera del video. L’originale non viene toccato.');
  else parts.push('Prova un MP4 con codec H.264, oppure apri il file nell’app desktop, dove FFmpeg può convertirlo.');
  return parts.join(' ');
}

// A single black frame is not proof that the WebView cannot decode the
// original: the first frame can legitimately be black, and seeking can
// transiently paint black. Conversion is justified only by a verified
// MediaError decode/format failure, or by black samples at several
// distinct times.
// A decoded-looking surface can still be uniformly black (WebKitGTK
// does this for some valid H.264 files). Court detection must never run
// on such an image or report a finished proposal over it.
export function isBlankImageData(image) {
  const data = image?.data;
  if (!data?.length) return true;
  let sum = 0, sumSq = 0, count = 0;
  const step = Math.max(4, Math.floor(data.length / 4096 / 4) * 4);
  for (let i = 0; i + 2 < data.length; i += step) {
    const y = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    sum += y; sumSq += y * y; count++;
  }
  if (!count) return true;
  const mean = sum / count;
  const variance = Math.max(0, sumSq / count - mean * mean);
  return mean < 12 && Math.sqrt(variance) < 8;
}

export function verifiedDecodeFailure({errorCode, blackSampleTimes = []} = {}) {
  if (errorCode === 3 || errorCode === 4) return true;
  const distinct = new Set(blackSampleTimes.filter(t => Number.isFinite(t)).map(t => Math.round(t * 10) / 10));
  return distinct.size >= 3;
}

// One automatic conversion attempt per file. Applying the converted
// result must never reset the attempt counter: if the converted result
// also fails, we stop with a diagnostic instead of converting/reloading
// in a loop. A valid cached conversion is reused by the caller; this
// tracker only governs attempts.
export function createProxyAttemptTracker() {
  const attempts = new Map();
  const keyOf = file => `${file?.name || ''}:${file?.size || 0}`;
  return {
    begin(file) {
      const key = keyOf(file);
      if (attempts.has(key)) return false;
      attempts.set(key, {attempts: 1, applied: false, failed: false});
      return true;
    },
    applyVideoProxy(file) {
      const state = attempts.get(keyOf(file));
      if (state) state.applied = true; // deliberately keeps attempts=1
      return state?.attempts || 0;
    },
    fail(file) {
      const state = attempts.get(keyOf(file));
      if (state) state.failed = true;
      return state?.attempts || 0;
    },
    state(file) { return attempts.get(keyOf(file)) || null; },
  };
}
