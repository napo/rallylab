# RallyLab · video, revisione e tracking sperimentale

Applicazione desktop Tauri + Rust con interfaccia web condivisa. Il motore usa
ONNX con tract su CPU, decodificando tramite FFmpeg esterno. L’app distribuita
non richiede Python o addestramento sul computer dell’utente. Il modello generico
COCO incluso perde atlete e può rilevare arbitri/pubblico: non è un sistema
validato di tracking delle dodici atlete o di scouting automatico.

Tempi nei comandi in-app: l'interfaccia usa il tempo progetto; il file
video selezionato può iniziare a un offset progetto (esempio incluso:
132 s). RF-DETR e VballNet ricevono l'offset esplicitamente, decodificano
al tempo file corrispondente e restituiscono risultati rimappati al tempo
progetto (`time_reference` nel JSON). VballNet elabora a blocchi di
9 fotogrammi con memoria limitata.

## Avvio locale e demo web

Node 24:

```sh
npm ci
npm test
npm run dev
```

Aprire http://127.0.0.1:1420/ . Le viste rimangono separate:

- `index.html` (radice dell'app, desktop e GitHub Pages): Home con **Nuova analisi da video / Apri lavoro JSON / Continua l'ultimo lavoro**, poi wizard **Video, Fotogramma, Campo, Persone, Palla, Scambio, Tocchi, Riepilogo**; logo e comando Home tornano alla Home senza distruggere lavoro e annotazioni;
- `tracking.html`: vecchio indirizzo, rinvia soltanto alla radice `./`;
- `prepare.html`: preparazione progetto precedente, sotto Avanzate;
- `replay.html`: demo 3D manuale per 8,5 secondi, indipendente dal motore.

Il percorso segue sette passi, uno alla volta:

1. **Scegli il video.** Apri un file personale, il breve esempio incluso oppure
   un lavoro JSON. Un video personale si può annotare anche senza rilevamenti.
   Su desktop non viene creata una copia intera del video: si prova
   l'originale diretto e, se la WebView lo rende nero, l'anteprima usa
   singoli fotogrammi FFmpeg su richiesta in una cache JPEG dichiarata
   (tetto 64 MiB, cancellabile dalla schermata Video). I modelli leggono
   sempre il file originale.
2. **Scegli il fotogramma.** Scorri il video, usa un tempo preciso o uno dei
   fotogrammi disponibili, poi premi **Usa questo fotogramma**. In pausa,
   l’overlay mostra persone e maglie disponibili proprio per quella foto.
   Dove non ci sono rilevamenti o punti manuali, non vengono inventati riquadri.
3. **Campo.** L'app rileva una proposta dal fondo mediano campionato dal
   video (template 18x9 m, trasversali 0/6/9/12/18): non si segnano quattro
   angoli da zero. La rete è facoltativa e spenta di default: nessun
   rilevamento o disegno automatico; campo, persone e palla funzionano
   senza e i ponti balistici sono senza vincolo rete, dichiarato. Solo
   attivando il toggle rileva il rettangolo della rete sul fondo
   mediano: nastro all'altezza confermata e fondo del telo 1 m sotto
   (tolleranza 3 cm), con confidenza e copertura dichiarate. Trascina
   solo ciò che è fuori posto, angoli o maniglie R della rete, con zoom
   e pan, opacità righe 75%; **Ripristina proposta**
   ripete il rilievo. La proposta può essere imprecisa e resta una bozza
   finché non premi **Conferma campo**.
4. **Persona.** Foto e mappa grandi affiancate, selezione sincronizzata e
   stessi ID. Tutte le rilevazioni del fotogramma compaiono subito, anche
   senza identità confermata, distinte in **proposta**, **atleta
   confermata**, **esclusa** e **posizione da verificare**; le non
   proiettabili sono elencate in **Rilevate, da posizionare**. Persona,
   identità facoltativa e posizione stanno nello stesso pannello:
   **Salva e prossima** passa alla rilevazione successiva dello stesso
   fotogramma. **Escludi** conserva rilevazione, provenienza e scelta in
   quel fotogramma, è reversibile con **Ripristina** e rigenerando le
   proposte dello stesso fotogramma la persona non ricompare come nuova;
   l'esclusione non si propaga ad altri fotogrammi senza associazione
   affidabile. La palla è fuori da questo ciclo.
5. **Palla.** Entrando nel passo, l'app genera automaticamente
   tutte le traiettorie VballNet dell'intero video, in blocchi sequenziali
   per i video lunghi: verde osservata, arancione stimata, rosso possibile
   tocco del nastro. La barra dice sempre se sta calcolando oppure no, con
   fotogrammi, blocco e segmenti trovati; si può annullare o continuare.
   Anche sul web gira in locale: ONNX Runtime Web WASM su CPU in un worker,
   nessun server e il video non lascia il dispositivo. Al primo uso il
   modello viene scaricato, verificato SHA-256 e tenuto nella Cache Storage
   del browser. L'import JSON resta come percorso avanzato.
6. **Identità.** Già rivista nel passo Persona con foto e mappa sincronizzate;
   lavori salvati nelle vecchie fasi identità/mappa si riaprono nello stesso
   pannello unico, senza perdere conferme, esclusioni o bozze.
7. **Controlla.** Scorri i fotogrammi del lavoro, correggi associazioni e
   posizioni, aggiungi fotogrammi oppure esporta il lavoro. Qui scegli anche
   un singolo scambio (inizio/fine): l'app genera le persone RF-DETR
   nell'intervallo e, con la traiettoria palla già calcolata, propone momenti
   di contatto da vicinanza palla-persona, cambio di traiettoria e continuità
   temporale. Sono indizi: una proposta richiede punti palla osservati; i
   punti stimati non sono prova di contatto. Tocco, squadra/atleta e azione
   restano da confermare o correggere nella tabella (timestamp cliccabile,
   evidenza e stato di revisione; identità incerte non assegnate). Puoi
   confermare, correggere, escludere e aggiungere manualmente; tutto si salva
   nel progetto (`rally_review`) e si esporta con il CSV evidenze esistente.
   Per attacchi e battute confermati l'app traccia la direzione dalla
   traiettoria palla **osservata** dopo il tocco (freccia 2D e, nel replay
   esistente, freccia 3D). La direzione **reale** osservata (polilinea dei
   punti palla, coordinate immagine e proiezione pavimento quando
   affidabile) si conserva nel progetto (`direction.real`) e nel CSV
   (`direction_real_observed_json`); nel DVW entrano solo le zone
   partenza/arrivo **schematizzate** DataVolley (`direction.schematic`),
   proposte dalla proiezione sul pavimento o corrette a mano e confermate,
   dichiarate ignote quando la proiezione di palla in aria non è
   affidabile. Confermare le zone non sovrascrive mai la direzione reale. Una valutazione viene proposta solo se l'esito
   dello scambio confermato (punto/errore, lato vincente) o una catena di
   tocchi confermata la sostiene — ricezione/alzata/attacco per la qualità
   della ricezione, specchio della ricezione confermata per la battuta —
   con la semantica delle etichette OpenVolleyScout/DataVolley; altrimenti
   resta ignota con il motivo dichiarato. Voto e zone schematizzate
   entrano in CSV/DVW solo dopo conferma o correzione umana, altrimenti
   restano ignoti (`~` nel DVW); la direzione reale resta sempre nel
   progetto e nel CSV. Audit del riuso OpenVolleyScout:
   `docs/OPEN-VOLLEYSCOUT-REUSE.md`.

Identità facoltativa e posizione si salvano insieme con **Salva e prossima**;
una posizione salvata senza maglia resta da verificare, non diventa atleta
confermata. Una proposta non diventa una
conferma automaticamente; una maglia duplicata nella stessa squadra e nello
stesso fotogramma viene segnalata. Ogni fotogramma richiede una calibrazione
confermata: quella precedente è soltanto una bozza riutilizzabile. Cambiare
calibrazione rende da ricontrollare le posizioni confermate con quella precedente.
Salti e piedi nascosti possono richiedere una correzione manuale della proiezione.

Il percorso salva automaticamente sul dispositivo e riprende nel punto raggiunto.
**Esporta lavoro** produce il JSON da conservare. Alla riapertura di un video
personale occorre selezionare di nuovo lo stesso file: non viene archiviato nel
browser. **Annulla modifica** conserva fino a 20 modifiche nella pagina aperta;
la cronologia riparte al ripristino. Prima di aprire un lavoro diverso viene
archiviato il salvataggio precedente, recuperabile dalla schermata iniziale.
Se manca spazio, il salvataggio precedente resta intatto e il lavoro corrente
rimane esportabile. È possibile riprendere anche il salvataggio del wizard precedente.

Le nuove annotazioni sono additive, in `review_wizard.workflow`: conservano
`raw_frames`, i risultati `frames`, le identità storiche, i riferimenti indipendenti
e la loro provenienza. Un punto manuale non crea un rilevamento del modello.
Le nuove maglie non completano automaticamente i dodici riferimenti di valutazione.
Nel browser RF-DETR e VballNet girano in locale con ONNX Runtime Web
WASM su CPU (worker, download modello una sola volta con SHA-256 e cache);
YOLO e il tracking restano percorsi desktop/legacy. Nessun server riceve
il video.

Le tabelle e gli strumenti precedenti sono accessibili nel collegamento tecnico
in fondo alla pagina e in `tracking-legacy.html`.
La [procedura di valutazione](docs/EVALUATION.md) rimane separata dal percorso
ordinario. Il campione incluso ha una bozza manuale per una sola atleta e non
consente misure globali di accuratezza. Sostituzioni e successivi scambi del
libero non sono ancora gestiti automaticamente.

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

L’ultima verifica locale è passata con 92 test e 45 risorse (23 moduli, 7 video, 3 JSON).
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
Servono `ffmpeg` e `ffprobe` nel PATH per la CLI; Python e CUDA non servono. La libreria nativa ONNX Runtime è impacchettata come risorsa nell’installer Linux (vedi sotto); per la CLI si indica con `RALLYLAB_ORT_LIB` o si usa quella di sistema.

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
installer Linux `.deb` verificato in ambiente pulito simulato CPU (download modelli al primo avvio, RF-DETR e VballNet su part-02); build Windows/macOS restano da verificare; AppImage non è ancora un target.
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

## Scambio con Volleyball-Metrics

`scripts/vball-external.mjs` converte in entrambe le direzioni tra i
rilevamenti RallyLab e il formato `vball-external-2` di
[kairsato/Volleyball-Metrics](https://github.com/kairsato/Volleyball-Metrics):
identità legate con id e squadra, rilevamenti non assegnati senza id,
posizioni in metri dalla calibrazione, palla, azioni confermate e angoli del
campo. In import le associazioni restano proposte da revisionare e scambi,
azioni e posa sono conservati in `external_import`. Corrispondenze e limiti:
[docs/VBALL-EXTERNAL.md](docs/VBALL-EXTERNAL.md).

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
I test DOM coprono anche il wizard sulla demo: crop dal video selezionato e offset,
formazione/libero, conferme e proposte, ritorno indietro, annullamento, eccezioni,
salvataggio e ripristino, export e conservazione dei dati originali. Verificano
i gestori e le chiamate canvas, non la decodifica o il layout in un browser reale.
Il server di test HTTP richiede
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
## Stato dei componenti: integrato, CLI, sperimentale

| Componente | Stato | Note |
|---|---|---|
| Wizard Video→Controlla, calibrazione campo, identità confermate | **Integrato nell'app** | Proposte da confermare, nessuna conferma automatica |
| YOLOv8n COCO incluso (`yolo-detect`) | **Integrato nell'app** | Motore tract CPU; perde atlete, può rilevare arbitri/pubblico |
| Overlay palla e proposte persona nel wizard | **Integrato nell'app** | Generazione RF-DETR/VballNet da desktop e web locale (WASM CPU); import JSON resta come percorso avanzato |
| RF-DETR nano quantized (`rf-detr`) | **Integrato nell'app + CLI** | Passo Persona: «Genera proposte RF-DETR»; CLI `person-rfdetr` resta per valutazione; proposte non confermate, arbitri/panchina esclusi dall'utente |
| VballNetGridV3 (`vballnet-grid`) | **Integrato nell'app + CLI** | generazione automatica di tutte le traiettorie dell'intero video entrando nel passo Palla; CLI `ball-grid` resta; osservato/stimato/tocco nastro distinti |
| Adattatore `vball-external-2` | **Strumento CLI** | Conversione bidirezionale, associazioni importate come proposte |
| Autocalibrazione campo, ReID, azioni, 3D automatico | **Sperimentale / non integrato** | Proposta da correggere e confermare; nessun ReID automatico; demo 3D manuale separata |

Il manifest `models/manifest.json` dichiara un contratto tensoriale esplicito
per modello: `yolo-detect` (campi `class_count`/`person_class`/`ball_class`),
`rf-detr` (box+logit, `person_class_index`, score sigmoid) e
`vballnet-grid` (sequenza grayscale, griglia per fotogramma). I campi YOLO
non vengono mai inventati per gli altri modelli. Il caricamento verifica
checksum SHA-256 e contratto di ogni voce; il motore YOLO rifiuta per
contratto i modelli non YOLO, che si usano con i loro strumenti CLI.
Al primo avvio dell'app desktop, RF-DETR (28,8 MB) e VballNet (4,6 MB)
vengono scaricati dagli URL del manifest con progresso, verificati SHA-256
e messi in cache nella cartella dati dell'app; agli avvii successivi, se la
cache è valida, non si scarica nulla. Se manca la rete o il checksum non
torna, l'app si apre comunque, dichiara l'errore e offre riprova o
installazione da file locale (stessa verifica SHA). YOLOv8n resta incluso.
Ogni elaborazione lunga mostra **una sola barra nel passo corrente** del
wizard, con percentuale e messaggio di fase: preparazione, download modelli
con MB scaricati, verifica SHA-256, campionamento/fondo mediano/adattamento
per il rilievo campo, decodifica, inferenza fotogrammi, filtro/ponti palla,
inserimento risultati, fatto, errore o annullamento. La barra è accessibile
(`progress` etichettato, annunci `aria-live` solo a cambi fase e traguardi),
non blocca il resto dell'interfaccia e offre Annulla quando il lavoro è
annullabile.
Nel passo **Fotogramma** la navigazione sta sotto il video: play/pausa,
±10 secondi, fotogramma precedente/successivo, barra di scrub con marcatori
e tempo/durata. Per video di almeno 8 secondi l'app analizza da sola i primi
120 secondi con al massimo 61 miniature leggere su CPU, senza modelli, e
propone cinque fotogrammi cliccabili con miniatura, tempo, punteggio e
criteri dichiarati: campo visibile, nitidezza, poche occlusioni/atlete
sparse rispetto al fondo mediano, rete/pali e luminosità. È una proposta:
l'utente può annullare la ricerca, ignorarla e scegliere liberamente con la
barra.
Packaging Linux: `npm run desktop:dev` prepara da solo lo staging ORT
(`scripts/prepare-ort.mjs`, download solo la prima volta) perché Tauri
valida le risorse del bundle anche in sviluppo e lo staging è gitignored:
su un clone pulito non serve nessun passo manuale. Lo script scarica
ONNX Runtime 1.22.0 ufficiale (archivio con SHA-256 fissato) e lo
impacchetta come risorsa
dell’app; `ort` lo carica esplicitamente (`load-dynamic`), nessun download
di librerie native in build e nessuna dipendenza da ONNX Runtime di sistema.
Il `.deb` dichiara `ffmpeg` come dipendenza (fornisce `ffmpeg`/`ffprobe`);
AppImage non è ancora tra i target Linux; altre piattaforme richiedono ancora FFmpeg nel PATH e la loro
libreria ORT fissata/verificata. Prova installato: `rallylab --smoke-test
VIDEO OUT.json` esercita risorsa ORT, cache app-data con download+SHA al
primo avvio, proposte RF-DETR e traiettoria VballNet senza dialoghi file.

Verifica reale del motore incluso: `npm run engine:smoke` esegue YOLOv8n
sulla clip inclusa attraverso il manifest distribuito e controlla frame,
rilevamenti, checksum e provenienza.
