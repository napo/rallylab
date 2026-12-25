import test from 'node:test';
import assert from 'node:assert/strict';
import {describeVideoError, formatBytes, fileExtension} from '../web/video-open.mjs';

test('video error names the file, format, size and WebView meaning', () => {
  const text = describeVideoError({
    file: {name: 'partita.mov', size: 450_000_000, type: 'video/quicktime'},
    errorCode: 4, canPlay: '', desktop: true,
  });
  assert.match(text, /partita\.mov/);
  assert.match(text, /429 MB/);
  assert.match(text, /video\/quicktime/);
  assert.match(text, /HEVC/);
  assert.match(text, /codice 4/);
  assert.match(text, /automaticamente una copia H\.264/);
  assert.match(text, /originale non viene toccato/);
});

test('mp4 error explains container versus codec, web suggests desktop', () => {
  const text = describeVideoError({
    file: {name: 'clip.mp4', size: 7_335_361, type: 'video/mp4'},
    errorCode: 3, canPlay: 'maybe', desktop: false,
  });
  assert.match(text, /7,0 MB/);
  assert.match(text, /contenitore è giusto, il codec potrebbe no/);
  assert.match(text, /app desktop/);
  assert.doesNotMatch(text, /automaticamente una copia/);
});

test('unknown file still gets an honest message', () => {
  const text = describeVideoError({file: null, errorCode: undefined});
  assert.match(text, /file senza nome/);
  assert.match(text, /errore non specificato/);
  assert.equal(formatBytes(undefined), 'dimensione sconosciuta');
  assert.equal(fileExtension('a.B.MKV'), 'mkv');
  assert.equal(fileExtension('senza-estensione'), '');
});
