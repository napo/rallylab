# Verifica congelata su tre ulteriori spezzoni

**Raccomandazione: mantenere il banco di prova offline; non integrare ancora
la riassociazione automatica nell'app, nemmeno tramite un semplice interruttore
sperimentale.** Sono osservabili recuperi di buchi brevi, ma anche propagazione
di un falso positivo e numerose corrispondenze individuali non verificabili.

Aprire l'unico [confronto visuale](confronto.html): contiene il video affiancato
di 75 secondi, i tre capitoli, risultati, CPU e tutte le 74 decisioni con prove.
Il video è anche disponibile direttamente come [confronto.mp4](confronto.mp4).

## Esperimento di riferimento preservato e algoritmo congelato

Riferimento: `../2026-12-24-libero-low-confidence/`, inclusi diagnosi originale,
cache, risultati, sorgenti e ZIP. Nessun file precedente è stato cambiato.
Nessuna modifica a interfaccia, modello, soglia globale, wizard, formazioni,
conflitto 22/24 o 3D.

Il file `native/src/reassociate.rs` è **identico byte per byte** a quello del
riferimento, SHA-256:

`2f8f4ca4b4c186e0b4c2ccf9a38a4330201c8a74e586e3e2cf1c510efbab3caa`

Nessuna soglia, geometria o regola è stata adattata agli spezzoni. Forti ≥0,30;
deboli [0,05;0,30), soltanto persone; nascita ID solo dai forti; due osservazioni
forti precedenti; gap e ultimo forte ≤0,6 s; stesso IoU, previsione causale del
punto inferiore centrale, limiti geometrici e assegnazione reciprocamente
univoca. Un debole non conferma identità e non aggiorna la storia forte.

La copia del runner differisce solo per intervalli parametrizzabili e misure
CPU/wall nel replay. Il codice del tracker resta immutato. Replay sul vecchio
caso: tutti i fotogrammi e l'audit sono identici al riferimento, rimossi solo i
nuovi campi dei timer. **18 test Rust passati.**

## Video, selezione e campionamento

Originale locale: `/home/napo/Desktop/compresso.mp4`, 1280×720, 60 fps, durata
8004,5 s. SHA-256:

`0075ad7770605788385f129a6018d40d3696765361a9e7e13ecfbbd75755599b`

Tre intervalli disgiunti fissati in [protocol.json](protocol.json) **prima di
eseguire i tracker**, sulla sola ispezione delle immagini originali:

| Spezzone | Tempo originale | Durata | Fenomeni visibili |
|---|---|---|---|
| A | 600–625 s | 25 s | Movimenti/incroci vicino alla rete, occlusioni dal soggetto in primo piano, uscita parziale e rientro di un'atleta al bordo destro. |
| B | 2398–2423 s | 25 s | Gruppi ravvicinati, passaggio verso la camera, uscite complete e parti del corpo che scompaiono/riappaiono al bordo inferiore. |
| C | 4798–4823 s | 25 s | Azione, salto, raggruppamento e separazione delle atlete presso la rete e davanti alla camera. |

Sono 225 campioni a **3 fps**, identici per i due tracker; lo stato riparte da
zero all'inizio di ogni spezzone. Il rilevatore è il modello piccolo incluso,
640×480, con fotogramma intero: nessun crop e nessun modello 960. Il modello
vede contenuto ridotto a 640×360 più padding originale. Stessi preprocessing,
classi, score e NMS del riferimento. Non sono stati aggiunti riempimenti a
dodici persone o posizioni interpolate.

Il campionamento a 3 fps non osserva tutti i movimenti nei 60 fps originali.
Le uscite complete non sono considerate automaticamente errori del tracker.
Il caso al bordo A è un **rientro dopo uscita parziale**, verificato con contesto
esteso in [A-bordo.jpg](A-bordo.jpg). Le uscite vicine alla camera in B sono in
[B-uscite.jpg](B-uscite.jpg). L'identità dopo assenze complete prolungate non ha
qui riferimenti indipendenti: resta incerta, non un recupero dimostrato. Il
limite di 0,6 s è invariato; non è re-identificazione a lungo termine.

## Revisione: cosa è verificato e cosa rimane incerto

Tutte le **74 nuove osservazioni deboli** sono state ispezionate su quattro
immagini: ultimo forte precedente, baseline al caso, variante al caso,
osservazione successiva disponibile. I frame successivi servono **solo alla
revisione**, non alle decisioni causali del tracker. Sono state inoltre
ispezionate le 20 famiglie di ritorni forti con lineage diverso, al primo e
all'ultimo ritorno. Prove complete in `review-sheets/`, decisioni e note in
[review.json](review.json), ritorni forti in [lineage-review.json](lineage-review.json).

È una revisione visiva locale dell'assistente, da confermare: **non** è un
dataset completo di annotazioni indipendenti. Non si pretende di conoscere
tutte le perdite o tutti gli scambi nei 225 campioni. I contorni già difettosi
della baseline non diventano corretti perché il collegamento è coerente.
Un'associazione è “coerente locale” se la stessa persona resta distinguibile
nei frame di controllo, anche con un contorno parziale; i gruppi non separabili
e le occlusioni non risolte sono “incerti”. Le persone esterne al gioco sono
distinte dalle atlete.

| Spezzone | Eventi deboli revisionati | Lacune baseline visibili in questi eventi | Riagganci coerenti variante | Di cui su atlete | Riagganci errati | Incerti |
|---|---:|---:|---:|---:|---:|---:|
| A | 26 | 13 | 12 | 12 | 1 | 13 |
| B | 28 | 20 | 20 | 15 | 0 | 8 |
| C | 20 | 9 | 9 | 8 | 0 | 11 |
| **Totale** | **74** | **42** | **41** | **35** | **1** | **32** |

Le 42 lacune sono soltanto quelle verificabili fra gli eventi deboli
revisionati, **non tutte le mancate della baseline**. Nei 32 casi incerti la
persona può essere presente, ma la corrispondenza o il contorno sono dubbi;
non vengono contati come successi né automaticamente come errori. Uno di
questi casi ha una lacuna baseline visibile ma contorno variante fuso.
Sei dei 41 riagganci coerenti riguardano arbitro o persone a bordo campo:
non sono sei atlete recuperate.

### Peggioramento concreto e casi ambigui

**A, 619,000 s, evento A-057-T112:** la variante prolunga un riquadro sul palo/
struttura, mentre la giocatrice visibile è alla sua sinistra. Il forte
precedente era già un contorno difettoso: lo stadio debole ne prolunga la vita
invece di lasciarlo cadere come nella baseline. È una riassociazione errata
verificabile, non un recupero di atleta.
[Prova: pagina 4, riga 4](review-sheets/page-04.jpg).

Incroci e gruppi: per esempio A-023-T49, A-063-T105, C-019-T44 e C-062-T80
producono contorni su persone sovrapposte o in incrocio. Non è possibile
confermare la singola identità. Il fatto che la geometria accetti un solo
candidato non garantisce che quel contorno appartenga a una sola persona.

### Cambi di identità e rinumerazione

La semplice differenza numerica fra ID di due esecuzioni non è uno scambio:
evitare una nascita cambia i numeri delle nascite successive. Il confronto usa
quindi il primo evento forte di nascita `(frame, anchor)` come lineage.

Le 223 osservazioni forti con lineage diverso formano **20 collegamenti**:

| Spezzone | Ritorni con continuità locale coerente | Collegamenti incerti |
|---|---:|---:|
| A | 4 | 2 |
| B | 8 | 0 |
| C | 4 | 2 |
| Totale | **16** | **4** |

Nei 16 casi coerenti la baseline avvia un nuovo ID al ritorno forte, mentre
la variante mantiene la traccia attraverso il buco breve. Quattordici
riguardano atlete e due altre persone. Questo è un riscontro locale di
frammentazione evitata; **non sono 223 scambi evitati**.

Non sono stati accertati scambi da una persona a un'altra nei casi risolti.
**Non equivale a zero ID switch globali:** le 32 corrispondenze deboli e i 4
collegamenti forti incerti non permettono quella conclusione, e le altre
traiettorie comuni ai due tracker non hanno annotazioni complete.

## Tempo CPU: stessa inferenza, tracker confrontati dalla cache

Computer locale Intel Core i7-1370P, Linux x86_64; motore tract-onnx 0.23.12,
build Rust release. Versioni, affinità, hash e ambiente in `environment.json`.
Misure seriali, un warmup e tre processi misurati per tracker e spezzone,
ordine bilanciato A-B-B-A-A-B. Le mediane sono sui 75 campioni di ogni spezzone.

| Spezzone | Inferenza condivisa CPU / wall | Replay baseline CPU / wall | Replay variante CPU / wall |
|---|---|---|---|
| A | 12,858 / 9,164 s | 0,651 / 0,652 s | 0,935 / 0,936 s |
| B | 13,270 / 8,872 s | 0,701 / 0,701 s | 0,863 / 0,863 s |
| C | 13,046 / 8,700 s | 0,782 / 0,782 s | 1,389 / 1,391 s |

Inferenza: una sola volta per spezzone, inclusi caricamento/ottimizzazione
modello, FFmpeg e dump dei tensori; CPU dei processi figli attesi inclusa.
CPU può superare wall perché decoder e librerie usano più thread. La stessa
cache grezza alimenta entrambi i tracker; nessuna nuova rete per i replay.

Replay: lettura dei tensori, parser/NMS diagnostici (compreso doppio parsing di
controllo), associazione, audit/asserzioni e JSON. Non è il costo del solo
matching, né il tempo di una pipeline di produzione ottimizzata. Non sommare
queste due fasi diagnostiche per promettere FPS dell'app.

L'orologio CPU del processo misura anche la sezione interna di associazione
**più audit/controlli**:

| Spezzone | Baseline | Variante |
|---|---:|---:|
| A | 0,694 ms | 22,455 ms |
| B | 0,870 ms | 13,799 ms |
| C | 0,822 ms | 30,716 ms |

L'audit dettagliato della variante contribuisce a questo costo. I dati grezzi
di ogni ripetizione sono nei `performance.json` dei tre spezzoni. Il secondo
accesso ha verificato e riusato tutte le cache, senza inferenze o nuovi replay.
I tempi conservati restano quelli delle vere esecuzioni, non quelli della hit.

## Raccomandazione sull'integrazione

I buchi di un singolo campione possono essere colmati e alcune frammentazioni
si evitano. Tuttavia, **1 errore verificabile e 32 casi incerti su 74 nuove
osservazioni**, insieme a contorni fusi su gruppi e strutture, non giustificano
ancora riassociazioni automatiche nell'app. I numeri non sono una stima del
tasso di errore su tutte le atlete: i casi sono selezionati dalle proposte del
tracker e appartengono alla stessa camera/registrazione.

Mantenere questa versione come modalità di ricerca offline. Un'eventuale
futura modalità nell'app dovrebbe presentare soltanto proposte deboli separate
da verificare, con astensione esplicita sui casi ambigui e senza conferma
automatica. Prima servono revisione indipendente dei casi dubbi e una verifica
su registrazioni diverse. Nessuna di queste modifiche è stata implementata qui.

## Riproduzione e conservazione

Sorgenti sperimentali in `native/`, parametri/intervalli in `protocol.json`.
La build riusa il target locale ma crea un binario distinto; il binario
originale e quello dell'esperimento precedente restano separati.

```sh
CARGO_TARGET_DIR="$PWD/engine/target" cargo build --locked --offline --release --manifest-path saved-work/2026-12-24-tracker-validation/native/Cargo.toml
CARGO_TARGET_DIR="$PWD/engine/target" cargo test --locked --offline --release --manifest-path saved-work/2026-12-24-tracker-validation/native/Cargo.toml
python3 scripts/validate-frozen-tracker.py run
python3 scripts/validate-frozen-tracker.py frames
python3 scripts/validate-frozen-tracker.py video
python3 scripts/validate-frozen-tracker.py report
```

`events` e `sheets` rigenerano i candidati alla revisione e le schede, ma non
sostituiscono le decisioni manuali in `review.json`. I file di contesto e la
revisione dei ritorni forti sono prove locali conservate. Per una nuova
campagna archiviare prima tutta la cartella: non cambiare parametri in mezzo
alle misure né mescolare cache di versioni diverse.

Le cache sotto A/B/C contengono float32 grezzi con hash, forma e provenienza.
Le decisioni umane di revisione non entrano nella chiave dell'inferenza.
Il modello non è incluso nei risultati e non è stato copiato o modificato.
Il video originale resta nel percorso locale; il confronto contiene solo i
75 secondi selezionati, affiancati e senza audio. Nessun servizio cloud,
training o trasferimento del video è stato utilizzato.

Rapporto strutturato: [comparison.json](comparison.json). Conservazione:
`before-sha256.json` e `preservation-verification.json`. Il controllo include
esplicitamente il riferimento precedente e la sua cache grezza.
