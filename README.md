# RallyLab 0.5.0 · video, Rust e ONNX

Questa versione esegue **rilevamenti reali dal video** con YOLOv8 ONNX tramite tract (Rust, CPU) e associazioni provvisorie IoU. Il modello generico è incluso. Non è un sistema completo di scouting automatico: mancano tracking affidabile delle dodici atlete, riconoscimento di maglie e azioni, analisi audio, palla specifica per volley e ricostruzione 3D automatica.

## Prova immediata, senza compilare Rust

Installa Node 24, estrai il progetto e apri un terminale nella sua directory:

```sh
npm ci
npm run dev
```

Apri http://127.0.0.1:1420/tracking.html e clicca **Apri esempio calcolato: 02:12–02:14**. La clip e i risultati sono inclusi; non scarica o elabora nulla a questo punto. Sono risultati realmente prodotti dal motore su compresso.mp4, non le coordinate della vecchia demo.

Scorri i sei fotogrammi. Clicca una riga per assegnare squadra/maglia, escludere pubblico e arbitri, cambiare un ID nel singolo fotogramma, ridisegnare un riquadro, aggiungere una persona mancante o rimuovere un falso rilevamento. Esporta i risultati e reimportali per riprendere. I dati originali restano in `raw_frames`, le modifiche in `frames` e lo storico in `corrections`. Non viene propagata automaticamente una correzione di riquadro agli altri fotogrammi. Non c'è ancora annullamento: puoi reimportare il file originale. Le modifiche non esportate si perdono chiudendo la pagina.

**Risultato della prova:** 6 fotogrammi a 3 fps dal secondo 132 al 134; rispettivamente 9, 10, 10, 7, 5, 6 rilevamenti di persona. Sono inclusi possibili arbitri/pubblico; non rappresentano dodici atlete confermate. Non è stata misurata l'accuratezza su annotazioni indipendenti. Il file sorgente non ha audio.

## Elabora un tuo video da terminale, senza Tauri

Servono Rust 1.100.1 (rustup usa rust-toolchain.toml) e FFmpeg/FFprobe nel PATH. Non servono Python, Torch o ONNX Runtime separato; tract esegue il modello in Rust. La decodifica usa l'eseguibile esterno FFmpeg, non un decoder Rust puro. Su Ubuntu puoi installare FFmpeg con `sudo apt install ffmpeg`.

```sh
cargo test --locked --manifest-path engine/Cargo.toml
cargo run --locked --manifest-path engine/Cargo.toml -- /percorso/video.mp4 models/yolov8n.onnx 132 134 3 risultato.json
```

Gli ultimi quattro argomenti sono inizio, fine, fotogrammi/s e file JSON di destinazione. Il file di destinazione deve essere nuovo. L'intervallo massimo è 120 secondi e il framerate 1–30 fps. Inizia con due secondi a 3 fps; per aumentare le prestazioni usa `cargo run --release` (la prima compilazione sarà più lunga). L'elaborazione è CPU, non usa CUDA. Interrompi la CLI con Ctrl+C. La prima compilazione scarica dipendenze Cargo; le elaborazioni successive usano solo file locali.

Poi nella vista Tracking apri il video originale e importa `risultato.json`. Nome e dimensione devono corrispondere. I tempi sono secondi assoluti nel video originale. Il browser non esegue Rust nativo: sul web si possono rivedere e correggere risultati, l'inferenza richiede CLI o desktop.

## App desktop Tauri

Installa i prerequisiti Tauri 2: https://v2.tauri.app/start/prerequisites/ . Su Ubuntu: libwebkit2gtk-4.1-dev, build-essential, libxdo-dev, libssl-dev, libayatana-appindicator3-dev, librsvg2-dev e patchelf. FFmpeg va installato separatamente. Poi:

```sh
npm ci
npm run desktop:dev
```

Apri **Tracking sul video**, seleziona il video per visualizzarlo e scegli l'intervallo. Premi **Analizza con Rust** e seleziona nuovamente lo stesso video nel dialogo nativo. Il modello è una risorsa del pacchetto. Il progresso si aggiorna per fotogramma; Annulla prende effetto dopo l'operazione corrente (la compilazione del modello o una singola inferenza non è interrompibile a metà). Risultati e correzioni si salvano con dialogo nativo. Il salvataggio può sostituire un file se confermato nel dialogo del sistema.

`npm run desktop:build` crea i pacchetti. Qui il motore CLI è stato compilato e provato; la shell Tauri **non è stata compilata** perché nell'ambiente mancano GLib/WebKitGTK. Verificare in CI la shell, la gestione dei dialoghi e i codec della WebView. Non sono inclusi installer già costruiti o firmati.

## Calibrazione e formazioni

La pagina iniziale permette di segnare quattro angoli del campo, assegnare le sei titolari e il libero per set, salvare e riaprire un progetto JSON. In Tracking puoi importare quel progetto per vedere una stima del punto a terra alla base dei riquadri. È una proiezione planare, non la posizione 3D: un riquadro non equivale a un piede osservato e l'altezza della palla non si ricava così. Camera in movimento, zoom e distorsione richiedono ulteriore calibrazione.

Le formazioni sono metadati manuali: non vincolano ancora il tracker e non vengono associate automaticamente alle tracce. Il libero non diventa una settima atleta. Mancano gestione degli ingressi, sostituzioni e libero già in campo.

## Modello e limiti

`models/manifest.json` registra hash SHA-256, sorgente, licenza e contratto del modello incluso: YOLOv8n COCO esportato da unileon-robotics, AGPL-3.0. Non è una rete addestrata da RallyLab. Input RGB float32 NCHW 1×3×480×640, output 1×84×N. L'adattatore rifiuta output incompatibili: modelli pose, segmentazione, NMS incorporata o altre dimensioni richiedono codice diverso. Il ridimensionamento mantiene le proporzioni con padding centrato 114; si applica NMS per classe. Sono mantenute le classi persona e sports ball. La seconda non è un rilevatore di pallavolo validato.

Le tracce usano sovrapposizione IoU e una breve memoria, senza riconoscimento dell'aspetto: le identità possono cambiare dopo incroci e occlusioni. Non vengono create dodici persone per forza né inventati numeri o azioni. Nessuna interpolazione dei riquadri a tempi lontani dai campioni. I modelli devono provenire da fonti fidate; questa versione carica il modello incluso, non scarica reti durante l'analisi.

Il controllo audio rileva solo la presenza della traccia, non analizza suoni o contatti. L'esportazione DVW resta nella demo di revisione separata, non converte automaticamente questi riquadri in tocchi. La demo 3D precedente è ancora manuale e non rappresenta l'output del nuovo motore.

## Riproducibilità e GitHub

Sono inclusi package-lock.json, engine/Cargo.lock, src-tauri/Cargo.lock e rust-toolchain.toml. Le build usano `--locked`. Il modello è incluso e testato contro il suo hash, con provenienza nel manifest. Il video completo non è incluso: la clip di verifica copre solo due secondi.

Carica la directory in un tuo repository, includendo models/yolov8n.onnx e web/examples. Le eccezioni .gitignore consentono di aggiungerli. Actions → Web and desktop prepara web e installer; il job engine-smoke ripete un'inferenza sulla clip inclusa. Nessuna pubblicazione automatica; gli installer sono artifact non firmati. Il workflow non è stato eseguito qui. Immagini CI, Actions e FFmpeg possono variare: non si garantiscono build identiche byte per byte.

## Controlli

`npm test` verifica progetti, correzioni, dati originali, esportazioni delle evidenze e DVW; `cargo test --locked --manifest-path engine/Cargo.toml` verifica NMS, identità provvisorie, geometria di letterbox, contratti del modello e intervalli. La prova reale non costituisce una misura dell'accuratezza. La vista web è stata controllata nel browser, inclusi caricamento della clip, scorrimento e correzione ID.

Licenza del codice AGPL-3.0-or-later; modello incluso AGPL-3.0, Three.js MIT. Serializer/parser DVW da napo/openvolleyscout; consulta README-DVW.md e le licenze vendorizzate.
