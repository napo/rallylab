import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  frameSampleTimes,
  frameScanFeedback,
  grayscaleFromImage,
  isBlankSample,
  rankFrameSuggestions,
  scoreFrameSample,
} from '../web/frame-suggestions.mjs';

function image(width = 96, height = 54, paint = () => 128) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const value = paint(x, y);
    const i = (y * width + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = value;
    data[i + 3] = 255;
  }
  return { width, height, data };
}

function courtImage({ athletes = [], blur = false, dark = false } = {}) {
  return image(160, 90, (x, y) => {
    let value = dark ? 28 : 118 + Math.round(y * 0.55);
    // Floor lines in the lower part and a net band with posts.
    if (y > 34 && (Math.abs(y - (42 + x * 0.08)) < 1.4 || Math.abs(y - (72 - x * 0.04)) < 1.4 || Math.abs(x - 18 - y * 0.35) < 1.4 || Math.abs(x - 142 + y * 0.22) < 1.4)) value = 238;
    if (Math.abs(y - 30) < 1.6 || Math.abs(x - 24) < 1.6 && y > 18 && y < 48 || Math.abs(x - 136) < 1.6 && y > 18 && y < 48) value = 245;
    for (const [ax, ay] of athletes) if (Math.abs(x - ax) < 3 && y > ay && y < ay + 18) value = 35;
    if (blur) value = Math.round(value * 0.72 + 64);
    return value;
  });
}

test('scan is bounded to the opening and light on CPU', () => {
  const times = frameSampleTimes(1562);
  assert.equal(times[0], 0);
  assert.equal(times.at(-1), 120);
  assert.ok(times.length <= 61);
  assert.deepEqual(frameSampleTimes(2), [0, 0.487, 0.975, 1.462, 1.95]);
  assert.deepEqual(frameSampleTimes(0), []);
});

test('declared criteria prefer a sharp lit court with spread athletes', () => {
  const spread = [[30, 48], [55, 42], [82, 50], [108, 43], [130, 52]];
  const samples = [
    { t: 0, ...grayscaleFromImage(courtImage({ athletes: spread })) },
    { t: 10, ...grayscaleFromImage(courtImage({ athletes: spread.map(([x, y]) => [x + 2, y]) })) },
    { t: 20, ...grayscaleFromImage(courtImage({ athletes: spread.map(([x, y]) => [x - 2, y]) })) },
    { t: 30, ...grayscaleFromImage(image(160, 90, () => 92)) },
    { t: 40, ...grayscaleFromImage(courtImage({ athletes: spread, blur: true, dark: true })) },
  ];
  const ranked = rankFrameSuggestions(samples, { limit: 3, minGapSeconds: 4 });
  assert.ok([0, 10, 20].includes(ranked[0].t));
  assert.ok(ranked[0].score > scoreFrameSample(samples[3]).score);
  assert.deepEqual(Object.keys(ranked[0].criteria), ['campo', 'nitidezza', 'occlusioni', 'rete', 'luminosita']);
  assert.ok(ranked[0].reasons.length >= 1);
});

test('ranking keeps suggestions separated in time and sorted for clicking', () => {
  const good = grayscaleFromImage(courtImage({ athletes: [[35, 48], [80, 44], [125, 50]] }));
  const samples = [0, 1, 2, 10, 20].map(t => ({ t, ...good, thumbnail: `thumb-${t}` }));
  const ranked = rankFrameSuggestions(samples, { limit: 5, minGapSeconds: 4 });
  assert.deepEqual(ranked.map(item => item.t), [0, 10, 20]);
  assert.equal(ranked[0].thumbnail, 'thumb-0');
});

test('feedback names criteria, progress and user choice', () => {
  assert.match(frameScanFeedback('sampling', 30, 61).detail, /campo, nitidezza, occlusioni, rete, luce/);
  assert.equal(frameScanFeedback('sampling', 61, 61).fraction, 0.86);
  assert.match(frameScanFeedback('done').stage, /scegli tu/);
  assert.equal(frameScanFeedback('cancelled').state, 'cancelled');
});

test('wizard puts navigation under the video and suggestions in Fotogramma', async () => {
  const html = await readFile(new URL('../web/tracking.html', import.meta.url), 'utf8');
  const ui = await readFile(new URL('../web/tracking-workflow-ui.mjs', import.meta.url), 'utf8');
  assert.match(html, /id="wfVideoNav"[^>]*aria-label="Navigazione video"/);
  assert.match(html, /id="wfFrameScrub" type="range"/);
  assert.match(html, /id="wfFrameSuggestions"/);
  assert.ok(html.indexOf('id="wfPhotoSurface"') < html.indexOf('id="wfVideoNav"'));
  assert.match(ui, /frameSampleTimes\(mediaDuration\(\)\)/);
  assert.match(ui, /rankFrameSuggestions\(samples/);
  assert.match(ui, /frameScanFeedback\('sampling'/);
});

test('black decoder frames are never proposed', () => {
  const black = { t: 0, ...grayscaleFromImage(image(160, 90, () => 0)) };
  const court = { t: 4, ...grayscaleFromImage(courtImage()) };
  assert.equal(isBlankSample(black), true);
  assert.equal(isBlankSample(court), false);
  assert.deepEqual(rankFrameSuggestions([black, { ...black, t: 4 }, { ...black, t: 8 }]), []);
  assert.ok(rankFrameSuggestions([black, court]).every(item => item.t === 4));
});
