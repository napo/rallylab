import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { personReviewLayout } from '../web/person-review-layout.mjs';

test('person review fits default and minimum Tauri windows side by side without distortion', () => {
  for (const [width, height] of [[1408, 760], [768, 400], [1200, 620]]) {
    const layout = personReviewLayout({ width, height, photoAspect: 960 / 540 });
    assert.ok(layout.photo.width + layout.map.width + layout.panel.width + layout.gap * 2 <= width);
    assert.ok(layout.photo.height <= height && layout.map.height <= height);
    assert.equal(layout.photo.height, layout.map.height);
    assert.ok(Math.abs(layout.photo.width / (layout.photo.height - layout.chrome) - 16 / 9) < 0.01);
    assert.ok(Math.abs(layout.map.width / (layout.map.height - layout.chrome) - 15 / 24) < 0.01);
    assert.ok(layout.panel.width >= 248 && layout.panel.height === height);
  }
});

test('person review markup keeps map beside photo, actions grouped and imports advanced', async () => {
  const html = await readFile(new URL('../web/index.html', import.meta.url), 'utf8');
  assert.ok(html.indexOf('id="wfPhotoPanel"') < html.indexOf('id="wfMapPanel"'));
  assert.ok(html.indexOf('id="wfMapPanel"') < html.indexOf('id="wfTask"'));
  assert.match(html, /class="person-actions"[\s\S]*id="wfSaveNextPerson"[\s\S]*id="wfNonPlayer"[\s\S]*id="wfRestorePerson"/);
  assert.match(html, /class="person-advanced"[\s\S]*id="wfRunPerson"[\s\S]*id="wfPersonFile"/);
  const css = await readFile(new URL('../web/tracking-workflow.css', import.meta.url), 'utf8');
  assert.match(css, /body:has\(#workflowRoot\[data-step=person\]\)[^{]*\{height:100dvh;display:flex;flex-direction:column;overflow:hidden\}/);
  assert.match(css, /\.people-list\{margin:6px 0;max-height:104px;overflow:auto/);
  assert.match(css, /\.person-actions\{position:sticky;bottom:0/);
});

test('person review surface fills panel and panel sections cannot overlap', async () => {
  const css = await readFile(new URL('../web/tracking-workflow.css', import.meta.url), 'utf8');
  // Regression: an older media query set .photo-surface{height:100px};
  // the person-step override must reset height so the frame is not a stamp.
  assert.match(css, /data-step=person\] \.photo-surface[^{]*\{position:relative;inset:auto;flex:1 1 auto;width:auto;height:auto;min-height:0\}/);
  assert.match(css, /data-step=person\] \.photo-heading[^{]*\{position:static/);
  assert.match(css, /data-step=person\] \.task-panel>section[^{]*\{flex:0 0 auto\}/);
  assert.match(css, /job-feedback\[data-state=done\] \.job-feedback-row/);
});

test('side-view horizontal map keeps its 24/15 aspect beside the photo', () => {
  const layout = personReviewLayout({ width: 1408, height: 760, photoAspect: 16 / 9, mapAspect: 24 / 15 });
  assert.ok(layout.photo.width + layout.map.width + layout.panel.width + layout.gap * 2 <= 1408);
  assert.ok(Math.abs(layout.photo.width / (layout.photo.height - layout.chrome) - 16 / 9) < 0.01);
  // The photo is the main surface; the map still has room for its 24/15 court.
  assert.ok(layout.photo.width > 650 && layout.map.width > 330);
  assert.ok(layout.map.width * 15 / 24 <= layout.map.height - layout.chrome);
});
