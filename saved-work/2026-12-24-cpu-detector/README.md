# Prova del rilevatore su CPU — 24 dicembre 2026

Esperimento eseguito, con risultati grezzi, tempi e confronti visivi. Tutti i
file precedenti del progetto sono preservati. Nessun intervento su wizard,
formazioni, conflitto 22/24, 3D, dataset o modello distribuito. Nessun training,
servizio a pagamento, risorsa cloud di calcolo o invio di video. L'unico modello
scaricato è un ONNX pubblico, conservato in questa cartella sperimentale.

Aprire [confronto.html](confronto.html) oppure le tre tavole:

- [Inizio: clip 0,000 s / originale 132,000 s](figures/confronto-00.png).
- [Centro: clip 1,000 s / originale 133,000 s](figures/confronto-03.png).
- [Fine: clip 1,667 s / originale 133,667 s](figures/confronto-05.png).

La selezione è fissa, inizio/centro/fine, e precede la valutazione qualitativa.
Ogni tavola mostra la stessa immagine ai due lati e il medesimo dettaglio della
zona lontana. Per controllare tutti gli esiti, anche il frame dove la variante
ha meno riquadri: [tutti i sei istanti](figures/tutti-i-sei-istanti.jpg).

## Confronto misurato su questo computer

Intel Core i7-1370P, x86_64 Linux, 20 CPU logiche disponibili. Motore Rust
`rallylab-engine` 0.5.0, `tract-onnx` 0.23.12 CPU, Rust 1.98.1. Build **release**
con `cargo build --locked --offline --release`; log incluso. Nessun runtime GPU.
Variabili di threading OMP/Rayon/tract non impostate: impostazioni del motore
esistente. Affinità, kernel, versioni, hash binario/modelli/manifest e parametri
sono in [comparison.json](comparison.json).

| Configurazione | Tre misure su 6 frame | Mediana | Mediana / frame |
|---|---|---|---|
| Baseline 640×480 inclusa | 0,875 / 0,992 / 1,064 s | **0,992 s** | 0,165 s |
| Stessi pesi, ingresso 960×544 | 1,185 / 1,525 / 1,669 s | **1,525 s** | 0,254 s |

Ogni misura avvia un nuovo processo con caricamento modello, ottimizzazione
grafo, ffprobe, decodifica/ricampionamento/ridimensionamento FFmpeg, rete,
postprocessing/NMS, tracker IoU già esistente e scrittura del JSON. Esclusi
build, Cargo, download, conversione, verifica numerica e figure. Un avvio di
riscaldamento per configurazione, poi ordine A-B-B-A-A-B, senza inferenze
concorrenti. Cache del sistema operativo già calda. Le tre misure non sono una
stima statistica stabile: carico e frequenza CPU possono variare. Non sono tempi
della sola rete né attestano playback o elaborazione video in tempo reale.

La variante costa circa 1,54× in questo protocollo. È una differenza di tempo
osservata, non un giudizio di qualità. Le esecuzioni ripetute della stessa
configurazione hanno prodotto fotogrammi/rilevamenti identici.

| Clip (s) | Ripresa originale (s) | Persone baseline | Persone 960×544 |
|---|---|---|---|
| 0,000 | 132,000 | 9 | 9 |
| 0,333333 | 132,333333 | 9 | 7 |
| 0,666667 | 132,666667 | 9 | 10 |
| 1,000 | 133,000 | 7 | 10 |
| 1,333333 | 133,333333 | 5 | 7 |
| 1,666667 | 133,666667 | 7 | 9 |

Questi conteggi riguardano la classe COCO persona, che include legittimamente
anche persone esterne al gioco. Non rappresentano dodici atlete riconosciute.
Nessun completamento artificiale a dodici, associazione umana, formazione,
maglia o calibrazione applicata. Le figure non mostrano la palla e ignorano gli
ID provvisori del tracker: numeri locali della figura, non identità.

## Modello, risoluzione e provenienza

Baseline: `models/yolov8n.onnx` del progetto, hash
`fa2c856b0effedce4f49fffd121f438247a64c8f633bf0e6d5e5960e869ccc5a`,
ingresso NCHW `[1,3,480,640]`, output `[1,84,6300]`, FP32/opset 12.

La [fonte originale unileon-robotics](https://huggingface.co/unileon-robotics/YOLO8-ONNX)
pubblica anche l'export dinamico dello stesso YOLOv8n COCO Ultralytics.
Download fissato al commit **66e5888954d3454da709847e77b36df31f756aa9**:

`https://huggingface.co/unileon-robotics/YOLO8-ONNX/resolve/66e5888954d3454da709847e77b36df31f756aa9/dynamic/yolov8n.onnx`

SHA-256 download:
`01d7aa04e4f6a21784ec5dee4b8377d4bd83bec2b85078c99815ec3d3093d49e`.
Licenza ereditata **AGPL-3.0**, testo già in `models/LICENSE` del progetto.
Nessun peso sostituito nel modello distribuito.

La versione dinamica non è caricabile direttamente nel motore attuale:
`Impossible to unify Sym(batch) with Val(1)` durante l'analisi di ConvHir.
Il blocco è stato risolto nella sola copia sperimentale fissando l'ingresso
a `[1,3,544,960]` con l'[utility ufficiale ONNX Runtime](https://onnxruntime.ai/docs/tutorials/mobile/helpers/make-dynamic-shape-fixed.html).
Output `[1,84,10710]`. SHA-256 modello statico derivato:
`6b372eb29a708dee925ce944b92a41088b24d5724efcde8a4d1cc44dbb9b880c`.
Manifest compatibile con il motore in `models/static-960/manifest.json`.

La clip inclusa è 960×540: baseline vede contenuto ridotto a 640×360 più padding;
la variante conserva 960×540 più 4 righe di padding. Le persone piccole hanno
1,5× la dimensione in pixel d'ingresso, senza recuperare dettagli mancanti dalla
clip compressa. L'effetto sulla qualità resta da controllare.

Verifiche in [model-verification.json](model-verification.json):

- 127 tensori appresi identici tra baseline e modello dinamico, verificati per
  nome, forma, tipo e hash dei valori.
- Tutti gli initializer identici prima/dopo fissaggio delle dimensioni.
- Output dinamico/statico identico sul tensore deterministico alle due
  risoluzioni; errore massimo assoluto 0 su ONNX Runtime CPU 1.26.0.
- Controllo dell'export a 640×480 contro baseline: errore massimo assoluto 0
  sullo stesso input deterministico. Non è validazione di accuratezza.
- [Verifica nel vero tract Rust](rust-parity-960.json): tolleranza
  `abs(a-b) <= 0.001 + 0.001*abs(b)` rispettata su tutto il tensore 960×544;
  errore massimo assoluto 0,0013427734375. Il termine relativo spiega perché
  l'errore assoluto massimo può superare 0,001.

Soglie identiche del motore: confidence 0,30, NMS per classe IoU 0,45;
RGB float32 /255, letterbox centrato 114, arrotondamento intero. Il modello
classifica su tutte le classi e conserva persona/palla come già nel codice.
Non è stato riscritto un postprocessing Python per il confronto principale.

## Video, istanti e cache

Sorgente unica `web/examples/clip-132-134.mp4`, SHA-256
`d6119f0032e27a548c89d69bb7d8c1ceabec5efdeac785ff7b3207f5e5d1f835`.
Intervallo `[0,2)` secondi della clip, fps=3, filtro `fps=3:start_time=0`.
Offset originale 132 s. I timestamp sono quelli del ricampionamento; non sono
tempi precisi di contatto. Le figure derivano dalla clip inclusa, non dai PNG
storici della ripresa originale. Frame, intervalli e coordinate sono verificati
dallo script. Nessun riquadro trasferito da un istante all'altro per la figura.

La vecchia cache temporanea descritta nell'handoff non era presente in questa
sessione. La prima baseline ha creato la cache CLI esistente (`cache-rust/`):
conteggi attesi riprodotti; seconda richiesta `cache.hit=true`, nessuna nuova
inferenza. Il codice di uscita **2** del benchmark è atteso con riferimenti
incompleti; non è un errore tecnico. Quella misura debug con Cargo è separata
dalle misure release della tabella.

Per il confronto release è necessaria una nuova inferenza: cambiano binario,
profilo e modello/risoluzione. Le ripetizioni sono limitate alle tre misure
richieste dal protocollo. `cache-release/` conserva risultati e tempi sotto una
chiave che include hash del binario, video, modelli e manifest, versioni,
hardware, affinità, parametri e variabili di threading. Integrità verificata sia
per la cache sia per i JSON grezzi. La seconda esecuzione di `measure` ha
`cache.hit=true` e riusa i tempi originali: **non è una seconda misura CPU**.
Log della miss e della hit distinti. `render` riusa sempre i riquadri salvati.

## Dipendenze e riproduzione

Applicazione invariata. Per inferenza: Rust/Cargo e lock del progetto,
FFmpeg/ffprobe 8.1.2. Per preparazione: Python 3.14.8, ONNX 1.20.0,
ml_dtypes 0.7.0, NumPy 2.4.6, ONNX Runtime 1.26.0, protobuf 6.33.6,
typing_extensions 4.16.0. Per figure: Matplotlib 3.10.9 (pacchetto sistema
`3.10.9+dfsg1`), Pillow 12.3.0. Nessun pacchetto Ultralytics/Torch richiesto.
ONNX e ml_dtypes sono stati installati solo in `/tmp/rallylab-cpu-onnx-deps`,
gli altri erano presenti. Le dipendenze Python non entrano nell'app desktop.

Dalla radice del progetto, dopo aver scaricato l'ONNX all'URL e percorso sopra
e installato le dipendenze in un ambiente isolato:

```sh
PYTHONPATH=/tmp/rallylab-cpu-onnx-deps python3 scripts/cpu-detector-probe.py prepare
cargo build --locked --offline --release --manifest-path engine/Cargo.toml --bin rallylab-engine
python3 scripts/cpu-detector-probe.py measure
python3 scripts/cpu-detector-probe.py render
```

`prepare` genera i due modelli statici, i manifest e i tensori per verificare la
parità. Se si usa un virtualenv con tutte le dipendenze, omettere `PYTHONPATH`.
Il download non è automatico: controllato tramite l'hash atteso nello script.
Gli ONNX e i tensori `.f32` rimangono esclusi da Git dalle regole esistenti;
manifest, rapporti, figure e script sono conservati nel progetto. Cache escluse
da Git con il `.gitignore` locale. Il binario release è rigenerabile dal sorgente
invariato e dal lock, ma il suo hash può dipendere dalla toolchain.

Per verificare nuovamente la parità Rust, dopo `prepare`:

```sh
cargo run --locked --offline --manifest-path engine/Cargo.toml --bin verify-model -- saved-work/2026-12-24-cpu-detector/models/static-960/yolov8n.onnx
```

Il comando `measure` riusa la cache se valida. Se gli input cambiano ma esistono
già esecuzioni non corrispondenti, si arresta per non sovrascriverle: archiviare
l'intera cartella della prova prima di una nuova campagna di misure.

## Controllo umano richiesto e limiti

Nei tre frame controllare: persone visibili senza riquadro, riquadri su oggetti
senza persone, duplicati/tagli, persone rilevate correttamente ma esterne al
gioco. Basta indicare tempo, lato e numero locale del riquadro o zona senza
riquadro. Nessuna formazione, maglia o calibrazione necessaria.

A 133 s la variante aggiunge anche riquadri nella zona della panchina e del
seggiolone: il conteggio aggiuntivo non dimostra recupero di atlete in campo.
Gli esempi restano da revisionare. Non sono state create annotazioni complete.

**Accuratezza, precisione, richiamo e modello vincitore non dichiarati.** La
clip breve, sei frame correlati e le annotazioni incomplete non permettono una
classifica né conclusioni su altre partite. Nessun prerequisito tecnico rimane
bloccante per vedere questi risultati; rimane da eseguire il controllo umano
dei riquadri. Non è attestata qui la riproduzione video nel browser o WebView.
