import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read=name=>readFile(new URL('../web/'+name,import.meta.url),'utf8');

test('entry is the clean wizard, demo 3D on top, never four corners from zero',async()=>{
 const index=await read('index.html');
 assert.match(index,/Demo 3D/);
 assert.match(index,/Inizia il wizard/);
 assert.doesNotMatch(index,/Indica i quattro angoli|Indica gli angoli sul video/);
 for(const step of ['Video','Fotogramma','Campo','Persona','Palla','Identità','Controlla'])
  assert.ok(index.includes(step),step);
 assert.match(index,/<details class="advanced">/);
});

test('tracking page: seven visible steps, court proposal and ball are own steps, advanced closed',async()=>{
 const html=await read('tracking.html');
 for(const step of ['1 Video','2 Fotogramma','3 Campo','4 Persona','5 Palla','6 Identità','7 Controlla'])
  assert.ok(html.includes(step),step);
 assert.match(html,/class="demo3d" href="replay\.html"/);
 assert.match(html,/id="wfCourtTask"/);
 assert.match(html,/Non segnare gli angoli da zero/);
 assert.match(html,/Ripristina proposta rilevata/);
 assert.match(html,/id="wfBallTask"/);
 assert.match(html,/<details id="wfAdvanced" class="advanced">/);
 assert.doesNotMatch(html,/Indica i quattro angoli/);
});

test('net tape drawn at confirmed height; ball status is persistent and immediate',async()=>{
 const html=await readFile(new URL('../web/tracking.html',import.meta.url),'utf8');
 const ui=await readFile(new URL('../web/tracking-workflow-ui.mjs',import.meta.url),'utf8');
 assert.match(html,/rileva il rettangolo della rete/);
 assert.match(html,/id="wfNet0"/);
 assert.match(html,/id="wfBallStatus"/);
 assert.match(ui,/netGeometry\(points,netH,detectedNet\)/);
 assert.match(ui,/detectNet\(image,proposal\.points,netH\)/);
 assert.match(ui,/Rete rilevata/);
 assert.match(ui,/Nastro rete/);
 assert.match(ui,/Premuto: preparo il calcolo/);
 assert.match(ui,/✓ Fatto:/);
 assert.match(ui,/Traiettorie pronte — rigenera/);
});

test('court legend is minimal and weak net is not presented as good',async()=>{
 const html=await read('tracking.html');const ui=await read('tracking-workflow-ui.mjs');
 assert.match(html,/court-legend/);
 for(const t of ['Nastro rete','Fondo telo','Centrale sotto rete','Linee dei 3 m','Laterali e fondi','Antenne'])assert.ok(html.includes(t),t);
 assert.match(ui,/netDrawSegments/);
 assert.match(ui,/Rete debole, non fidarti/);
 assert.match(ui,/Rete da verificare/);
});
