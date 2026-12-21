# RallyLab · handoff · 21 dicembre 2026

## Patch ChatGPT CPU-EXPERIMENT-01 — verifica locale sul branch

Istruzioni lette da `/tmp/1/ISTRUZIONI.md`; contributo in
`/tmp/1/rallylab-cpu-experiment-01.patch`, preparato sulla base `956c8dd`.
Applicato sul branch `review/cpu-experiment-01`, creato da `main` a `fcbe423`;
working tree inizialmente pulito. Il controllo della patch originale segnala
sovrapposizioni soltanto in HANDOFF e nel test dataset: preservata la correzione
Windows già pubblicata, adattata questa sezione e applicati gli altri quattro
file dopo `git apply --check` riuscito con esclusione dei due file sovrapposti.

Il benchmark CLI può conservare inferenze e ricalcolare le metriche dai riferimenti
attuali. Cache non integrata nella UI web/Tauri. Nessun peso, annotazione o sorgente
Rust modificato. Protocollo e limiti: `docs/CPU-EXPERIMENT-01.md`.

Verifiche della patch: 34 test Node e 3 test Python training passati; build web,
check Pages (35 risorse, 16 moduli, 7 video, 3 JSON) e controllo dataset passati.
Due benchmark reali sul modello e sulla clip inclusi, con cache inizialmente nuova
e output distinti: miss poi hit, codice 2 in entrambi i casi, nessun errore tecnico.
I riferimenti restano 3 / 0 completi: precisione e richiamo null, nessuna classifica.
Controllata una sola chiamata Cargo complessiva tramite wrapper che inoltra al
vero `/usr/bin/cargo`; la seconda richiesta non avvia Cargo né la rete del modello.
Confrontati i `raw_frames` tramite `initializeReview`: 6 fotogrammi identici,
conteggi persone **9,9,9,7,5,7**. Il JSON Rust della prima richiesta contiene
`frames`; la hit salva anche i campi di revisione inizializzati: confrontare i
fotogrammi normalizzati, non l'identità byte per byte dei due file JSON.
Tempi richieste: circa 5,491 s / 0,159 s; inferenza conservata circa 5,271 s,
inclusi avvio Cargo e caricamento. Non sono una misura di prestazioni release.

Artefatti locali esclusi da Git: `/tmp/rallylab-cpu-01-276bf9ja/`, con `run-1/`,
`run-2/`, `cache/`, log chiamate Cargo e `verification.json`. Nessun training,
risorsa cloud o trasferimento di video avviato. Restano aperti riferimenti completi,
confronti di modelli e misura release; non sono oggetto di questa verifica.

## Correzione del test Windows — 21 dicembre 2026

Verificati su GitHub i workflow del commit `956c8dd`: Pages, controlli training,
web, desktop Linux e smoke test del motore riusciti. Il job Windows fallisce in
`npm test` con 31 test passati e 1 fallito, prima di compilare Rust o l'installer:
https://github.com/napo/rallylab/actions/runs/50760332691/job/156637902616 .
Lo stesso passaggio falliva sul precedente commit `ca215ea`.

Causa: `tests/dataset.test.mjs` usava `URL.pathname` come percorso locale,
producendo su Windows `D:\D:\a\...\dataset.json` e l'errore `ENOENT`.
Il test usa ora `fileURLToPath()` di Node per ottenere il percorso nativo.
La correzione riguarda solo il test; motore, modello e dati restano invariati.

Verifiche locali della correzione: 32 test Node passati, build web riuscita,
controllo Pages riuscito (35 risorse, 16 moduli, 7 video, 3 JSON) e verifica
dataset riuscita (3 riferimenti evaluation, 0 completi). Il push della correzione
attiva nuovamente la matrice desktop: l'esito Windows completo richiede il
nuovo job remoto, non è dimostrato dai test Linux locali.

## Stato corrente e pubblicazione — 21 dicembre 2026

Verifica iniziale: working tree pulito, nessuna modifica locale non pubblicata e
nessun commit in anticipo o in ritardo rispetto a `origin/main`, dopo `git fetch
origin`. HEAD e origin/main coincidevano con
`ca215ea66267cf119a4f641855ca699568cdf85f`
(interfaccia guidata e documentazione già pubblicate).
Questo aggiornamento dell'handoff è l'unica modifica della sessione da pubblicare
su `main`; il suo hash sarà quello del commit che contiene questa sezione.

Cache e artefatti locali (`node_modules/`, `dist/`, target Rust, cache Python e
`src-tauri/gen/`) restano ignorati ed esclusi dal commit. Non vengono aggiunte
credenziali, configurazioni locali o video personali. I sette MP4 già tracciati
sono esclusivamente i segmenti demo e la clip di esempio documentati; nessun
nuovo video viene pubblicato.

Controlli rieseguiti con esito positivo:

- `npm test`: 32 test passati, compreso il percorso DOM di revisione/export/reimport.
- `npm run build`: build statica riuscita.
- `npm run check:pages`: 35 risorse, 16 moduli, 7 video e 3 JSON sotto `/rallylab/`,
  con risposte Range 206 per i video; non verifica playback o WebGL.
- `npm run dataset:check -- web/examples/reference/dataset.json`: hash validi,
  3 riferimenti evaluation, 0 completi, nessun dato train/validation.
- `cargo test --locked --offline --manifest-path engine/Cargo.toml`: 7 test passati.
- `cargo test --locked --offline --manifest-path src-tauri/Cargo.toml`: 1 test passato.
- `python3 -m unittest discover -s training -p 'test_*.py'`: 3 test passati.

Il primo test HTTP nella sandbox ha restituito `listen EPERM`; suite Node e
controllo Pages sono poi passati con autorizzazione alla porta HTTP locale.
Le restrizioni della sandbox hanno richiesto anche l'autorizzazione al fetch Git.

Problemi e limiti ancora aperti: prova visiva delle tre viste, playback/WebGL e
dialoghi desktop non verificati in questa sessione; riferimenti incompleti e
accuratezza del tracking non validata; pipeline GPU e nuovi modelli non validati.
Deploy e workflow remoti del nuovo commit non sono attestati dai controlli locali.
Le sezioni successive conservano dettagli e risultati storici del 20 dicembre.

**Vincolo per la prossima sessione:** nessun nuovo sviluppo sul motore, sul
modello o sui dati in questa sessione. Non sono stati avviati training, benchmark,
nuove inferenze o annotazioni. Il prossimo esperimento viene preparato nella
sessione ChatGPT; la sequenza tecnica storica in fondo non è un'autorizzazione
a eseguirlo autonomamente.

## Obiettivo e vincoli concordati

App autonoma e riproducibile, utilizzabile e sviluppabile senza questa chat.
Desktop Tauri + Rust, inferenza ONNX in Rust CPU, interfaccia web condivisa per
preparazione, revisione e correzione; Three.js soltanto per il replay separato.
L’app distribuita non richiede Python o addestramento locale.

Training separato in Python, su eventuale GPU remota già disponibile, con codice,
configurazione, dati e modelli allineati tramite commit, snapshot e checksum.
GitHub conserva codice, configurazioni, test e workflow. Nuovi modelli distribuiti
separatamente con versione, provenienza, licenza, checksum e contratto tensoriale.
Ogni nuova analisi registra versione/hash sorgente del motore, modello e parametri.

Non acquistare servizi cloud, non avviare risorse a pagamento e non trasferire
video fuori dal computer senza autorizzazione esplicita per dati e destinazione.
Non presumere disponibile una GPU remota. È stato autorizzato preparare la demo
web pubblicabile su https://napo.github.io/rallylab/ con i contenuti demo inclusi.
L’ultima richiesta autorizza verifica, aggiornamento dell'handoff, commit e push
delle sole modifiche del progetto, escludendo credenziali, cache e video personali.

Priorità: rilevare e mantenere le dodici identità, con correzione umana e perdite
esplicite. Non creare dodici rilevamenti artificiali. Non iniziare nuove funzioni
3D prima di completare e validare questo percorso.

## Stato storico controllato il 20 dicembre

Repository locale `main`, origin `git@github.com:napo/rallylab.git`. All’avvio erano
presenti un HANDOFF non tracciato, `.openai/` e cache Python: non rimossi. Durante il lavoro sono comparsi i commit `e0aee10` e `24f18da` su main,
comprendenti implementazione e workflow Pages. Il deploy Pages di `24f18da` è stato
verificato riuscito tramite GitHub API. README/HANDOFF hanno ulteriori aggiornamenti
locali: controllare Git prima di committare per non includere cambiamenti altrui.

Struttura presente: `engine/` Rust tract-onnx 0.23.12, `src-tauri/` Tauri 2,
`web/` statico, `models/` modello generico incluso, test Node, vecchio package
Python 0.3.0 e replay manuale. Package desktop/engine rimangono 0.5.0; l’hash del
sorgente Rust distingue questo incremento locale. Non è presente rust-toolchain.toml:
README e CI sono corretti; CI seleziona esplicitamente Rust 1.98.1.

Ambiente osservato: Node 24.19.0, npm 11.16.0, Rust/Cargo 1.98.1, FFmpeg 8.1.2,
GLib 2.90.0, WebKitGTK 2.52.6. Contrariamente alla vecchia sessione remota, le
librerie grafiche Linux locali sono presenti e la shell Tauri ha compilato.

## Implementazione aggiunta e verifiche già eseguite

- `web/athletes.mjs`: registro di dodici identità distinto dalle tracce correnti;
  formazione iniziale, libero già in campo, riferimenti manuali con visibilità;
  associazioni umane e proposte conservative IoU, posizione sconosciuta dopo perdita;
  calibrazione opzionale per respingere salti incompatibili col campo.
- `web/athletes-ui.mjs` e Tracking: campione parziale, campo 4–3–2 / 5–6–1 per lato,
  modifica dei riferimenti separati dai rilevamenti, aggiunta persone mancate,
  associazioni/correzioni e salvataggio nel JSON esistente con raw_frames e storico.
- Metriche su riferimenti completi: mancate, falsi positivi, precisione/richiamo e
  cambi dell’ID traccia abbinato all’atleta. Abbinamento IoU≥0.5 a cardinalità
  massima. Non è COCO AP, IDF1 o MOTA. Nessun riferimento completo → metriche null.
- `scripts/dataset.mjs`: verifica hash e separazione per registrazione/sessione;
  export YOLO della classe atleta solo da train/validation completamente annotati.
  Gli esempi evaluation non entrano nel training export, salvo metadati/hash.
- CLI `evaluate`, `benchmark`, `reference:prepare`, `dataset:check/export`.
  Benchmark conserva risultati effettivi sulla clip e offset esplicito rispetto
  ai riferimenti, senza rinominarli come analisi dell’originale.
- Rust: caricamento del contratto da manifest.json adiacente all’ONNX, checksum,
  dimensioni statiche e mapping 1–80 classi, provenienza delle nuove analisi;
  binario `verify-model` per confrontare tensori di riferimento nel vero tract.
- Desktop: opzione modello ONNX esterno; richiede manifest nella stessa cartella.
- Diagnostica browser obsoleta corretta: il browser non esegue inferenza nativa,
  ma il motore Rust è realmente implementato e usabile via CLI/desktop.

Sono passati: 32 test Node, inclusi quelli esistenti e i nuovi per identità/metriche/dataset/Pages; test DOM
apertura campione→associazione→tracking→visibilità→aggiunta→export/reimport;
7 test Rust del motore; compilazione Tauri Linux e 1 test diagnostico nativo;
3 test Python della configurazione e degli helper remoti. La build web statica è
riuscita. Il controllo HTTP sotto /rallylab/ ha verificato le tre viste e le risorse.
L’ultima sequenza `npm ci`, `npm test`, `npm run build`, `npm run check:pages`
è passata. Verificati 35 URL sotto prefisso, 16 moduli, 7 MP4 e 3 JSON.
FFprobe legge tutti i sette MP4 come H.264 960×540. Non confondere questi
controlli con riproduzione effettiva nella WebView/browser.

Inferenza locale realmente eseguita sulla clip inclusa 960×540, 0–2 s, 3 fps:
**9,9,9,7,5,7** rilevamenti persona. Risultato storico sul video originale1280×720,
132–134 s: **9,10,10,7,5,6**. Input diversi (clip ridimensionata/ricodificata), non
una prova di miglioramento o una misura dell’accuratezza. Originale non incluso.

Confronto numerico reale del modello incluso: tract Rust contro ONNX Runtime
1.26.0, input deterministico [1,3,480,640], output [1,84,6300], tolleranza
atol=rtol=0.001 superata; massimo errore assoluto circa 0.00125122 (la soglia
include il termine relativo). Non è accuratezza, né parità di un nuovo export
PyTorch. Script opzionale `scripts/check-bundled-parity.py`, seguito dal comando
Rust stampato, ricrea la prova senza cambiare il modello distribuito.

## Campione e dati: limite importante

`web/examples/reference/`: PNG esatti ai tempi originali 132,133,133.666667,
`sample.json`, `dataset.json`, README. Solo **una atleta** ha tre riquadri manuali
in bozza. `near-1` è temporaneo, non una rotazione o maglia riconosciuta; le altre
undici sono **non revisionate**, non supposte nascoste. Zero riferimenti completi.
Non pubblicare precisione/richiamo o classifiche dei modelli su questa bozza.

Tutta la registrazione è evaluation. Non sono inclusi train/validation reali.
`capture_session` deve riunire anche clip ricodificate o quasi uguali della stessa
ripresa; gli hash da soli non rilevano quasi duplicati rinominati. La revisione
umana deve garantire questo raggruppamento e la coerenza delle identità.

## Training remoto: preparato, non eseguito

`training/`: Dockerfile, requirements diretti e lock transitivo con checksum per
Python3.11 Linuxx86_64, config, trainer, exporter ONNX, helper e test standardlib.
Il lock è stato risolto, non è stata installata qui l’intera toolchain di training.
Il container base/apt non è bloccato a digest: conservare l’immagine costruita e
registrarne l’ID per ripetere l’ambiente. `.dockerignore` esclude video e altri
contenuti dal contesto della build dell’immagine.

Il trainer verifica dataset/checkpoint, registra commit/config/snapshot/ambiente,
richiede CUDA e conserva best.pt/last.pt/metriche. L’export crea ONNX/manifest/fixture,
controlla ONNX e parità PyTorch/ONNX, poi richiede verifica Rust e valutazione video.
Il nuovo workflow training-checks esegue solo controlli standardlib, senza GPU.

**Non verificati:** build dell’immagine, training GPU, ripresa, esportazione di
un nuovo checkpoint, sua parità in Rust, utilità di un modello addestrato per volley.
Nessuna GPU remota disponibile/confermata, nessun training o upload avviato.
I nuovi script completi esistono ma non costituiscono una pipeline GPU validata.
I riferimenti API Ultralytics sono in training/README.md; conservare le versioni
fissate, non sostituirle implicitamente con quelle delle pagine documentali correnti.

## GitHub Pages

Nuovo `.github/workflows/pages.yml`: push main e workflow_dispatch, Node24,
`npm ci`, `npm test`, `npm run build`, `npm run check:pages`, configure-pages@v5,
upload-pages-artifact@v4 `path: dist`, deploy-pages@v4 nel job separato con
`needs: build` ed environment github-pages. Permessi contents:read/pages:write/
id-token:write. Non dipende da desktop o dal workflow build.yml.

GitHub API ha confermato `build_type: workflow` e l’URL
https://napo.github.io/rallylab/ . Il workflow di `24f18da1914d35021afa00ea7971ebf813ebfa1d` è terminato con
**build success / deploy success**: https://github.com/napo/rallylab/actions/runs/50555287291 .
Il primo run di e0aee10 era fallito per un falso positivo nel controllo degli import;
il controllo è stato corretto e l’intera pipeline successiva è passata.
Controllo HTTP del sito pubblico completato: 39 file accessibili, hash di
testi/JSON/immagini uguali alla build locale, sette video con Range 206 e
dimensione dichiarata corrispondente. Non è una verifica visuale di playback/WebGL.

`scripts/check-pages.mjs` monta web/dist sotto /rallylab/ con HTTP reale e verifica
pagine, import JavaScript, fetch JSON, immagini e sette MP4 con Range 206.
`scripts/serve.mjs` supporta WEB_ROOT e BASE_PATH e serve i video in streaming.
`index.html`, `tracking.html`, `replay.html` rimangono accessibili con URL relativi.

## Ancora da verificare o implementare

- Controllo nel browser reale di UI, decodifica/video e WebGL; il controllo CUA
  non era disponibile. Il test DOM e i test HTTP non sostituiscono questo controllo.
- Avvio desktop e dialoghi nativi (anche modello esterno), installer e codec WebView;
  build Windows/macOS ed esito remoto del workflow desktop non verificati.
  Il workflow Pages remoto è invece verificato riuscito.
- Annotazione completa e revisione indipendente dei riferimenti; soltanto dopo,
  confronto attuale/alternative/risoluzioni e misurazione degli errori.
- Tracking robusto: niente appearance/re-identification, recupero di occlusioni
  lunghe o vincolo tattico della formazione. Le posizioni di rotazione sono ordine,
  non coordinate fisse. Le proposte automatiche restano da confermare.
- Sostituzioni ordinarie e scambi successivi del libero come eventi distinti.
- Nessun riconoscimento verificato di maglie, azioni, palla specifica o contatti audio;
  l’audio viene controllato solo come presenza della traccia.
- Nessuna ricostruzione 3D automatica. Replay precedente: 8,5 secondi manuali.
  DVW rimane legato alle evidenze revisionate, non ai riquadri del rilevatore.

## Interfaccia guidata — incremento successivo del 20 dicembre

Su richiesta dell’utente, preparazione e revisione sono state organizzate in
quattro passaggi con linguaggio generalista: “Prepara il video” e “Rivedi le
atlete”. Esempio come ingresso principale, istruzioni contestuali, operazioni
facoltative e dettagli tecnici in sezioni espandibili. Modalità web/desktop
esplicita: analisi disattivata nel browser, revisione abilitata quando ci sono dati.
Etichette delle atlete e visibilità tradotte, riepilogo delle metriche leggibile;
JSON tecnico e dati interoperabili conservati. La selezione dei quattro angoli e
il disegno dei riquadri riportano al video. Nessuna nuova inferenza o annotazione.
Il test DOM è stato aggiornato per coprire disponibilità dei comandi e messaggi,
modalità web/desktop e ritorno alle immagini analizzate dopo la riproduzione,
oltre al percorso di correzione/export/reimport. Checklist e README usano i nuovi
nomi. Accesso browser ritentato, ancora indisponibile: prova visiva non eseguita.

## Sequenza tecnica storica proposta il 20 dicembre — da rivalutare in ChatGPT

Tentativo successivo del 20 dicembre: accesso CUA al browser non disponibile
(`The browser access host is unavailable`, inventario browser vuoto). Prova visiva
ancora bloccata. Rieseguiti con successo 32 test Node, build web, check Pages
(35 risorse/16 moduli/7 video/3 JSON) e verifica dataset (3 riferimenti, 0 completi).
Il test HTTP ha richiesto il permesso di aprire una porta locale dopo EPERM nella
sandbox. Procedura manuale ed esiti separati in `docs/BROWSER-VALIDATION.md`.

1. Completare la prova visuale nel browser delle tre viste Pages; build e deploy
   automatici sono verificati riusciti.
2. Aprire il campione, correggere l’associazione provvisoria di near-1 alla formazione
   e annotare tutte le dodici identità nei tre riferimenti, senza inventare visibilità.
3. Far revisionare i riferimenti indipendentemente; esportare il JSON e usarne una
   copia nel proprio manifest evaluation. Misurare il modello incluso con benchmark.
4. Procurare separatamente checkpoint generici fidati per confrontare YOLOv8n alle
   risoluzioni 640²/960² e YOLOv8s a parità di protocollo. Confronto **non eseguito**;
   non decidere un training in assenza dei risultati.
5. Se gli errori lo giustificano, preparare registrazioni train/validation distinte
   e soltanto su GPU autorizzata eseguire il percorso training/README.md.

Criterio dell’incremento originale: aprire scambio, inizializzare le identità,
proporre tracking, mostrare perdite, correggere, salvare e riaprire. Il percorso è
coperto nel modello dati e nei test DOM, ma resta da validare visivamente e su
annotazioni complete. Non presentarlo come tracking affidabile delle dodici atlete.

Comandi e procedura autonoma: README.md, docs/EVALUATION.md, training/README.md.
