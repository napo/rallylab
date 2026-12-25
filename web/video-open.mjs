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
  if (desktop) parts.push('Il file può essere valido: usa “Apri con FFmpeg” qui sotto, creo una copia H.264 riproducibile e continuo con quella. L’originale non viene toccato.');
  else parts.push('Prova un MP4 con codec H.264, oppure apri il file nell’app desktop, dove FFmpeg può convertirlo.');
  return parts.join(' ');
}
