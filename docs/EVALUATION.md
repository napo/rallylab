# Campione, identità e valutazione

Il percorso locale parte da `npm ci`, `npm run dev`, poi
http://127.0.0.1:1420/tracking-legacy.html → **Prova con il video di esempio**.
Non richiede questa chat, Python o una GPU. Questa procedura riguarda gli strumenti
tecnici precedenti; `tracking.html` contiene il nuovo percorso foto e mappa.
Le annotazioni del nuovo percorso non completano i riferimenti delle metriche.

## Stato dei dati

Sono inclusi tre PNG a 132, 133 e 133.666667 secondi e un JSON revisionabile.
La bozza contiene tre riquadri disegnati visivamente per una sola atleta
chiaramente riconoscibile a destra. `near-1` è temporaneo: correggere l’associazione
alla formazione prima di confermare le identità. Le altre undici identità sono
**non revisionate**. Nessun riferimento è completo. Non sono disponibili misure
globali di accuratezza, né dati di addestramento o validazione.

I sei risultati storici sul video originale 1280×720 sono 9,10,10,7,5,6 persone.
La nuova esecuzione locale sulla clip inclusa 960×540 produce 9,9,9,7,5,7.
Ridimensionamento e ricodifica rendono questi due input diversi; non confrontare
quei conteggi come misura di miglioramento. I riquadri includono persone estranee
al gioco e possono perdere atlete. L’originale completo non è incluso.

## Revisione

1. Assegnare le sei identità per squadra alla formazione iniziale. La vista da
   ciascuna linea di fondo mostra 4–3–2 davanti e 5–6–1 dietro. Le maglie restano
   vuote quando illeggibili. Se il libero è già in campo, indicare nella stessa
   posizione titolare sostituita, maglia effettiva e flag libero.
2. Per ciascun riferimento scegliere un’identità e disegnare un riquadro stretto
   sulle parti visibili. Le atlete parzialmente visibili hanno un riquadro; quelle
   completamente nascoste o fuori immagine hanno uno stato e nessun riquadro.
   Non dichiarare nascosta un’atleta soltanto per riempire dodici stati.
3. È possibile copiare e ridisegnare una proposta del modello: la provenienza
   resta registrata. Per riferimenti indipendenti nascondere le proposte e
   disegnare dal video; far controllare i riferimenti da un secondo annotatore.
4. Confermare il riferimento completo solo quando tutte le identità sono state
   revisionate e rese coerenti tra fotogrammi. Ripetere sugli altri riferimenti.
5. Selezionare una riga di rilevamento e associare l’atleta. Aggiungere col mouse
   eventuali persone mancate. Avviare le proposte di tracking, controllarle e
   confermare le associazioni sui fotogrammi successivi. Riquadri e ID corretti
   invalidano una vecchia associazione invece di spostare silenziosamente l’atleta.
6. Esportare il JSON. Per riaprire l’esempio: riaprire prima il campione incluso,
   poi importare il proprio JSON; l’offset 132 s viene mantenuto per quello stesso
   video. Per altri video aprire l’originale e importare il risultato corrispondente.
   È disponibile un salvataggio locale con annullamento nella pagina aperta;
   conservare comunque il JSON esportato come copia esplicita.

Il tracking delle identità è conservativo: associazioni IoU recenti e univoche;
la calibrazione importata può respingere salti incompatibili col campo. Le proposte
sono distinte dalle osservazioni confermate. Dopo una perdita la posizione resta
sconosciuta. Non c’è riconoscimento dell’aspetto, recupero dopo lunghe occlusioni,
vincolo tattico della formazione, sostituzione o gestione degli scambi successivi
del libero. Gli slot di rotazione non sono coordinate fisse.

## Protocollo delle metriche

Il pulsante **Mostra gli errori del riconoscimento**, nell’approfondimento del
passaggio 3, usa **raw_frames**, preservati separatamente dalle correzioni.
Solo riferimenti dichiarati completi contano. Si abbinano persone e atlete visibili
con IoU ≥0.5, assegnazione bipartita a cardinalità massima, visitando prima gli
archi con IoU maggiore. Non è il protocollo COCO AP. Si riportano:

- mancate e relativi ID atleta;
- falsi positivi e relativi ID traccia;
- precisione e richiamo sul campione completo;
- cambi dell’ID traccia assegnato alla medesima atleta tra osservazioni abbinate,
  anche attraverso una lacuna; non è IDF1 o MOTA.

Nessun riferimento completo significa precisione/richiamo `null`, non zero.
I riferimenti copiati dal modello possono introdurre bias e non sono una
validazione indipendente. Non scegliere soglie sul gruppo finale di valutazione:
selezionare su validazione e conservare un altro gruppo per la misura finale.

Con risultati calcolati sullo stesso file e sugli stessi tempi:

```sh
npm run evaluate -- riferimento-revisionato.json candidato-A.json candidato-B.json
```

Con la clip inclusa, dopo aver aggiornato `analysis` nel proprio dataset.json al
JSON revisionato, eseguire un candidato per volta in una directory nuova:

```sh
npm run benchmark -- web/examples/reference/dataset.json models/yolov8n.onnx /tmp/rallylab-baseline
```

Il comando verifica gli hash, esegue il motore Rust e salva `detections.clip.json`,
`engine.log` e `report.json`. Usa esplicitamente l’offset della clip per confrontare
le annotazioni; non rinomina i risultati come se appartenessero all’originale.
Il tempo riportato include avvio Cargo/caricamento modello, non è latenza pura.
Con riferimenti incompleti salva la prova e termina con codice **2**: smoke test
riuscito, accuratezza non misurabile. Un errore tecnico termina con codice 1.

Confronto pianificato, **non eseguito**: YOLOv8n COCO 480×640 attuale, lo stesso
checkpoint esportato 640×640 e 960×960, poi YOLOv8s COCO alla medesima risoluzione.
Servono checkpoint fidati forniti separatamente ed esportati col relativo manifest;
non basta modificare la dimensione nel manifest del modello statico esistente.
Ripetere sugli stessi fotogrammi e soglie; valutare errori e costo CPU, non solo il
numero delle persone. Nessun nuovo addestramento è stato deciso.

## Separazione dati

`dataset.json` usa un gruppo per registrazione, con `id`, `recording_id`,
`capture_session`, `split` (`train`, `validation`, `evaluation`), video e SHA-256,
offset temporale, percorso dell’analisi e lista di immagini con hash e indice.
I percorsi sono relativi al manifest. Tutta la clip attuale è `evaluation`.
La stessa sessione di ripresa deve rimanere nello stesso split, anche se suddivisa
in clip ricodificate. Il controllo respinge ID ripetuti, sessioni su split diversi,
video identici e immagini identiche tra registrazioni. Non può riconoscere da solo
due video quasi uguali rinominati: assegnare correttamente `capture_session`.

```sh
npm run dataset:check -- web/examples/reference/dataset.json
npm run dataset:export -- /dati/dataset.json /dati/export-nuovo
```

L’export richiede registrazioni train e validation distinte, completamente
revisionate. Esporta una classe `athlete`, riquadri YOLO normalizzati, data.yaml,
snapshot e hash di immagini/etichette/configurazione. Non esporta immagini o
etichette del gruppo evaluation nel dataset di training, soltanto i loro hash.
Con il campione incluso l’export viene intenzionalmente rifiutato.

`npm run reference:prepare` rigenera PNG e bozza iniziale inclusa: sovrascrive
quel campione, non i JSON esportati dall’utente. Annotare in una copia di lavoro.

## Workflow foto e mappa: lettura e regressione

`web/review-data.mjs` fornisce la lettura comune a riepilogo, valutazione ed
export del dataset. Un fotogramma lavorato usa le identità del workflow e le
esclusioni locali; le posizioni restano confermate soltanto con la matrice di
calibrazione corrente. La valutazione raw continua a misurare i risultati
originali; quella corrected rispetta le esclusioni. Entrambe allegano il report
`workflow`, senza trasformare le conferme in riferimenti indipendenti. Lo snapshot
del dataset conserva report e provenienza; una bozza `manual_visual_draft` non
abilita il training neppure con `complete: true`.

Gli export JSON delle due interfacce conservano l'intero documento e aggiungono
nel workflow i conflitti, mantenendo quelli storici. La schermata mostra anche
formazioni precedenti e conflitti, senza riscrivere riferimenti o osservazioni.

`tests/fixtures/rallylab-tracking.json` è la copia del file fornito il 23 dicembre
2026 da Downloads. Contiene sei fotogrammi originali, un fotogramma lavorato,
T4 confermata come #22, tre non giocatori e calibrazione confermata. Le dodici
maglie in `athletes.players` sono tutte `null` e le osservazioni sono vuote: questo
file non contiene i numeri della formazione del precedente export. Servirebbe
quel precedente JSON o il suo salvataggio locale per recuperarli.

`tests/review-data.test.mjs` verifica il doppio export attraverso gli handler DOM,
la conservazione ricorsiva di tutti i campi originali, le letture coerenti e
l'immutabilità della sorgente. Per provare un'altra copia dello stesso caso:

```sh
RALLYLAB_TRACKING_CASE=/home/napo/Downloads/rallylab-tracking.json npm test
```

La verifica UI usa DOM e canvas simulati; non certifica layout o decodifica video
in un browser reale.

### Recupero delle sole formazioni

Aprire `tracking.html` e importare prima il nuovo `rallylab-tracking.json`.
Espandere **Formazioni salvate e conflitti**, poi scegliere il precedente JSON
con **Recupera solo le formazioni da un export precedente**. L'anteprima elenca
le dodici posizioni e confronta i numeri prima/dopo; non modifica il documento.
Il pulsante **Recupera le formazioni mostrate** applica i soli valori recuperabili:
i valori già presenti e le conferme locali in conflitto restano attuali. Video e
set devono coincidere. Le vecchie associazioni sono lette soltanto per segnalare
possibili conflitti sullo stesso track e timestamp, ad esempio #24 contro #22;
non vengono copiate, né viene equiparata automaticamente l'identità delle due
maglie.

Il recupero registra nome e SHA-256 del file, provenienza disponibile, anteprima,
conflitti e correzione annullabile. Conserva riferimenti, calibrazione, esclusioni,
bozze, posizioni e associazioni del nuovo lavoro. Per controllare la persistenza,
attendere **Salvato su questo dispositivo**, esportare una copia, ricaricare la
pagina e premere **Riprendi il salvataggio locale**. Verificare formazione,
T4/#22, esclusioni T1/T2/T9 e conflitti; quindi importare anche la copia esportata
per verificare il recupero indipendente dal salvataggio del browser.

`tests/lineup-recovery.test.mjs` usa entrambi gli export reali, conservati in
`tests/fixtures/`, per verificare anteprima, isolamento delle associazioni,
riapertura locale e doppio export. Recupera le dodici maglie della formazione
e ignora tutte le 17 osservazioni storiche. Il conflitto T4/#24 contro T4/#22
a 132 secondi resta `needs_review` anche dopo la riapertura. Gli originali in
Downloads restano invariati.
