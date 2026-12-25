# Seconda verifica del tracker congelato — D/E/F

**Raccomandazione: conservare la baseline. Non integrare ora la riassociazione
automatica, neppure con un semplice interruttore sperimentale nell’app.** Sono
visibili recuperi brevi, ma anche uno scambio di persona aggiuntivo verificato
e propagazioni di falsi positivi. Il costo CPU misurato non è il motivo
principale per rimandare: è l’affidabilità dell’identità.

Aprire [confronto.html](confronto.html): unico confronto visuale con video
sincronizzato di 75 secondi, capitoli D/E/F, prove mirate, tutte le decisioni,
tempi e limiti. [Video diretto](confronto.mp4), senza audio.

## Conservazione e separazione

Il riferimento precedente [A/B/C](../2026-12-24-tracker-validation/README.md)
e il [caso originale del libero](../2026-12-24-libero-low-confidence/README.md)
restano intatti. Questa è una **seconda serie**, con altri tre intervalli,
non una sostituzione dei risultati precedenti. Nessuna modifica a wizard,
formazioni, conflitto 22/24, 3D, interfaccia dell’app, modello distribuito o
soglia globale. Nessun training, servizio cloud o risorsa a pagamento.

`native/src/reassociate.rs` è identico al riferimento originale e alla prima
serie, SHA-256:

`2f8f4ca4b4c186e0b4c2ccf9a38a4330201c8a74e586e3e2cf1c510efbab3caa`

È stato riutilizzato **lo stesso eseguibile Rust release già compilato** della
prima serie, SHA-256:

`00528562ae2b068ca797ede2a216f349053cfd8289ada1f5f875bc8e389cc366`

Il wrapper cambia soltanto la cartella di uscita e gli intervalli del banco
di prova. Non cambia l’algoritmo o i parametri. Nascite ID soltanto da forti
≥0,30; deboli persona in [0,05;0,30), soltanto per tracce attive non assegnate,
con almeno due forti precedenti, ultimo forte e ultima osservazione entro
0,6 s, IoU ≥0,25 e limiti geometrici originali. Previsione causale del punto
inferiore centrale, reciprocità univoca, priorità ai forti. Nessun futuro
usato dal tracker; i fotogrammi successivi servono alla sola revisione.
I deboli non confermano identità e non aggiornano la storia forte.

Replay di regressione sul caso originale a sei istanti: fotogrammi e audit
identici, esclusi i timer. Eseguito il binario dei test esistente: **18 passati**
([tests.log](tests.log)). Hash e confronto dei file precedenti in
[preservation-verification.json](preservation-verification.json).

## Selezione, video e cache

Originale già locale: `/home/napo/Desktop/compresso.mp4`, 1280×720, 60 fps,
8004,5 s. SHA-256:

`0075ad7770605788385f129a6018d40d3696765361a9e7e13ecfbbd75755599b`

Intervalli fissati in [protocol.json](protocol.json) prima dei risultati dei
tracker, sulla [selezione di immagini originali](selection-contact.jpg):

| Serie | Tempo originale | Durata | Contesto |
|---|---|---|---|
| D | 3600–3625 s | 25 s | Ingressi dal bordo inferiore, avvicinamento alla panchina, corpi parziali, occlusioni e ricomparse. |
| E | 5400–5425 s | 25 s | Incroci, rete e raggruppamento di atlete con uniforme simile. |
| F | 7200–7225 s | 25 s | Azione, tuffo, atleta a terra, incroci e occlusioni vicino al libero e alla rete. |

Sono 75 campioni per intervallo, **225 a 3 fps**; stesso istante e tensore per
entrambi i tracker, stato inizializzato da zero per ogni intervallo. Questo
non equivale a testare tutti i movimenti nei 60 fps originali.

D documenta ingressi e ricomparse dopo occlusioni; **non è verificata con
certezza una stessa atleta che esca completamente e poi rientri completamente
in questa nuova serie**. Non assegniamo quindi un successo su quel requisito.
Le prove ai bordi della prima serie restano disponibili separatamente:
[A, uscita parziale e rientro](../2026-12-24-tracker-validation/A-bordo.jpg),
[B, uscite vicine alla camera](../2026-12-24-tracker-validation/B-uscite.jpg).
L’identità dopo una lunga assenza resta incerta; il limite di 0,6 s è invariato
e non costituisce re-identificazione a lungo termine.

Modello incluso `models/yolov8n.onnx`, ingresso 640×480, fotogramma intero
(letterbox originale: contenuto 640×360 più padding). Nessun crop, variante
960, modello nuovo o numero forzato di rilevamenti. SHA modello:

`fa2c856b0effedce4f49fffd121f438247a64c8f633bf0e6d5e5960e869ccc5a`

Inferenza nel motore **Rust/tract CPU**, non sostituita da ONNX Runtime.
Eseguita una volta per intervallo; `D/E/F/raw-cache/` contengono i tensori
condivisi. Manifesti con hash di video, modello, eseguibile, preprocessing,
intervalli e ogni file. La seconda esecuzione verifica tutti gli hash e
riutilizza cache e misure: [run-cache-hit.log](run-cache-hit.log). I tempi
originali restano nei manifesti; `inference_cache_hit=true` indica la verifica
successiva, non un’inferenza istantanea.

## Risultati revisionati e incertezza

Tutte le **97 osservazioni deboli** sono state ispezionate su ultimo forte
precedente, baseline al caso, variante al caso e successiva osservazione.
Decisioni in [review.json](review.json), prove in `review-sheets/`. Sono
osservazioni, **non persone uniche o episodi indipendenti**. Revisione manuale
dell’assistente, non annotazioni indipendenti complete: non dichiariamo
accuratezza, richiamo, IDF1, MOTA o un modello vincitore.

| Serie | Deboli revisionati | Lacune baseline visibili nei casi | Riagganci coerenti variante | Di cui atlete | Osservazioni errate/compromesse | Incerti |
|---|---:|---:|---:|---:|---:|---:|
| D | 26 | 14 | 14 | 4 | 0 | 12 |
| E | 29 | 17 | 17 | 14 | 1 | 11 |
| F | 42 | 29 | 29 | 21 | 5 | 8 |
| Totale | 97 | 60 | 60 | 39 | 6 | 31 |

Dei 60 coerenti, 18 riguardano persone a bordo campo e 3 l’arbitro. Il
riaggancio è localmente coerente anche se il contorno è parziale; non dimostra
la correttezza dell’identità per tutta la traccia. Le 60 lacune della baseline
sono quelle visibili nei campioni aggiunti coerentemente dalla variante:
**non tutte le perdite dei due tracker**. Nessuna osservazione forte viene
rimossa o modificata; il confronto degli ID usa l’origine `(frame, anchor)`,
non la semplice uguaglianza dei numeri.

Le 168 osservazioni forti con diversa origine si riducono a **37 gruppi** di
ritorno forte. Controllati ponte, primo e ultimo forte: **19 coerenti locali
(15 atlete), 1 errato, 17 incerti**. Per D: 5/0/8; E: 7/0/4; F: 7/1/5.
I giudizi sul ritorno forte sono separati da quelli sul singolo debole:
un ponte localmente corretto può portare poi a un contorno composito.
Vedere [lineage-review.json](lineage-review.json) e `lineage-sheets/`.

Regressioni verificate:

- **Uno scambio aggiuntivo fra atlete**, F-038-T85. T85 nasce sul libero
  bianco a 7212,000 s; dopo il debole ambiguo a 7212,667 s, i forti a
  7213,000–7213,667 s identificano la compagna scura, con il libero visibile
  accanto. La baseline interrompe T87 e crea T99 sul forte scuro; la variante
  conserva T85 del libero. Tre forti successivi sono **un episodio**, non tre
  scambi. Il debole F-042-T85 eredita l’identità sbagliata, non crea un secondo
  scambio. [Confronto temporale](context/F-T85-comparison.jpg),
  [contesto esteso](context/F-T85.jpg). La regione del primo debole resta
  ambigua localmente; è la successione successiva a provare lo scambio.
- **Tre prolungamenti di falsi positivi sul palo**: E-044-T82 a 5414,667 s,
  F-044-T101 a 7214,667 s, F-064-T128 a 7221,333 s. Le tracce erano già nate
  da osservazioni forti difettose; i deboli le prolungano, non creano nuovi ID.
- **Un prolungamento da atleta a struttura**, F-020-T39 a 7206,667 s. Il ponte
  precedente era localmente coerente sull’atleta; il forte successivo ingloba
  atleta/struttura, poi il debole resta sulla struttura mentre l’atleta è
  spostata a sinistra. [Prova](context/F-T39-comparison.jpg). Il primo ritorno
  forte composito resta classificato incerto, non recupero corretto.

Questi sono sei campioni errati/compromessi, **non sei errori indipendenti**.
Non attribuiamo alla variante ogni deriva già presente nei forti: per esempio
il contorno arancione/atleta di D è composito in entrambe le versioni
([contesto](context/D-T61-comparison.jpg)) e la continuità rimane incerta.
Il totale globale degli scambi o perdite di ciascun tracker non è noto.

Esempi di recuperi coerenti da controllare: D-033-T52 a 3611 s (atleta piegata
alla panchina, pagina 3 riga 1), F-021-T28 a 7207 s (tuffo, pagina 11 riga 2),
F-064-T111 a 7221,333 s (libero piegato, pagina 16 riga 6). L’atleta seduta
F-034-T75 è localmente coerente; il forte successivo ingloba anche il libero
e non viene considerato un ritorno d’identità corretto.

Nelle prove di contesto rosso evidenzia la traccia esaminata e ciano le altre;
nel video affiancato verde indica forte e arancio tratteggiato debole non
confermato. Numeri sulle maglie visibili nelle immagini non sono input del
tracker e non è stata richiesta alcuna formazione o calibrazione.

## Tempi misurati su questo computer

Intel Core i7-1370P, Linux, stesso binario release, CPU locale. Per il replay:
un warmup per modalità e tre processi misurati ciascuna, ordine bilanciato
baseline/variante/variante/baseline/baseline/variante. Mediane:

| Serie, 75 campioni | Inferenza condivisa CPU / wall | Replay baseline CPU / wall | Replay variante CPU / wall | Associazione + audit CPU baseline / variante |
|---|---:|---:|---:|---:|
| D | 13,899 / 9,552 s | 0,710 / 0,710 s | 0,956 / 0,957 s | 0,747 / 19,588 ms |
| E | 14,732 / 10,584 s | 0,946 / 0,947 s | 1,442 / 1,442 s | 1,058 / 32,642 ms |
| F | 16,570 / 12,092 s | 0,874 / 0,875 s | 1,263 / 1,263 s | 1,089 / 21,048 ms |

L’inferenza comprende caricamento grafo, FFmpeg e dump tensori; CPU include i
figli attesi e può superare wall per il parallelismo. È condivisa e non va
conteggiata due volte. Il replay comprende lettura dei tensori, doppio
parser/NMS diagnostico, associazione, controlli, audit e JSON. Il timer interno
isola associazione **più audit/validazione**, non il matching ottimizzato della
produzione. L’overhead interno misurato è piccolo rispetto all’inferenza, ma
non dà una garanzia di FPS dell’app. Nessun confronto temporale fra differenti
runtime o fra modello piccolo/960 in questa prova.

Valori non arrotondati in [comparison.json](comparison.json); singole prove
in `D/E/F/performance.json`, inferenza nei manifesti, ambiente in
[environment.json](environment.json). Nessuna nuova inferenza durante il
confronto dei tracker o la revisione delle immagini.

## Raccomandazione

Conservare la baseline e l’esperimento offline. I ponti brevi sono utili in
alcuni casi verificabili, ma lo stesso algoritmo invariato propaga strutture
e abilita almeno uno scambio fra atlete. L’aumento dei riquadri o la continuità
degli ID non dimostrano un miglioramento.

Prima di un’eventuale integrazione come modalità sperimentale servono revisione
indipendente, annotazioni delle sequenze critiche e criteri per astenersi su
gruppi/strutture. Una modalità futura potrebbe esporre proposte deboli da
revisionare esplicitamente, senza confermare identità automaticamente. Questa
prova non implementa tale modalità e non adatta l’algoritmo ai casi scoperti.
I sei intervalli delle due serie sono della stessa camera/registrazione,
non sei partite indipendenti.

## Riproduzione e dipendenze

Dalla radice del progetto:

```sh
python3 scripts/validate-frozen-tracker-batch2.py run
python3 scripts/validate-frozen-tracker-batch2.py report
```

`run` verifica hash, regressione e cache; se cache e misure sono presenti non
riesegue inferenza/replay. Conservare `review.json` e `lineage-review.json`:
sono decisioni manuali, non metriche dedotte dal numero delle tracce.
`lineage` conserva i campi di revisione temporale già presenti.

Per rigenerare soltanto le immagini, con Python, Pillow, NumPy e Matplotlib
locali: azioni `frames`, `sheets`, `video` del wrapper; inoltre
`render-context.py`, `render-lineages.py`, `render-comparisons.py` in questa
cartella. `frames` usa FFmpeg sul video originale. Il rendering è escluso dai
tempi del motore. Cache, video sorgente e modello rimangono risorse locali;
i file HTML usano percorsi relativi.

Il binario è `engine/target/release/rallylab-tracker-validation`; dipendenze
native congelate in `native/Cargo.toml` e `Cargo.lock` (tract incluso). Per
ricompilare servono Rust/Cargo e le dipendenze già presenti nella cache locale;
non è stata effettuata alcuna ricompilazione o installazione in questa serie.
Il wrapper riusa il banco della prima serie in
`scripts/validate-frozen-tracker.py`. Le prove visuali si aprono anche senza
un server; non caricano risorse esterne.

## Verifica dell’archivio D/E/F

Dopo il controllo delle cache con il comando `run`, eseguire dalla radice
`python3 saved-work/2026-12-24-tracker-validation-02/verify-results.py`.
Lo script confronta i 698 file elencati in `before-sha256.json` con lo stato
iniziale dell’esperimento. Eventuali modifiche successive a quei file vanno
esaminate prima di ripetere la verifica. Controlla anche le 97 corrispondenze
tra decisioni e osservazioni deboli, le cache, i metadati video e i collegamenti
locali. Legge il registro dei test Rust. Rigenera i due rapporti JSON di
conservazione e ambiente con i dati disponibili al momento della verifica.
La valutazione visiva delle identità resta quella della revisione originale.
