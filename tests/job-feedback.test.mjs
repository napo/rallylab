import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  clampFraction,
  courtFeedback,
  createJobFeedback,
  formatBytes,
  jobFeedback,
  modelFeedback,
  createEtaTracker,
  formatDurationIt,
} from '../web/job-feedback.mjs';

test('model feedback names preparation, download, SHA and terminal states', () => {
  assert.match(modelFeedback({ id: 'rfdetr-nano-quantized', state: 'preparing' }).stage, /Controllo RF-DETR/);
  const downloading = modelFeedback({
    id: 'vballnet-gridv3', state: 'downloading', downloaded: 2_360_089, total: 4_720_178, fraction: 0.5,
  }, 0.25);
  assert.equal(downloading.fraction, 0.25);
  assert.match(downloading.stage, /Scarico VballNet/);
  assert.match(downloading.detail, /MB di .*MB/);
  assert.match(modelFeedback({ id: 'vballnet-gridv3', state: 'verifying' }).stage, /SHA-256/);
  assert.equal(modelFeedback({ id: 'x', state: 'error' }).state, 'error');
  assert.equal(modelFeedback({ id: 'x', state: 'cancelled' }).state, 'cancelled');
});

test('job feedback covers decode, inference, filtering, done, error and cancel', () => {
  assert.match(jobFeedback({ job: 'person', stage: 'decoding' }).stage, /Leggo il video/);
  assert.match(jobFeedback({ job: 'person', stage: 'inference', frames: 1, total: 3 }).detail, /1 di 3/);
  assert.match(jobFeedback({ job: 'ball', stage: 'filtering' }).stage, /tratti nascosti/);
  assert.match(jobFeedback({ job: 'yolo', stage: 'inference' }).title, /YOLO/);
  assert.equal(jobFeedback({ job: 'ball', stage: 'done' }).state, 'done');
  assert.equal(jobFeedback({ job: 'ball', stage: 'error' }).state, 'error');
  assert.equal(jobFeedback({ job: 'ball', stage: 'cancelled' }).state, 'cancelled');
});

test('court feedback reports sampling, median, fitting and correction', () => {
  assert.equal(courtFeedback('sampling', 3, 9).fraction, 1 / 3);
  assert.match(courtFeedback('median').stage, /campo senza persone/);
  assert.match(courtFeedback('fitting').detail, /18×9|0 · 6 · 9 · 12 · 18/);
  assert.match(courtFeedback('done').stage, /controllala e conferma/);
});

function fakeElement() {
  return {
    hidden: true,
    disabled: false,
    textContent: '',
    value: 0,
    dataset: {},
    attributes: {},
    setAttribute(name, value) { this.attributes[name] = value; },
    removeAttribute(name) { delete this.attributes[name]; if (name === 'value') delete this.value; },
  };
}

test('bar is monotonic, accessible, cancellable and announces milestones only', async () => {
  const elements = {
    root: fakeElement(), title: fakeElement(), stage: fakeElement(), bar: fakeElement(),
    percent: fakeElement(), detail: fakeElement(), live: fakeElement(), cancel: fakeElement(),
  };
  let cancels = 0;
  const feedback = createJobFeedback(elements);
  feedback.start({ title: 'VballNet · palla', stage: 'Preparazione…', fraction: 0 }, async () => { cancels++; });
  assert.equal(elements.root.hidden, false);
  assert.equal(elements.cancel.hidden, false);
  feedback.update({ title: 'VballNet · palla', stage: 'Inferenza…', fraction: 0.6, detail: '180 di 300 fotogrammi', state: 'running' });
  const announcement = elements.live.textContent;
  feedback.update({ title: 'VballNet · palla', stage: 'Inferenza…', fraction: 0.61, detail: '183 di 300 fotogrammi', state: 'running' });
  assert.equal(elements.live.textContent, announcement, 'same milestone does not spam live region');
  feedback.update({ title: 'VballNet · palla', stage: 'Filtro…', fraction: 0.2, state: 'running' });
  assert.equal(elements.bar.value, 0.61, 'bar never moves backwards');
  assert.match(elements.bar.attributes['aria-valuetext'], /61%/);
  await feedback.requestCancel();
  assert.equal(cancels, 1);
  assert.equal(elements.cancel.disabled, true);
  feedback.finish({ title: 'VballNet · palla', stage: 'Operazione annullata.', fraction: null, state: 'cancelled' });
  assert.equal(elements.root.dataset.state, 'cancelled');
  assert.equal(elements.cancel.hidden, true);
});

test('wizard has one feedback bar moved into the current step', async () => {
  const html = await readFile(new URL('../web/index.html', import.meta.url), 'utf8');
  const ui = await readFile(new URL('../web/tracking-workflow-ui.mjs', import.meta.url), 'utf8');
  assert.equal((html.match(/id="wfJobFeedback"/g) || []).length, 1);
  assert.match(html, /id="wfJobBar"[^>]*aria-label/);
  assert.match(html, /id="wfJobLive"[^>]*aria-live="polite"/);
  assert.doesNotMatch(html, /wfModelProgress/);
  assert.match(ui, /placeJobFeedback\(p\)/);
  assert.match(ui, /calibrate:\$\('wfCourtTask'\),person:\$\('wfPersonTask'\),ball:\$\('wfBallTask'\)/);
  assert.match(ui, /feedbackBar\.start\(courtFeedback/);
  assert.match(ui, /modelFeedback\(p,overall\)/);
  assert.match(ui, /jobFeedback\(payload\)/);
});

test('fraction and byte formatting are bounded and readable', () => {
  assert.equal(clampFraction(-1), 0);
  assert.equal(clampFraction(2), 1);
  assert.equal(clampFraction('nope'), null);
  assert.match(formatBytes(28_826_010), /MB/);
});

test('ETA is honest: null until measured, then from measured frame rate', () => {
  const eta = createEtaTracker();
  assert.equal(eta.update(10, 7200, 0), null, 'too little measured work');
  assert.equal(eta.update(100, 7200, 1000), null, 'too short a window');
  const estimate = eta.update(414, 7200, 11000);
  assert.ok(estimate.ratePerSecond > 30 && estimate.ratePerSecond < 45);
  assert.match(estimate.text, /circa \d+ min rimanenti \(stima da \d+ fotogrammi\/s misurati\)/);
  assert.equal(formatDurationIt(30), 'circa 30 s');
  assert.equal(formatDurationIt(240), 'circa 4 min');
  assert.equal(formatDurationIt(3900), 'circa 1 h 05 min');
});

test('hourglass animates only while running and respects reduced motion; details closed', async () => {
  const html = await readFile(new URL('../web/index.html', import.meta.url), 'utf8');
  const css = await readFile(new URL('../web/tracking-workflow.css', import.meta.url), 'utf8');
  assert.match(html, /class="hourglass"[^>]*aria-hidden="true"/);
  assert.doesNotMatch(html, /\.gif/);
  assert.match(css, /data-state=running\] \.hourglass\{animation:hourglass-flip/);
  assert.match(css, /prefers-reduced-motion:reduce\)\{\.job-feedback\[data-state=running\] \.hourglass\{animation:none\}/);
  assert.ok((html.match(/<details class="step-details">/g) || []).length >= 4, 'secondary info in closed details');
  assert.doesNotMatch(html, /<details class="step-details" open/);
  assert.match(html, /aria-pressed="false">Mostra tutte le etichette/);
});

test('ball pause/resume wiring: pause button, Riprendi, persistent progress', async () => {
  const html = await readFile(new URL('../web/index.html', import.meta.url), 'utf8');
  const ui = await readFile(new URL('../web/tracking-workflow-ui.mjs', import.meta.url), 'utf8');
  assert.match(html, /id="wfPauseBall"[^>]*>⏸ Pausa/);
  assert.match(html, /id="wfRestartBall"/);
  assert.match(ui, /analysis\.ball_progress=ballProgress\(start,end,chunks,doneChunks,ballPauseRequested\)/);
  assert.match(ui, /Riprendi traiettorie/);
  assert.match(ui, /for\(chunkIndex of plan\.remaining\)/);
});
