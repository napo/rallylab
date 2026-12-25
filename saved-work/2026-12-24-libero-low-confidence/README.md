# Diagnosi Rust e riassociazione debole del libero

Esperimento isolato del 24 dicembre 2026. **Baseline e app invariate.** Nessuna
modifica al modello distribuito, alla soglia globale 0,30, al motore dell'app,
al wizard, alle formazioni, al conflitto 22/24 o al 3D.

## Esito concreto

La diagnosi ONNX Runtime è stata riprodotta nel vero **tract Rust CPU** sul
modello incluso, ingresso 640×480 e fotogramma originale intero, senza crop:

- Candidato **5426**, clip **1,333333 s**: score persona Rust **0,0980085731**;
  diagnosi fornita **0,0980078280**; differenza circa **7,45×10⁻⁷**.
- Riquadro originale circa **[623,144; 261,135; 663,365; 321,402] px**.
- La soglia forte **0,30 lo esclude prima della NMS**. Nella diagnostica a
  0,05 sopravvive alla NMS; non diventa per questo una nuova identità.
- La prova a due stadi lo riassocia causalmente alla traccia **T6** già attiva.
  Nel frame successivo il rilevamento forte mantiene **T6**, mentre la
  baseline, dopo la perdita, assegna **T13**.

È una **riassociazione debole, non confermata**. Visivamente non è il candidato
esteso sulla persona dietro. Tuttavia, due altre associazioni presso la rete
e dietro la persona in nero sono ambigue e costituiscono rischi di peggioramento.
**Il recupero del caso richiesto non giustifica l'integrazione nell'app.**

Aprire [confronto.html](confronto.html), oppure:

- [Libero: baseline ed esperimento sui sei istanti](figures/libero-sei-istanti.png).
- [Rete: controllo delle altre associazioni](figures/rete-sei-istanti.png).
- [Fotogrammi interi, senza nascondere le altre persone](figures/intero-sei-istanti.png).
- [Revisione di tutti i riagganci e degli ID cambiati](review.md).
- [Verifiche numeriche e audit del candidato](verification.json).

Verde = osservazione forte ≥0,30. Arancione tratteggiato = candidato osservato
a bassa confidenza riassociato a una traccia esistente, **NON confermato**.
Rosso puntinato = candidato diagnostico sulla persona dietro, non assegnato al
libero. T sono track ID provvisori, non maglie o identità umane.

## Documento e dati ricevuti

Letto il README corretto dentro
`/home/napo/Downloads/rallylab-diagnosi-libero-01.zip`, SHA-256
`f7403f0c7a076f91c70ab0c615ac4a1bd676d016624969b8b264e838e50616c2`.
I cinque file sono estratti nella nuova cartella [diagnosis-source](diagnosis-source/):
README.md, diagnostic.json, frame-04-raw.npz, diagnose-portable.py e requirements.txt.
README e codice sono stati letti per riprodurre la pipeline nel motore Rust.

La diagnosi fornita usa ONNX Runtime CPU 1.26.0, NumPy 2.5.5 e FFmpeg 7.1.6.
Questa prova usa il computer locale, tract-onnx 0.23.12, Rust 1.98.1 e FFmpeg
8.1.2. Non si presume identità bit per bit fra runtime e versioni.

## Riproduzione nel motore Rust

Prima eseguito il binario release originale sulla clip inclusa: output in
[baseline-reproduced.json](baseline-reproduced.json), log separato. Tutti i sei
fotogrammi/rilevamenti sono identici a quelli del precedente confronto:
conteggi persone 9,9,9,7,5,7. Sono un controllo di riproducibilità, non qualità.

Una copia isolata del sorgente/lock Rust in `native/` conserva gli output grezzi
ONNX di tutti i sei istanti prima di soglia e NMS, e l'input NCHW del frame 4.
Modello, preprocessing, parser e motore di inferenza sono quelli originali.
Il parser diagnostico indicizzato è generato dal parser originale, conservando
le stesse operazioni float, classi, clipping, ordinamento e IoU NMS 0,45.
Il replay verifica in Rust che i risultati forti e gli ID della baseline siano
identici a quelli dell'inferenza appena eseguita.

Confronto con il file NPZ fornito ([tensor-comparison.json](tensor-comparison.json)):

- Input frame 4: errore massimo assoluto **0**, stesso tensore d'ingresso.
- Output di 529.200 valori: errore massimo assoluto **0,00088501**.
- Tutti i valori rispettano `abs(a-b) <= 0.001 + 0.001*abs(b)`.

Il file baseline originale serializza direttamente f32. Il bundle di audit
passa per `serde_json::Value`, che allarga f32 a f64: possono quindi cambiare le
cifre decimali nel JSON. Il controllo Python confronta i bit f32 ricostruiti,
mentre il controllo interno Rust confronta gli stessi valori nativi. Questo
non è un cambiamento dei rilevamenti.

Video unico `web/examples/clip-132-134.mp4`, SHA-256
`d6119f0032e27a548c89d69bb7d8c1ceabec5efdeac785ff7b3207f5e5d1f835`.
Modello incluso `models/yolov8n.onnx`, SHA-256
`fa2c856b0effedce4f49fffd121f438247a64c8f633bf0e6d5e5960e869ccc5a`.
Intervallo `[0,2)` s, fps=3, filtro `fps=3:start_time=0,scale=640:360`,
padding verticale 60+60, RGB float32 /255, padding 114. Offset originale 132 s.

## Politica sperimentale: deboli solo per tracce attive

Soglie richieste dal README: **forte ≥0,30**, debole **[0,05; 0,30)**.
Non sono soglie validate o ottimizzate per il deployment. L'algoritmo è in
`native/src/reassociate.rs`; le scelte geometriche sono esplorative.

1. Rilevamenti forti assegnati per primi con lo stesso matching IoU della
   baseline, stessa soglia 0,25 e stesso gap massimo 0,6 s. Solo i forti possono
   avviare nuovi ID. Classi e score forti non sono cambiati.
2. NMS a 0,05 solo nella copia diagnostica, senza cambiare la soglia dell'app.
   Per lo stadio debole sono ammesse soltanto persone, non la classe palla.
3. Considerate solo tracce già presenti all'inizio del frame e non associate
   a un forte. Servono due osservazioni forti precedenti; ultimo forte e ultima
   osservazione non devono essere più vecchi di 0,6 s.
4. Previsione causale del punto inferiore centrale, con velocità ricavata dalle
   ultime due osservazioni forti. Nessun frame futuro o interpolazione.
   Tolleranza orizzontale 1,25 larghezze e verticale 0,25 altezze; rapporti di
   larghezza/altezza fra 0,5 e 2; IoU con ultimo riquadro almeno 0,25.
5. Se il debole si sovrappone a un forte con IoU ≥0,25, non viene riutilizzato.
   Assegnazione **reciprocamente univoca**: esattamente un candidato compatibile
   per traccia ed esattamente una traccia compatibile per candidato. Altrimenti
   il caso rimane irrisolto, senza scelta arbitraria del massimo score.
6. Il debole conserva lo score originale, non incrementa il contatore ID, non
   aggiorna la storia forte o la velocità e non conferma identità. Il limite
   sull'ultimo forte impedisce una catena indefinita di osservazioni deboli.

Questo è un esperimento di associazione automatica, non una conferma del
registro delle atlete. Il bundle ha schema sperimentale e non è collegato alla
UI, a Tauri o al salvataggio del lavoro umano.

## Recupero e regressioni

Quattro osservazioni deboli accettate: T8 a 1,000 s; T7 e T6 a 1,333 s;
T5 a 1,667 s. Tutte riusano ID nati da osservazioni forti nel primo frame.
Questo elenco serve ad auditare **ogni cambiamento**, non a misurare qualità.

Il candidato 2374 (0,170042) è soppresso da 2373 durante NMS. Il 2373 rimasto
non passa la geometria di T6: IoU circa 0,107 e errore verticale dei piedi
circa 0,379 altezze. Il 5426 passa con IoU circa 0,259 ed errore verticale
circa 0,0021. Tutti i controlli per candidato/traccia e i motivi di scarto sono
conservati in [weak.json](weak.json).

Il caso del libero è recuperato localmente senza scambio osservato con la
persona dietro. **T7 vicino alla rete ha un riquadro che include più persone
sovrapposte; T5 nell'ultimo frame è occlusa e resta incerta.** Sono rischi di
associazione errata/contorno peggiore rispetto alla perdita esplicita. T8 non
ha una successiva riconferma forte nella clip. Non vengono occultati o
conteggiati automaticamente come successi. [Dettagli e limiti](review.md).

Nessuna nuova metrica di accuratezza, classifica o garanzia di assenza di
scambi. La prova copre una perdita breve su sei frame correlati, non dodici
identità o occlusioni lunghe. Nessuna persona completamente nascosta riceve
una posizione interpolata. La baseline rimane separata e invariata.

## Verifiche e riproduzione

Build release offline; **18 test Rust passati**: 7 originali più 11 su nascita
vietata da deboli, storia minima, riuso ID/score, scadenza, limite dall'ultimo
forte, ambiguità fra candidati/tracce, priorità dei forti, esclusione dei deboli
palla, persona dietro e riaggancio forte successivo.

Verifica causale reale: replay con soltanto i primi cinque frame, senza il
tensore del sesto; risultati e audit sui primi cinque identici alla sequenza
completa ([causality-verification.json](causality-verification.json)). Il
recupero a 1,333 s non usa il ritorno forte a 1,667 s per decidere.

Gli output grezzi tract sono in `raw-cache/`, con hash controllati dal manifest.
Replay baseline e sperimentale usano gli stessi tensori, senza rieseguire la
rete. Un secondo accesso verifica la cache e riusa i risultati. La durata
eventualmente registrata include dump tensori e non è un benchmark CPU.
Nessuna nuova dipendenza installata, nessun download di modello o video.

Dalla radice del progetto, con i file di questa cartella presenti:

```sh
python3 scripts/libero-low-confidence-probe.py prepare
CARGO_TARGET_DIR="$PWD/engine/target" cargo build --locked --offline --release --manifest-path saved-work/2026-12-24-libero-low-confidence/native/Cargo.toml
CARGO_TARGET_DIR="$PWD/engine/target" cargo test --locked --offline --release --manifest-path saved-work/2026-12-24-libero-low-confidence/native/Cargo.toml
python3 scripts/libero-low-confidence-probe.py run
python3 scripts/libero-low-confidence-probe.py render
```

`prepare` richiede il sorgente originale atteso (hash nel codice); `run` rifiuta
una cache con input/hash diversi. Prima di cambiare algoritmo e ripetere una
campagna, archiviare la cartella attuale. I frame baseline, tensori, audit e
parametri devono rimanere associati alla loro versione. La copia sperimentale
non modifica la crate Rust dell'app o le sue dipendenze.

Artefatti principali: `baseline-reproduced.json` (vero binario originale),
`baseline.json` e `weak.json` (replay Rust), `verification.json`, confronto
tensori, verifica causale, log test, sorgenti e patch leggibile. I dati della
diagnosi ricevuta restano in `diagnosis-source/`. Cache e file `.f32` sono
esclusi da Git e dai pacchetti di consultazione, ma presenti localmente.

Nessun training, risorsa cloud a pagamento, modifica al modello o integrazione
nell'app. Prima di promuovere la soluzione occorrono revisione dei casi ambigui
e prove su altre clip.
