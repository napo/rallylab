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
  assert.match(text, /fotogrammi FFmpeg su richiesta, senza copia intera/);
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

import {verifiedDecodeFailure, createProxyAttemptTracker, isBlankImageData} from '../web/video-open.mjs';

test('uniform black image is blank, real court-like image is not', () => {
  const black = {data: new Uint8ClampedArray(160 * 90 * 4)};
  const court = {data: new Uint8ClampedArray(160 * 90 * 4)};
  for (let i = 0; i < court.data.length; i += 4) {
    const p = i / 4;
    court.data[i] = p % 160 < 80 ? 70 : 180;
    court.data[i + 1] = p % 160 < 80 ? 140 : 190;
    court.data[i + 2] = 200;
    court.data[i + 3] = 255;
  }
  assert.equal(isBlankImageData(black), true);
  assert.equal(isBlankImageData(court), false);
  assert.equal(isBlankImageData(null), true);
});

test('playable original: zero conversions; single black frame is not proof', () => {
  const tracker = createProxyAttemptTracker();
  const file = {name: 'part-02.mp4', size: 7_335_361};
  assert.equal(verifiedDecodeFailure({blackSampleTimes: [0]}), false);
  assert.equal(verifiedDecodeFailure({blackSampleTimes: [0, 0.04]}), false);
  assert.equal(tracker.state(file), null); // never began a conversion
});

test('unplayable original: exactly one conversion, apply does not reset it', () => {
  const tracker = createProxyAttemptTracker();
  const file = {name: 'clip.mov', size: 123};
  assert.equal(verifiedDecodeFailure({errorCode: 3}), true);
  assert.equal(verifiedDecodeFailure({blackSampleTimes: [0, 5, 10]}), true);
  assert.equal(tracker.begin(file), true);
  assert.equal(tracker.applyVideoProxy(file), 1);
  assert.equal(tracker.begin(file), false); // no second automatic attempt
  assert.equal(tracker.state(file).attempts, 1);
});

test('converted result also fails: stop, no further attempts', () => {
  const tracker = createProxyAttemptTracker();
  const file = {name: 'clip.mkv', size: 456};
  assert.equal(tracker.begin(file), true);
  tracker.applyVideoProxy(file);
  assert.equal(tracker.fail(file), 1);
  assert.equal(tracker.begin(file), false);
  assert.equal(tracker.state(file).failed, true);
});
