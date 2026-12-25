# Terza configurazione CPU: ritaglio, baseline mantenuta

Prova del 24 dicembre 2026. **La baseline rimane il riferimento.** Wizard,
formazioni, conflitto 22/24, 3D, motore dell'app e modello distribuito non sono
stati modificati. Il confronto precedente e il suo ZIP sono preservati nella
cartella `../2026-12-24-cpu-detector/`. Questo esperimento è separato.

Aprire [confronto.html](confronto.html). Include tutte le sei immagini a tre
colonne, riportate sullo stesso fotogramma originale, e due dettagli identici:
libero e atlete vicino alla rete. Disponibili anche le tavole dedicate:

- [Libero, sei istanti](figures/libero-sei-istanti.png).
- [Rete, sei istanti](figures/rete-sei-istanti.png).
- [Fotogrammi interi, sei istanti](figures/tutti-i-sei-istanti.jpg).
- [Caso critico a 1,333 s](figures/confronto-04.png).
- [Osservazioni mirate, istante per istante](focus-review.md).

## Regione fissa e copertura esplicita

Ritaglio scelto visivamente prima di eseguire il rilevatore sulla terza
configurazione: **x=160, y=160, larghezza=800, altezza=380 pixel**, quindi
`[160,160] → [960,540]` sul video originale 960×540. Unica regione identica
nei sei istanti. Specifica e motivazione in [region.json](region.json).

Scelta prudente: include le atlete visibili, il pavimento della zona di servizio
visibile e margine intorno al gruppo; mantiene tutta la parte destra e inferiore
dell'immagine. Non è una segmentazione del campo o una calibrazione. A destra
e in basso il ritaglio raggiunge il bordo del file: non sono disponibili pixel
oltre il fotogramma. Non implica copertura di tutta la zona di servizio fisica,
né di persone che la ripresa non mostra. Sono esclusi il soffitto e parte della
panchina a sinistra, con persone presenti.

**Nessuna esclusione silenziosa:** la regione è contornata in arancione su tutte
le viste intere del ritaglio; l'esterno rimane visibile, attenuato e tratteggiato,
con la scritta **NON ANALIZZATA**. Per quelle persone non si dichiara assenza,
errore di rilevamento o esclusione dal gioco. I riquadri che toccano il bordo
entro 1,5 px sono rosa, per segnalare possibili tagli; non sono rimossi. I
rilevamenti JSON contengono regione, stato di copertura e sistema di coordinate.

## Configurazioni e coordinate

Tutte usano gli stessi pesi YOLOv8n COCO già verificati nel primo esperimento:

| Configurazione | Ingresso rete | Contenuto immagine dopo resize | Padding verticale |
|---|---|---|---|
| Baseline, fotogramma intero | 640×480 | 640×360 | 60+60 righe |
| Sperimentale 960, fotogramma intero | 960×544 | 960×540 | 2+2 righe |
| **Ritaglio sperimentale** | **640×480** | **640×304** da 800×380 | **88+88 righe** |

Baseline e ritaglio caricano esattamente lo stesso file del progetto
`models/yolov8n.onnx`, SHA-256
`fa2c856b0effedce4f49fffd121f438247a64c8f633bf0e6d5e5960e869ccc5a`.
La 960 riusa il modello statico derivato del confronto precedente, SHA-256
`6b372eb29a708dee925ce944b92a41088b24d5724efcde8a4d1cc44dbb9b880c`.
Provenienza e verifica pesi/tensori sono conservate nel rapporto precedente;
nessun nuovo modello o download è stato necessario.

Il ritaglio dà alle persone una scala d'ingresso lineare circa 1,2× rispetto
alla baseline, ma rimuove contesto e modifica l'allineamento al padding. Non
garantisce un miglioramento. La rete continua a calcolare un ingresso fisso
640×480: non si presume un risparmio di calcolo.

Pipeline: stessi istanti → crop nel decoder FFmpeg → resize/letterbox originale
→ medesimo modello/postprocessing → trasformazione affine al fotogramma intero.
Per un punto normalizzato `(u,v)` relativo al ritaglio:

```text
x_originale = 160 + 800*u
y_originale = 160 + 380*v
x_normalizzata_originale = x_originale / 960
y_normalizzata_originale = y_originale / 540
```

La trasformazione è applicata a entrambi gli angoli dei riquadri prima del tracker
IoU esistente. Nessuna omografia, calibrazione, assegnazione di maglia o
formazione. Il JSON conserva dimensioni 960×540; le figure usano lo sfondo
originale, senza ingrandire solo la colonna del ritaglio.

## Stessi sei istanti e protocollo CPU

Unico video: `web/examples/clip-132-134.mp4`, SHA-256
`d6119f0032e27a548c89d69bb7d8c1ceabec5efdeac785ff7b3207f5e5d1f835`.
Intervallo `[0,2)` s; fps=3; stessi filtri di ricampionamento, nessuna ricodifica
intermedia e nessun video ritagliato precalcolato. Il crop entra nel filtro:

```text
fps=3:start_time=0,crop=800:380:160:160:exact=1,scale=640:304
```

Tempi clip: 0 / 0,333333 / 0,666667 / 1 / 1,333333 / 1,666667 s.
Offset originale 132 s. Stesse confidence 0,30, NMS IoU 0,45, normalizzazione
RGB /255 e padding 114. Nessuna soglia scelta in base agli esiti.

Hardware: Intel Core i7-1370P, 20 CPU logiche, Linux x86_64. Rust 1.98.1,
tract-onnx 0.23.12, FFmpeg 8.1.2. CPU soltanto; variabili di threading non
impostate, affinità/versioni/hash registrati in [comparison.json](comparison.json).

**Nuova campagna uniforme sulle tre configurazioni:** un warmup ciascuna e tre
misure ciascuna, processi release nuovi, senza inferenze concorrenti. Ordine
bilanciato A-B-C / B-C-A / C-A-B: ognuna compare una volta in ogni posizione
del gruppo. Medesima definizione di tempo del confronto precedente.

| Configurazione | Tre misure sui sei frame | Mediana | Mediana / frame |
|---|---|---|---|
| **Baseline 640×480** | 1,174 / 1,085 / 1,431 s | **1,174 s** | 0,196 s |
| 960×544 | 1,510 / 1,610 / 1,726 s | **1,610 s** | 0,268 s |
| Ritaglio → 640×480 | 1,350 / 1,069 / 1,240 s | **1,240 s** | 0,207 s |

Sono tempi del processo completo: caricamento/ottimizzazione modello, ffprobe,
FFmpeg con eventuale crop, resize, rete, NMS, rimappatura coordinate, tracker e
scrittura JSON. Esclusi compilazione, generazione immagini e lettura cache. Non
sono tempi della sola rete né fps video in tempo reale. Campione piccolo,
frequenza e carico CPU variabili: le distribuzioni baseline/ritaglio si
sovrappongono. Non è dimostrato un vantaggio di velocità del ritaglio.

Non sono stati mescolati tempi storici/cached della baseline con nuove misure
del ritaglio. Il primo confronto resta immutato e ha i propri tempi. Qui tutte
le configurazioni sono state misurate nella stessa campagna e con lo stesso
binario sperimentale. Le ripetizioni danno rilevamenti identici per ciascuna
configurazione; baseline e 960 danno anche fotogrammi/rilevamenti **esattamente
identici** a quelli precedenti conservati in cache, inclusi ID e confidence.

## Riscontro sui casi richiesti

**A 1,333 s il libero confermato dall'utente resta senza riquadro in tutte e
tre le configurazioni**, pur essendo ben dentro il ritaglio. A 0,333 e 1,667 s
baseline e ritaglio lo racchiudono in un riquadro mentre la 960 lo perde; a
0,000 e 0,667 s cambia quanto del corpo è racchiuso. Non basta la presenza di
un riquadro per considerare corretto il contorno.

Presso la rete rimangono persone non separate, contorni parziali e proposte
ambigue vicino al palo o sovrapposte al soggetto in primo piano. A 1,333 s il
ritaglio non conserva il riquadro sul gruppo centrale presente nella 960.
I dettagli e i numeri locali sono in [focus-review.md](focus-review.md).

Non vengono usati i conteggi totali per decidere la qualità: includono persone
esterne al gioco e coperture diverse. Restano nei JSON grezzi per trasparenza.
**Nessuna accuratezza o classifica; nessuna promozione della 960 o del ritaglio.**
I riscontri sono locali su sei fotogrammi correlati, non una validazione su una
partita o su un insieme di annotazioni completo. La baseline rimane attiva.

## Isolamento, verifiche e riproduzione

Per lasciare invariato il motore dell'app, `native/` è una copia sperimentale
del suo sorgente e del lock. [native-changes.patch](native-changes.patch) mostra
ogni differenza: opzione ROI, crop prima del resize, ritorno alle coordinate
originali, provenienza e test geometria. Le dipendenze hanno gli stessi numeri
di versione/checksum del lock originale. La copia non viene usata da Tauri o
dalla pagina web. Non sono stati aggiunti flag al binario distribuito.

Sorgente originale atteso:
`e6520ec2922af5f09bc1b84cf0764ce865bc918effdf60014a12abbbb720ec91`.
Lo script si arresta se cambia, prima di preparare una copia da rivalutare.

Verifiche eseguite: build release offline, **9 test Rust passati** (7 esistenti
più mapping su coordinate note e limiti/overflow della ROI), confronto esatto
dei vecchi risultati baseline/960, sei timestamp e limiti geometrici verificati
su ogni esecuzione. Le tavole PNG complete e i due fogli dei dettagli sono
stati ispezionati visivamente; questo non è un collaudo browser della UI.

Cache per campagna con hash di binario/sorgente/video/modelli/manifest/ROI,
parametri, hardware e versioni. Secondo accesso `cache.hit=true`, stessi tempi
originali e integrità controllata dei JSON, senza nuove inferenze. Rendering
sempre dai rilevamenti salvati. Nessun riuso di associazioni umane.

Dalla radice del progetto:

```sh
python3 scripts/cpu-crop-probe.py prepare
CARGO_TARGET_DIR="$PWD/engine/target" cargo build --locked --offline --release --manifest-path saved-work/2026-12-24-cpu-crop/native/Cargo.toml
CARGO_TARGET_DIR="$PWD/engine/target" cargo test --locked --offline --release --manifest-path saved-work/2026-12-24-cpu-crop/native/Cargo.toml
python3 scripts/cpu-crop-probe.py measure
python3 scripts/cpu-crop-probe.py render
```

Il modello 960 deve essere già presente dall'esperimento precedente. Per
misure nuove con input differenti, archiviare prima questa cartella: lo script
rifiuta di sovrascrivere esecuzioni non corrispondenti a una cache valida.
Inferenza: solo toolchain Rust/FFmpeg esistente. Rendering: Python, NumPy,
Matplotlib e Pillow già disponibili; nessuna nuova dipendenza installata.
`before-sha256.json` e il rapporto finale di conservazione permettono di
controllare i file precedenti, inclusi modelli e clip.

Nessun training, risorsa cloud, costo o trasferimento di video. Nessun blocco
tecnico aperto per consultare i risultati. La valutazione umana dei casi ambigui
e l'eventuale annotazione completa restano successive a questa prova.
