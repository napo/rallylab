# RallyLab · da video a replay 3D

Progetto Python + Three.js per Ubuntu, senza Conda. Versione 0.3 sperimentale.

**L’obiettivo è partire dal solo video. Questo pacchetto contiene una prima pipeline automatizzata e il visualizzatore, ma NON è un sistema completo di ricostruzione automatica già validato.** Non riconosce in modo affidabile numeri di maglia o vincitore del punto e non recupera pose 3D biomeccaniche. Non include pesi addestrati per il campo o per la palla. Nessun risultato automatico sulla partita completa è stato verificato.

La demo inclusa conserva la breve ricostruzione manuale della conversazione. I replay prodotti dal comando `run` usano esclusivamente i dati calcolati dal video: nessuna traiettoria o posizione della demo viene copiata nei risultati automatici.

## Etichette v4

Il pulsante “Etichette: sì/no”, accanto alle camere, attiva/disattiva gli ID e le linee nel 3D e gli ID nella pianta. La scelta è salvata nel browser e non viene annullata da “Inquadra tutte”. Il comando è sincronizzato con la casella “Mostra etichette delle atlete” nei livelli.

## Correzione visibilità v3

La demo si apre sul campo 3D ingrandito con la camera “Tutte le atlete”. Il campo e la zona di battuta sono inclusi nell’inquadratura. Gli ID restano leggibili a dimensione costante anche in Affiancato; una pianta mostra tutte le posizioni disponibili e il comando “Inquadra tutte” ripristina la vista d’insieme. I test verificano le proiezioni delle dodici atlete a cinque proporzioni dello schermo. La verifica browser ha confermato dodici simboli nella pianta; il rendering WebGL resta non verificato visivamente nel browser remoto.

## Evidenze e DataVolley v5

La sezione “Tocchi ed evidenze” implementa una revisione conservativa dei contatti collegata al video e al replay stimato, riepiloghi dei soli confermati e tre controlli a 0.5x. Le chiamate preliminari partono da rivedere. CSV e JSON conservano anche i dubbi. L’esportazione DVW usa il serializzatore reale di OpenVolleyScout, verificato con il suo parser; richiede i contatti confermati, il lato Casa e il numero reale del set. Maglie ignote: `$$`. Nessuna azione precedente o implicita viene aggiunta. Non è stato collaudato con DataVolley desktop. Vedi **README-DVW.md**.

Con Node disponibile, il comando di analisi scrive anche CSV/JSON delle evidenze preliminari; dopo la revisione si può usare `rallylab review-export session.json --review revisione.json --dvw --home near --set 1`. Il numero del set e la squadra Casa devono essere quelli reali, non sono predefiniti. Le revisioni non ricalibrano automaticamente il 3D.

Il codice del progetto e dei componenti derivati OVS è GNU AGPL v3 or later (AGPL-3.0-or-later); Three.js conserva la licenza MIT.

## Avvio immediato della demo

Python 3 è sufficiente; non occorrono npm, server esterni, chiavi API o dipendenze Python:

```bash
cd rallylab-source
python3 -m http.server 8000 --bind 127.0.0.1 --directory web
```

Apri http://localhost:8000. Il browser deve supportare WebGL. I segmenti video 02:12–28:14 sono inclusi; la demo 3D ricostruisce solo 02:12–02:20.5. Le pose e le coordinate sono stimate. La sovrapposizione fra N4 e N6 è stata rimossa: il test controlla sei atlete per squadra in ogni fotogramma del tratto demo. La battitrice può trovarsi dietro la linea di fondo; in soggettiva il corpo dell’atleta che presta gli occhi alla camera è nascosto.

## Installazione della pipeline

Servono Python 3.10+, FFmpeg e FFprobe. Per l’inferenza su GPU installa nel tuo ambiente una versione di PyTorch compatibile con la GPU e i driver, seguendo https://pytorch.org/get-started/locally/ . La pipeline permette anche `--device cpu`, più lento. Non viene installato alcun toolkit CUDA da questo progetto.

```bash
sudo apt install python3-venv ffmpeg
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -e '.[vision]'
```

Le dipendenze hanno intervalli di compatibilità; l’ambiente ML non è stato risolto né congelato su questa macchina. Dopo una validazione locale puoi salvare le versioni con `pip freeze > requirements-lock.txt`.

## Analisi automatica

Con pesi già disponibili localmente:

```bash
rallylab run /percorso/compresso.mp4 \
  --start 02:12 --end 28:14 \
  --weights /percorso/modello-persona-pose.pt \
  --ball-weights /percorso/modello-pallavolo.pt \
  --court-weights /percorso/modello-campo.pt \
  --device 0 --fps 15 --output runs/partita
```

**Questi percorsi sono esempi, non nomi di modelli forniti dal pacchetto.** Il modello persona può essere un checkpoint Ultralytics detection o pose con classe `person`, `player` o `athlete`. Il checkpoint palla deve avere una classe `ball`, `sports ball` o `volleyball`. Senza di esso viene usata una baseline gialla + movimento, adatta solo come esperimento su una ripresa fissa: può perdere la palla o seguire falsi positivi.

Per calibrare automaticamente, il checkpoint campo deve essere specificamente addestrato sui sei/otto punti descritti più sotto. **Non è fornito e non può essere sostituito da un normale modello di pose umane.** Questo è uno dei blocchi ancora da risolvere per una soluzione realmente pronta all’uso “solo video”. Senza modello campo o calibrazione, `run` produce rilevamenti 2D e un report esplicito, senza fabbricare un campo metrico o una traiettoria 3D.

Come alternativa per sviluppo e verifica, si può fornire una calibrazione con `--calibration camera.json`. Questa modalità richiede punti annotati, quindi NON costituisce il flusso completamente automatico desiderato.

Il programma non scarica modelli di nascosto. L’utente deve scegliere checkpoint, provenienza e licenza. Ultralytics ha condizioni di licenza proprie, consultabili nella documentazione ufficiale.

## Cosa calcola il codice

| Modulo | Funzione | Limite attuale |
|---|---|---|
| `vision.py` | Decodifica, YOLO, ByteTrack, eventuali pose 2D, candidati palla | Richiede pesi; inferenza ML non collaudata su questa partita |
| `geometry.py` | Omografia normalizzata, camera prospettica, verifica riproiezione | Punti campo necessari; distorsione ottica non stimata |
| `tracking.py` | Associazione temporale a sei slot per metà campo | Slot provvisori; scambi di identità e sostituzioni da verificare |
| `physics.py` | Fit balistico 3D con gravità, scarto di fit incoerenti e intervalli mancanti | Altezze e velocità stimate, non misure certificate |
| `audio.py` | Candidati transienti sonori, se esiste una traccia | Applausi, scarpe e fischi possono generare falsi positivi |
| `export.py` | Replay video/3D generato dai risultati | Pose corporee procedurali; nessuna decisione automatica del punto |
| `web/` | Three.js, camere, timeline, confronto, esportazione JSON | Demo manuale di soli 8.5 s |

Il file compresso fornito nella conversazione non ha audio: il modulo restituisce `no_audio_stream`, non inventa contatti acustici.

L’analisi predefinita è a 15 fps. Per studiare i contatti puoi scegliere 30/60 fps, con costo di elaborazione maggiore. I video di consultazione sono generati a 30 fps. Il file originale a 60 fps può essere aperto nel visualizzatore.

## Output

- `detections.jsonl`: rilevamenti per fotogramma, tracker ID, eventuali articolazioni 2D e candidati palla.
- `detection-settings.json`: parametri per verificare la riutilizzabilità della cache.
- `calibration.json`: camera/omografia quando disponibili, con avvisi ed errori di riproiezione.
- `assignments.json`: associazioni agli slot, inclusi conteggi inferiori a 6 quando mancano rilevamenti.
- `audio.json`: transienti candidati, non contatti confermati.
- `session.json`: dati per il replay, copertura e provenienza.
- `report.json`: copertura 6 contro 6, fit disponibili, mancanze e avvertenze; vincitore lasciato sconosciuto.
- `replay/`: applicazione autonoma locale, costruita solo dai risultati automatici.

Avvio del replay generato:

```bash
python3 -m http.server 8000 --bind 127.0.0.1 --directory runs/partita/replay
```

`--reuse-detections` evita l’inferenza solo se la cache è completa e i parametri coincidono. `--no-preview` evita la ricodifica video; nel replay si dovrà aprire l’originale completo dal computer. I dati non vengono inviati a servizi cloud.

## Convenzione dei punti campo

Mondo: X lungo la rete, Y verso l’alto, Z verso la metà vicina. Metri. Ordine dei sei punti, obbligatorio per `--court-weights` e `--calibration`:

| Indice | Punto | XYZ |
|---|---|---|
| 0 | Fondo lontano, lato X negativo | -4.5, 0, -9 |
| 1 | Fondo lontano, lato X positivo | 4.5, 0, -9 |
| 2 | Fondo vicino, lato X positivo | 4.5, 0, 9 |
| 3 | Fondo vicino, lato X negativo | -4.5, 0, 9 |
| 4 | Linea centrale, lato X negativo | -4.5, 0, 0 |
| 5 | Linea centrale, lato X positivo | 4.5, 0, 0 |
| 6, opzionale | Sommità rete, lato X negativo | -4.5, 2.24, 0 |
| 7, opzionale | Sommità rete, lato X positivo | 4.5, 2.24, 0 |

Formato calibrazione: `{"pixels": [[u0,v0], ..., [u5,v5]], "K": [[fx,0,cx],[0,fy,cy],[0,0,1]]}`. `K` è opzionale: quando non è identificabile, vengono esportate solo posizioni sul piano. I due punti rete, se presenti, aiutano la verifica metrica. Il filmato sembra avere una distorsione grandangolare: il modello pinhole può essere insufficiente e questo pacchetto non risolve la calibrazione fisheye.

## Verifiche eseguite

```bash
python -m unittest discover -s tests -v
node checks-demo.mjs
```

Nove test numerici su geometria, fit balistico sintetico, gestione dei vuoti, sei slot per metà campo, audio assente, parser dei tempi ed esportazione senza dati manuali. Il test JavaScript della demo controlla anche la presenza delle dodici atlete e la sovrapposizione corretta. Metadati del video originale verificati. **Inferenza YOLO/ByteTrack e resa 3D WebGL non verificate end-to-end in questo ambiente.** Non confondere i test sintetici con una validazione di accuratezza sul filmato.

## Per completare davvero “video → tutto”

Restano necessari un detector campo robusto/addestrato e una correzione della distorsione, un detector palla affidabile sulla palestra specifica, re-identificazione delle atlete con numeri di maglia, valutazione delle sostituzioni, ricostruzione delle pose 3D, riconoscimento e validazione degli eventi, lettura del punteggio e assegnazione del punto. Il codice attuale non nasconde queste mancanze dietro animazioni predefinite.

## Riferimenti e componenti

- Three.js r160, incluso localmente, licenza MIT: `web/vendor/THREE-LICENSE.txt`.
- Ultralytics API tracking: https://docs.ultralytics.com/modes/track/
- OpenCV geometria: https://docs.opencv.org/4.x/d9/d0c/group__calib3d.html
- SciPy least squares: https://docs.scipy.org/doc/scipy/reference/generated/scipy.optimize.least_squares.html
- Riferimenti geometrici del campo: https://www.fivb.com/volleyball/the-game/official-volleyball-rules/

Il video incluso è materiale dell’utente. Il pacchetto è destinato all’uso privato del progetto.
