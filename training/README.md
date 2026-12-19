# Addestramento remoto separato dall’app

Questi strumenti sono preparati per una macchina Linux x86_64 con GPU NVIDIA
**già disponibile e autorizzata**. Non ne viene creata o acquistata alcuna.
Non sono stati avviati addestramenti né trasferiti video. Prima completare
[annotazioni e confronto dei modelli generici](../docs/EVALUATION.md).
L’app Tauri/Rust e la revisione web non importano questi moduli Python.

## Ambiente e stato di verifica

`Dockerfile`, `requirements.txt`, `requirements.lock` e `config.json` versionano l’ambiente e le scelte.
Il lock Python comprende dipendenze transitive e checksum, risolti per Python 3.11
Linux x86_64; la build li installa con `--require-hashes`. La risoluzione è stata
eseguita, l’installazione completa no. Base Docker e pacchetti apt non sono fissati
a digest: conservare l’immagine costruita per ripetere lo stesso ambiente.
La configurazione e gli helper sono controllabili con sola libreria standard:

```sh
python3 training/run.py --check-config training/config.json
python3 -m unittest discover -s training -p 'test_*.py'
```

Il training usa Ultralytics 8.3.40 / PyTorch 2.5.1, separatamente dalla dipendenza
storica Python del progetto. Non aggiornare implicitamente questi strumenti al
pacchetto più recente: il contratto Rust accetta YOLO detect statico senza NMS,
non qualunque famiglia YOLO. Si conservano best.pt, last.pt, risultati CSV,
configurazione, metadati, ambiente effettivo e hash. Il supporto GPU, il training,
l’export di un checkpoint nuovo e la ripresa NON sono stati provati su hardware
GPU in questa sessione. Il contenitore non è ancora stato costruito qui.

## Preparazione dei dati e del codice

Completare un manifest con registrazioni distinte per train, validation ed
explicitamente evaluation, poi eseguire localmente:

```sh
npm run dataset:check -- /dati/dataset.json
npm run dataset:export -- /dati/dataset.json /dati/athletes-v1
```

Le atlete completamente nascoste non producono riquadri. Il formato non addestra
un riconoscitore di identità: è un rilevatore della classe atleta; il tracking
viene valutato e corretto separatamente. La selezione delle sessioni e la qualità
delle annotazioni restano responsabilità della revisione umana.

Committare il codice previsto prima della corsa remota. Il trainer registra il
commit e rifiuta modifiche tracciate non committate. Tenere il dataset esportato,
un checkpoint YOLOv8 detect fidato con hash noto e i risultati fuori da Git.
Trasferirli sulla macchina remota soltanto dopo autorizzazione esplicita per i dati
e la destinazione. Gli script non eseguono trasferimenti né scaricano checkpoint.

## Esecuzione su una GPU già predisposta

Sulla macchina remota, checkout dello stesso commit. Costruire l’immagine:

```sh
docker build -f training/Dockerfile -t rallylab-training:experiment-1 .
docker image inspect rallylab-training:experiment-1 --format '{{.Id}}'
```

Registrare l’ID dell’immagine; per ripetere una corsa conservare anche l’immagine
costruita e il suo `environment.freeze.txt`. Servono driver NVIDIA compatibili e
NVIDIA Container Toolkit sul sistema ospite; non sono installati dagli script.
I seguenti percorsi sono esempi locali alla macchina remota. Il checkpoint .pt
va verificato con SHA-256 prima di caricarlo. Non usare checkpoint non fidati.

```sh
docker run --rm --gpus all --network none --shm-size=2g \
  -v "$PWD:/workspace:ro" \
  -v /dati/athletes-v1:/dataset:ro \
  -v /dati/checkpoints:/checkpoints:ro \
  -v /dati/runs:/runs \
  rallylab-training:experiment-1 \
  python training/run.py --config training/config.json \
  --data /dataset/data.yaml --checkpoint /checkpoints/yolov8n.pt \
  --checkpoint-sha256 HASH_VERIFICATO --output /runs/athletes-v1
```

Il trainer corregge il percorso assoluto del dataset dopo la copia, verifica gli
hash di immagini/etichette, disattiva integrazioni di logging esterne e richiede
CUDA. Non ripiega su training CPU. La rete del contenitore è disabilitata a runtime;
la build installa dipendenze pubbliche. Modificare batch/dimensione sulla base
della GPU realmente disponibile e versionare la configurazione prima della corsa.
Determinismo richiesto non significa risultati identici su GPU/driver differenti.

Dopo un’interruzione ripetere il comando con `--resume`, stesso output, dataset e
configurazione, indicando `/runs/athletes-v1/fit/weights/last.pt` e il suo hash.
Ultralytics riprende optimizer/epoca dal checkpoint. Gli argomenti salvati devono
usare gli stessi percorsi del contenitore; la ripresa resta da verificare su GPU.
Il trainer conserva `run.json`, metadati di ripresa e `checkpoint-hashes.json`.

## Esportazione e ritorno nell’app

L’export non richiede GPU e può essere effettuato nello stesso ambiente, con
checkpoint locale. Con un checkpoint generico si può omettere `--run`; per COCO
aggiungere `--ball-class 32`. Questo permette di confrontare risoluzioni diverse
**senza addestrare**. La coppia height/width deve essere supportata dall’export
statico e multipla di 32; non cambiare soltanto il manifest di un vecchio ONNX.

```sh
python training/export.py --checkpoint /runs/athletes-v1/fit/weights/best.pt \
  --checkpoint-sha256 HASH_VERIFICATO --run /runs/athletes-v1/run.json \
  --output /runs/artifacts/athletes-v1-640 --id athletes-yolov8n \
  --version 1.0.0-candidate --source training:athletes-v1 --license AGPL-3.0 \
  --height 640 --width 640
```

L’export controlla ONNX, tipo/dimensioni dell’input e output `[1,4+C,N]`, e confronta
il tensore di uscita con PyTorch su un input deterministico (atol=rtol=0.001).
Produce `model.onnx`, `manifest.json`, `parity-output.f32` e copia del checkpoint.
Provenienza, licenza dichiarata, versione, hash, mapping delle classi e metadati di
training viaggiano nel manifest. Controllare i diritti effettivi di dati e pesi
prima della distribuzione; lo script non può determinarli.

Dopo il trasferimento autorizzato dell’artifact, sul computer dell’app:

```sh
cargo run --locked --manifest-path engine/Cargo.toml --bin verify-model -- /modelli/athletes-v1-640/model.onnx
npm run benchmark -- /dati/evaluation/dataset.json /modelli/athletes-v1-640/model.onnx /risultati/athletes-v1-640
```

Il primo comando esegue davvero tract Rust e confronta l’output con il riferimento,
verificandone anche il checksum. Il secondo esegue il video e misura gli errori
sulle annotazioni complete. Il manifest mantiene `rust_parity: not_run` finché non
si conserva il report Rust: non promuovere automaticamente un export a validato.
Conservare manifest, report, hash del dataset e commit come un unico rilascio
candidato. Solo dopo un confronto favorevole scegliere il modello da distribuire.

L’app desktop permette di scegliere un ONNX esterno: `manifest.json` deve essere
nella stessa cartella. Per l’uso normale bastano ONNX e manifest; checkpoint e
fixture servono allo sviluppo/validazione. L’inferenza verifica il checksum e
registra motore, hash sorgente Rust, modello, contratto e parametri. Il modello
COCO storico rimane incluso per compatibilità; i nuovi artifact sono separati.

Riferimenti alle API: [training Ultralytics](https://docs.ultralytics.com/modes/train/),
[export ONNX](https://docs.ultralytics.com/modes/export/). Queste pagine seguono la
versione corrente; il progetto conserva versioni fissate e deve provarne gli export.
