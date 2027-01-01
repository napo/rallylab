import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read=name=>readFile(new URL('../web/'+name,import.meta.url),'utf8');

test('root entry is the Home screen itself, demo 3D on top, no old landing',async()=>{
 const index=await read('index.html');
 assert.match(index,/Demo 3D/);
 assert.doesNotMatch(index,/Inizia il wizard/);
 for(const label of ['Nuova analisi da video','Apri lavoro JSON','Continua l’ultimo lavoro','⌂ Home'])
  assert.ok(index.includes(label),label);
 assert.match(index,/id="wfBrand" class="brand" href="\.\/"/);
 assert.match(index,/<section id="wfSource" class="source-panel" hidden/); // Home only at first paint
 assert.doesNotMatch(index,/Indica i quattro angoli|Indica gli angoli sul video/);
 for(const step of ['Video','Fotogramma','Campo','Persone','Palla','Scambio','Tocchi','Riepilogo'])
  assert.ok(index.includes(step),step);
 const tracking=await read('tracking.html');
 assert.match(tracking,/location\.replace\('\.\/'\+location\.search\+location\.hash\)/);
 assert.doesNotMatch(tracking,/wfHomeScreen|Inizia il wizard/);
 const ui=await read('tracking-workflow-ui.mjs');
 assert.match(ui,/\$\('wfHome'\)\.onclick=goHome/);
 assert.match(ui,/brand\.onclick=goHome/);
});

test('tracking page: eight visible steps, people includes identity and position, court proposal and ball are own steps, advanced closed',async()=>{
 const html=await read('index.html');
 for(const step of ['1 Video','2 Fotogramma','3 Campo','4 Persone','5 Palla','6 Scambio','7 Tocchi','8 Riepilogo'])
  assert.ok(html.includes(step),step);
 assert.match(html,/class="demo3d" href="replay\.html"/);
 assert.match(html,/id="wfCourtTask"/);
 assert.match(html,/Trascina solo ciò che è fuori posto/);
 assert.match(html,/Ripristina proposta rilevata/);
 assert.match(html,/id="wfBallTask"/);
 assert.match(html,/<details id="wfAdvanced" class="advanced" hidden>/);
 assert.doesNotMatch(html,/Indica i quattro angoli/);
});

test('net tape drawn at confirmed height; ball status is persistent and immediate',async()=>{
 const html=await readFile(new URL('../web/index.html',import.meta.url),'utf8');
 const ui=await readFile(new URL('../web/tracking-workflow-ui.mjs',import.meta.url),'utf8');
 assert.match(html,/facoltativa e spenta di default/);
 assert.match(html,/id="wfNetEnabled" type="checkbox"/);
 assert.doesNotMatch(html,/id="wfNetEnabled"[^>]*checked/);
 assert.match(html,/id="wfNet0"/);
 assert.match(html,/id="wfBallStatus"/);
 assert.match(ui,/netGeometry\(points,netH,detectedNet\)/);
 assert.match(ui,/if\(netEnabled\(\)\)\{try\{net=detectNet\(image,proposal\.points,netH\)/);
 assert.match(ui,/Rete rilevata/);
 assert.match(ui,/Nastro rete/);
 assert.match(ui,/Premuto: preparo il calcolo/);
 assert.match(ui,/✓ Fatto:/);
 assert.match(ui,/Traiettorie pronte — rigenera/);
});

test('court legend is minimal and weak net is not presented as good',async()=>{
 const html=await read('index.html');const ui=await read('tracking-workflow-ui.mjs');
 assert.match(html,/court-legend/);
 for(const t of ['Nastro rete','Fondo telo','Linea centrale del campo','Linee dei 3 m','Laterali e fondi','Antenne'])assert.ok(html.includes(t),t);
 assert.match(ui,/netDrawSegments/);
 assert.match(ui,/Rete debole, non fidarti/);
 assert.match(ui,/Rete da verificare/);
});

test('net optional off by default: no auto detection/drawing, bridges declared unconstrained',async()=>{
 const html=await read('index.html');const ui=await read('tracking-workflow-ui.mjs');
 const wf=await read('tracking-workflow.mjs');
 assert.match(html,/Attiva rilevamento e disegno della rete \(facoltativo\)/);
 assert.match(html,/ponti balistici sono calcolati senza vincolo rete/);
 assert.match(ui,/net_enabled===true/);
 assert.match(ui,/if\(netEnabled\(\)\)\{/);
 assert.match(ui,/Rete facoltativa spenta: nessun rilevamento o disegno rete/);
 assert.match(ui,/Ponti balistici senza vincolo rete \(rete facoltativa spenta\)/);
 assert.match(wf,/net_enabled:w\.net_enabled===true/);
 assert.match(wf,/net:w\.net_enabled===true&&w\.fieldDraft\?\.net/);
});

test('desktop video: original first, FFmpeg stills on demand, no whole copy',async()=>{
 const ui=await readFile(new URL('../web/tracking-workflow-ui.mjs',import.meta.url),'utf8');
 const html=await read('index.html');
 const rust=await readFile(new URL('../src-tauri/src/main.rs',import.meta.url),'utf8');
 const conf=await readFile(new URL('../src-tauri/tauri.conf.json',import.meta.url),'utf8');
 assert.match(ui,/Scegli il video nella finestra di sistema/);
 assert.match(ui,/pick_video_source/);
 assert.match(ui,/Provo l’originale diretto/);
 assert.match(ui,/extract_video_frames/);
 assert.match(ui,/nessuna copia intera/i);
 assert.match(ui,/Scelta annullata: non è cambiato nulla/);
 assert.match(ui,/Fotogrammi e proposte già presenti non vengono cancellati/);
 assert.doesNotMatch(ui,/prepareVideoProxy|pick_and_prepare_video_proxy|proxy_path/);
 assert.match(ui,/probeBlackFrames/);
 assert.match(ui,/verifiedDecodeFailure/);
 assert.match(ui,/proxyAttempts\.begin/);
 assert.match(ui,/applyVideoProxy\(sourceFile\); \/\/ keeps attempts=1/);
 assert.match(ui,/Conversione già tentata per questo file: mi fermo, niente cicli/);
 assert.match(ui,/token!==videoJobToken/);
 assert.doesNotMatch(rust,/make_video_proxy|proxy2\.mp4|libx264/);
 assert.match(rust,/FRAME_CACHE_LIMIT_BYTES:u64=64\*1024\*1024/);
 assert.match(rust,/clear_video_frame_cache/);
 assert.match(rust,/legacy whole-video proxies/);
 assert.match(html,/wfClearFrameCache/);
 assert.match(conf,/frame-cache/);
 assert.doesNotMatch(conf,/video-cache/);
});

test('court proposal loads chosen still first and never finishes on black',async()=>{
 const ui=await read('tracking-workflow-ui.mjs');
 assert.match(ui,/async function ensureChosenStill\(frame\)/);
 assert.match(ui,/const chosenStill=await ensureChosenStill\(f\);\s+if\(courtCancelRequested\)/);
 assert.match(ui,/carico lo still reale con FFmpeg prima della proposta campo/);
 assert.match(ui,/fotogrammi reali insufficienti per il fondo mediano/);
 assert.match(ui,/Nessuna proposta campo su fotogramma nero/);
 assert.match(ui,/Fotogramma scelto non caricato/);
 assert.match(ui,/courtBackground=\{time:frame\.t,source:nativeFrame\.image,kind:'ffmpeg-still'\}/);
 assert.match(ui,/median-including-chosen-still/);
 assert.match(ui,/background_time:chosenStill\.time/);
 assert.match(ui,/bgSource\?\.naturalWidth/);
 assert.match(ui,/Bozza geometrica non ancora rilevata.*Conferma campo è disabilitata/);
 assert.match(ui,/courtBackground\?\.time!==currentFrame\(analysis\)\?\.t/);
});

test('desktop frame suggestions use FFmpeg stills with detailed failure',async()=>{
 const ui=await read('tracking-workflow-ui.mjs');
 assert.match(ui,/loadNativeScanImages/);
 assert.match(ui,/if\(window\.__TAURI__\)\{/); // desktop scan always native stills, never asset video on canvas
 assert.match(ui,/one bad timestamp must/);
 assert.match(ui,/still FFmpeg insufficienti/);
 assert.match(ui,/Ricerca fotogrammi ottimali non riuscita/);
 assert.match(ui,/miniature leggibili su/);
 assert.match(ui,/frameScanFor=null;const detail=/);
 // Asset-protocol stills taint the canvas on Linux WebKitGTK
 // ("The operation is insecure", 0 readable thumbnails): native
 // stills must load from same-origin data URLs, scan and court alike.
 assert.match(ui,/loadNativeStill\(frame\)/);
 assert.match(ui,/frames\.map\(f=>loadNativeStill\(f\)\)/);
 assert.doesNotMatch(ui,/loadImage\(window\.__TAURI__\.core\.convertFileSrc\(f/);
 // Tainted asset video must switch to FFmpeg stills, not be read as
 // "not black"; canvas failures report phase + source kind, no base64.
 assert.match(ui,/videoCanvasState\(\)==='tainted'/);
 assert.match(ui,/readCanvasPixels\(ctx,w,h,'scansione-fotogramma',scanSource\)/);
 assert.match(ui,/readCanvasPixels\(ctx,w,h,'fondo-mediano-campo',medianSource\)/);
 assert.match(ui,/sorgente canvas=/);
 const serve=await read('../scripts/serve.mjs');
 assert.match(serve,/Cache-Control','no-store'/);
});

test('person panels: expandable answers, Non partecipa al gioco, wide detections, camera and team A half',async()=>{
 const html=await read('index.html');
 const css=await read('tracking-workflow.css');
 for(const id of ['wfPanelParticipation','wfPanelIdentity','wfPanelPosition','wfAllDetections','wfDetectionsPanel','wfCameraView','wfTeamAHalf','wfPersonProgress'])
  assert.ok(html.includes(`id="${id}"`),id);
 assert.match(html,/Partecipa al gioco\?/);
 assert.match(html,/Non partecipa al gioco/);
 assert.match(html,/arbitro, staff, panchina/);
 assert.match(html,/Tutte le rilevazioni \(0\)/);
 assert.match(html,/Metà campo iniziale della Squadra A/);
 assert.doesNotMatch(html,/6 Identità/);
 assert.match(css,/\.detections-panel\{[^}]*width:min\(560px/);
 assert.match(css,/\.people-list-wide button\{font-size:14px/);
 assert.doesNotMatch(css.slice(css.indexOf('Person panels without further compression')),/max-height:44px/);
});

test('manual map rotation controls, external team legends, reserved person footer',async()=>{
 const html=await read('index.html');
 const css=await read('tracking-workflow.css');
 const ui=await read('tracking-workflow-ui.mjs');
 for(const id of ['wfMapRotate','wfMapRotateCcw','wfMapRotateCw','wfMapRotateReset','wfPhotoNames','wfMapNames'])
  assert.ok(html.includes(`id="${id}"`),id);
 assert.match(html,/↶ Ruota 90°/);assert.match(html,/↷ Ruota 90°/);
 assert.match(html,/Ripristina orientamento/);
 // Rotate bar is outside the map surface, before it in the panel.
 assert.ok(html.indexOf('id="wfMapRotate"')<html.indexOf('id="wfMapSurface"'));
 // Team names are legends, not canvas text over people/court.
 assert.doesNotMatch(ui,/drawHalfLabels/);
 assert.match(ui,/updateTeamLegends/);
 // Scrollable scheda ends above a reserved footer: no sticky overlap.
 assert.ok(html.indexOf('class="person-scroll"')<html.indexOf('class="person-footer"'));
 assert.ok(html.indexOf('id="wfPartAthlete"')<html.indexOf('class="person-footer"'));
 assert.ok(html.indexOf('id="wfPrevPerson"')>html.indexOf('class="person-footer"'));
 assert.ok(html.indexOf('id="wfSaveNextPerson"')>html.indexOf('class="person-footer"'));
 assert.match(css,/\.person-scroll\{overflow-y:auto[^}]*min-height:0/);
 assert.match(css,/\.person-footer\{flex:0 0 auto/);
 assert.match(css,/\.person-footer \.person-nav\{position:static/);
 assert.match(css,/\.person-footer \.person-actions\{position:static/);
});

test('ball step frame reclaims map column space',async()=>{
 const css=await read('tracking-workflow.css');
 const ui=await read('tracking-workflow-ui.mjs');
 assert.match(css,/#workflowRoot\[data-step=ball\] \.workspace\{[^}]*grid-template-columns:minmax\(0,1fr\)/);
 assert.match(css,/#workflowRoot\[data-step=ball\] \.photo-panel\{[^}]*height:100%/);
 // Inline person-step sizes cleared when leaving person review.
 assert.match(ui,/wfPhotoPanel','wfMapPanel','wfTask/);
 assert.match(ui,/el\.style\.width='';el\.style\.height=''/);
});

test('next player moves and zooms photo onto them',async()=>{
 const ui=await read('tracking-workflow-ui.mjs');
 assert.match(ui,/function advanceAndFocus/);
 assert.match(ui,/focusPerson\(currentPerson\(analysis\)\)/);
 for(const id of ['wfSaveNextPerson','wfPrevPerson','wfSkipPerson','wfPositionUnknown'])
  assert.ok(ui.includes(id),id);
 assert.ok((ui.match(/advanceAndFocus\(/g)||[]).length>=3);
});
