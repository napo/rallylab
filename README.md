# RallyLab · video, revisione e tracking sperimentale

Applicazione desktop Tauri + Rust con interfaccia web condivisa. Il motore usa
ONNX con tract su CPU, decodificando tramite FFmpeg esterno. L’app distribuita
non richiede Python o addestramento sul computer dell’utente. Il modello generico
COCO incluso perde atlete e può rilevare arbitri/pubblico: non è un sistema
validato di tracking delle dodici atlete o di scouting automatico.

## Avvio locale e demo web

Node 24:

```sh
npm ci
npm test
npm run dev
```

Aprire http://127.0.0.1:1420/ . Le tre viste rimangono separate:

- `index.html`: preparazione progetto, calibrazione e formazioni;
- `tracking.html`: risultati reali già calcolati, campione annotabile e correzioni;
- `replay.html`: demo 3D ricostruita manualmente per 8,5 secondi, indipendente dal motore.

La preparazione e la revisione seguono quattro passaggi con istruzioni contestuali.
Le schermate si chiamano **Prepara il video** e **Rivedi le atlete**. Il pulsante
per l’analisi è disponibile nell’app desktop; nel browser si parte dall’esempio
o dai risultati salvati. Formazioni, valutazione e opzioni tecniche sono raccolte
in sezioni facoltative. Le modifiche richiedono un salvataggio esplicito.

In **Rivedi le atlete**, sotto “Un altro esempio disponibile”, **Apri solo i risultati automatici: 02:12–02:14** carica clip e sei risultati
storici già inclusi, senza inferenza. **Prova con il video di esempio** aggiunge
tre riferimenti con una bozza manuale per una sola atleta: le altre undici identità
sono da revisionare. Non sono disponibili riferimenti completi o misure globali
di accuratezza. [Procedura di annotazione e valutazione](docs/EVALUATION.md).

L’interfaccia consente di inizializzare sei identità per squadra, aggiungere
persone mancate, correggere riquadri/ID, assegnare la formazione, associare
osservazioni alle atlete e proporre continuità IoU. Le proposte richiedono
conferma; le posizioni perse restano sconosciute. Le maglie illeggibili restano
vuote. Il libero già in campo occupa una delle sei posizioni, con la titolare
sostituita registrata separatamente. Sostituzioni e successivi scambi del libero
non sono ancora gestiti.

Esportare il JSON per salvare identità, riferimenti, calibrazione, associazioni
e storico. `raw_frames` conserva i rilevamenti originali e `frames` le correzioni.
Non c’è autosalvataggio o annullamento. Per riaprire una revisione dell’esempio,
caricare prima l’esempio incluso e poi il JSON esportato. Per altri video aprire
l’originale e importare i risultati corrispondenti. Il browser prepara e rivede;
**non esegue inferenza Rust/ONNX**.

## GitHub Pages

Indirizzo previsto: https://napo.github.io/rallylab/ . Il workflow separato
[pages.yml](.github/workflows/pages.yml) parte su push a `main` o `workflow_dispatch`,
esegue Node 24, `npm ci`, test, build e controllo HTTP sotto `/rallylab/`, poi
carica `dist` con `upload-pages-artifact` e pubblica con `deploy-pages`.
Il deploy dipende soltanto dal job web dello stesso workflow. Le build desktop
del workflow `build.yml` non lo bloccano.

Il repository deve avere **Settings → Pages → Source: GitHub Actions**; questa
impostazione è stata verificata sul repository remoto. Il workflow del commit `24f18da` ha completato con successo entrambi i job
[build e deploy](https://github.com/napo/rallylab/actions/runs/50555287291).
La demo è pubblicata: verificati via HTTP tutti i 39 file online, con hash
corrispondenti alla build locale per testi/JSON/immagini e richieste Range riuscite
per i sette video. Riproduzione nel browser e WebGL restano da verificare visivamente.

```sh
npm run build
npm run check:pages
```

La verifica locale è passata con 32 test e 35 risorse (16 moduli, 7 video, 3 JSON).
Il controllo serve davvero `dist` sotto `/rallylab/` e verifica pagine, collegamenti,
grafo degli import JavaScript, esempi JSON, immagini e sette video con richieste
HTTP Range. Non prova WebGL, codec e riproduzione nel browser reale.
La [checklist browser](docs/BROWSER-VALIDATION.md) raccoglie la prova manuale ancora
da completare e gli ultimi controlli locali rieseguiti.
Per una prova manuale con lo stesso prefisso:

```sh
WEB_ROOT=dist BASE_PATH=/rallylab/ npm run dev
```

Aprire http://127.0.0.1:1420/rallylab/ . Gli URL delle risorse sono relativi;
non serve un dominio dedicato o un cambio della base di build.

## Inferenza dal terminale

Verificati localmente Rust 1.98.1, Node 24.19.0 e FFmpeg 8.1.2. Non è presente
`rust-toolchain.toml`: installare esplicitamente la toolchain desiderata; la CI
seleziona 1.98.1 tramite `RUSTUP_TOOLCHAIN`. Cargo.lock e package-lock.json sono inclusi.
Servono `ffmpeg` e `ffprobe` nel PATH; Python, CUDA e ONNX Runtime non servono all’app.

```sh
cargo test --locked --manifest-path engine/Cargo.toml
cargo run --locked --manifest-path engine/Cargo.toml -- web/examples/clip-132-134.mp4 models/yolov8n.onnx 0 2 3 risultato.json
```

Gli ultimi quattro argomenti sono inizio, fine, fps e destinazione nuova. Massimo
120 secondi e 1–30 fps. Iniziare con pochi secondi; `--release` migliora le prestazioni
ma richiede una prima compilazione più lunga. Interrompere la CLI con Ctrl+C.
Aprire poi la clip corrispondente e importare il JSON in Tracking. Tempi riferiti
al file effettivamente elaborato; gli esempi storici usano invece i tempi assoluti
dell’originale, a partire da 132 s.

Una nuova prova locale sulla clip ridimensionata produce 9,9,9,7,5,7 persone.
La prova storica sul video originale produceva 9,10,10,7,5,6. Sono input diversi e
conteggi di proposte, non una misura dell’accuratezza né dodici atlete confermate.
Il video completo originale non è incluso. La clip inclusa non ha audio.

## Desktop Tauri

Installare i [prerequisiti Tauri 2](https://v2.tauri.app/start/prerequisites/),
FFmpeg/FFprobe e le dipendenze npm:

```sh
npm ci
npm run desktop:dev
```

Aprire **Rivedi le atlete → Voglio usare un mio video o riprendere un lavoro**,
selezionare il video e l’intervallo, poi **Analizza lo scambio**.
Il dialogo nativo richiede lo stesso video. Per un modello separato, nelle opzioni avanzate selezionare
**Usa un modello di riconoscimento diverso (ONNX con manifest.json)**: il manifest deve essere nella
cartella del modello. Senza questa opzione si usa il modello generico incluso.
Il progresso è per fotogramma; Annulla agisce dopo l’operazione corrente.
Il salvataggio desktop usa il dialogo nativo e può sostituire un file se confermato.

`cargo test --locked --manifest-path src-tauri/Cargo.toml` ha compilato la shell
Linux ed eseguito il test diagnostico. Avvio della WebView, dialoghi, codec,
installer (`npm run desktop:build`) e build Windows/macOS restano da verificare.
Non sono inclusi installer firmati. L’esito remoto delle build desktop non è stato
verificato; il deploy Pages è invece riuscito indipendentemente da esse.

## Modelli e addestramento remoto

Il modello storico YOLOv8n COCO è incluso per compatibilità; i nuovi modelli
viaggiano come artifact separati: ONNX + manifest versionato con provenienza,
licenza, SHA-256, dimensioni statiche e mapping delle classi. L’inferenza verifica
il checksum e registra versione e hash del sorgente del motore, modello e parametri.
Le analisi storiche prive di tali metadati restano identificate come legacy.

L’adattatore Rust accetta input RGB float32 NCHW `[1,3,H,W]`, H/W multipli di 32
fino a 1920, e YOLO detect `[1,4+C,N]`, 1–80 classi, senza NMS incorporata.
Letterbox centrato con padding 114, NMS per classe a IoU 0.45; mapping in persona
(classe normalizzata 0) e opzionalmente sports ball (32). Il modello incluso resta
480×640, 80 classi. Cambiarne soltanto il manifest non ne cambia la risoluzione.
Modelli pose, segmentazione, end-to-end o contratti diversi non sono supportati.

[Training remoto, checkpoint ed esportazione ONNX](training/README.md) descrive
l’ambiente Python separato, con versioni e checksum fissati. La configurazione,
la separazione dei dati e gli helper sono testati; immagine Docker, training GPU,
ripresa ed export di nuovi pesi non sono ancora eseguiti. Nessuna GPU remota è
presunta disponibile, nessuna risorsa a pagamento è avviata e nessun video viene
caricato automaticamente. Prima completare riferimenti e confronto con modelli
generici/risoluzioni diverse; un nuovo addestramento non è stato deciso.

## Verifiche e limiti

```sh
npm test
npm run build
npm run check:pages
npm run dataset:check -- web/examples/reference/dataset.json
cargo test --locked --manifest-path engine/Cargo.toml
cargo test --locked --manifest-path src-tauri/Cargo.toml
python3 -m unittest discover -s training -p 'test_*.py'
```

I test coprono geometria, progetti, correzioni, dati originali, identità, perdite,
metriche, separazione train/validation/evaluation ed esportazioni evidenze/DVW.
Un test DOM simula apertura, annotazione, tracking, aggiunta, export e reimport;
non sostituisce un controllo visivo nel browser. Il server di test HTTP richiede
il permesso di aprire una porta locale negli ambienti con sandbox restrittivo.

È stato verificato anche l’accordo numerico di tract con ONNX Runtime sul modello
incluso, su un tensore deterministico (atol=rtol=0.001). Non prova l’accuratezza né
la parità PyTorch di un nuovo export. Il comando Rust `--bin verify-model` serve
per la futura verifica dei tensori di riferimento esportati.

Mancano tracking affidabile dopo incroci/occlusioni lunghe, riconoscimento di
maglie/azioni, palla specifica per volley, analisi audio e ricostruzione 3D automatica.
La calibrazione fornisce solo una stima planare al fondo del riquadro; non è un
piede osservato o una coordinata 3D. Le formazioni non vincolano il tracker.
L’audio è controllato solo per la presenza della traccia, non per confermare tocchi.
DVW appartiene alla demo di revisione delle evidenze: non converte riquadri in azioni.
Il vecchio codice Python e la demo 3D sono conservati come componenti storici,
non sono dipendenze del nuovo motore.

Codice AGPL-3.0-or-later; modello incluso AGPL-3.0, Three.js MIT. Serializer/parser
DVW da napo/openvolleyscout: [README-DVW.md](README-DVW.md) e licenze vendorizzate.
