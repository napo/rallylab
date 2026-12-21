# Esperimento 01: qualità e costo CPU, senza nuovo training

Base di preparazione: commit 956c8ddbee47cf187d538929a4ddc36c822ca7cb.
Stato: procedura predisposta, confronto fra modelli non eseguito. Nessun nuovo modello addestrato.

## Domanda

Quale piccolo modello rileva meglio le atlete, e quanto tempo richiede su CPU? Aumentare il numero di riquadri non equivale a migliorare: contare mancate e falsi positivi sui medesimi riferimenti completi. Il rilevatore non risolve da solo identità, occlusioni, palla o azioni.

## Primo passo verificabile

Il dataset incluso contiene tre riferimenti, nessuno completo. Completare le annotazioni in una copia di lavoro, preservando il gruppo evaluation. Non usare queste immagini per addestramento o scelta delle soglie. Prima di scegliere fra modelli servono ulteriori registrazioni di validazione distinte; il campione attuale è solo un controllo diagnostico, non una misura generalizzabile.

Conservare per ogni atleta: identità provvisoria, visibilità effettiva, riquadro se visibile e provenienza della correzione. Non assegnare maglie illeggibili né inventare una posizione per completare il conteggio. Le rotazioni iniziali richiedono conferma dell'allenatore.

## Candidati da preparare

- A: YOLOv8n COCO 480x640 incluso, baseline disponibile.
- B: stesso checkpoint, export statico 640x640: candidato non ancora fornito/verificato.
- C: stesso checkpoint a risoluzione più bassa, per valutare il costo CPU: dimensione da fissare su validazione, artifact non ancora fornito.

Una risoluzione superiore può migliorare oggetti piccoli ma costa più calcolo. Non cambiare soltanto il manifest di un modello statico. Per confrontare architetture aggiungere eventualmente YOLOv8s con pari protocollo, senza presumerlo adatto alla distribuzione finale. Quantizzazione da valutare successivamente con verifica delle operazioni supportate da tract e della perdita di qualità; non dichiarata disponibile.

## Evitare elaborazioni ripetute

Il benchmark accetta un quarto argomento opzionale, una directory di cache:

```sh
npm run benchmark -- web/examples/reference/dataset.json models/yolov8n.onnx /tmp/rallylab-prova-01 /tmp/rallylab-inference-cache
npm run benchmark -- web/examples/reference/dataset.json models/yolov8n.onnx /tmp/rallylab-prova-02 /tmp/rallylab-inference-cache
```

La prima richiesta esegue il motore; la seconda può riutilizzare i risultati. La destinazione del report deve essere sempre nuova. La chiave include hash di video, modello, manifest, sorgenti e lock Rust, versione Rust/FFmpeg, piattaforma, intervallo e fps. I riferimenti manuali non entrano nella chiave: le metriche vengono ricalcolate dopo ogni revisione senza rieseguire la rete. Un cambiamento del video sorgente o dei parametri di inferenza invalida la cache.

La cache contiene rilevamenti grezzi, non correzioni umane. Non aggiungerla a Git e non usarla come unico archivio delle annotazioni. L'integrità dei risultati salvati è verificata; un errore o un risultato parziale non viene riutilizzato. Questa ottimizzazione è per il benchmark CLI, non è ancora integrata nell'analisi interattiva Tauri.

Il report dichiara `cache.hit`. Il tempo di inferenza conservato comprende avvio Cargo/caricamento e può provenire dalla prima esecuzione. `request_elapsed_seconds` misura la richiesta corrente. Non confrontare una cache hit con una nuova inferenza per dichiarare un modello più veloce. Non usare la build debug per stimare prestazioni finali: la misura su build release e hardware dell'utente resta da completare.

Con riferimenti incompleti il benchmark produce solo uno smoke test e termina con codice 2 anche se il motore ha funzionato. Nessuna classifica o precisione/richiamo deve essere attribuita a questo caso.

## Addestramento remoto

Gli script training sono predisposti ma training GPU, ripresa ed export completo non risultano eseguiti. Servono registrazioni train e validation separate, checkpoint fidato ed eventualmente una GPU autorizzata. Non occorre comprare GPU per completare annotazioni, cache o baseline. Non sostituire il modello distribuito finché qualità e costo CPU non sono misurati. Nessun nuovo video viene trasferito automaticamente.

## Verifiche di questo incremento

34 test Node e 3 test degli helper Python passati sia nell'ambiente di preparazione sia nella verifica locale del 21 dicembre. Aggiunti test di riuso, invalidazione per modello diverso, integrità e rifiuto dei risultati falliti. La correzione Windows del test dataset tramite fileURLToPath era già presente in `fcbe423` ed è stata preservata. Build web, controllo Pages (35 risorse) e verifica dataset passati. Il modello non è stato modificato.

Verifica reale locale del 21 dicembre sul branch `review/cpu-experiment-01`,
con `/usr/bin/cargo` e rete disabilitata per Cargo (`CARGO_NET_OFFLINE=true`):

| Richiesta | Cache | Output | Uscita | Chiamate Cargo | Tempo richiesta |
|---|---|---|---|---|---|
| 1 | miss (`hit=false`) | `run-1/` | 2 atteso | 1 | 5,491 s |
| 2 | hit (`hit=true`) | `run-2/` | 2 atteso | 0 | 0,159 s |

Cache condivisa e inizialmente vuota: `/tmp/rallylab-cpu-01-276bf9ja/cache`;
output e prove nella stessa cartella padre, incluso `verification.json` e il
registro del wrapper Cargo, che inoltra al binario reale. La seconda richiesta
non richiama Cargo né riesegue l'inferenza. I sei `raw_frames`, confrontati dopo
`initializeReview`, sono identici: SHA-256 della serializzazione JSON
`4e53e31b16b5263b894758f510d443e144415e243cce68a843f3eb2e007a35e8`.
Conteggi persone: **9,9,9,7,5,7** in entrambe le richieste.

Il file della miss è il JSON prodotto dal motore, con `frames`; quello della hit
include anche `raw_frames`, `identities` e `corrections` aggiunti da
`initializeReview`. I due file non sono identici byte per byte, ma i fotogrammi
grezzi normalizzati coincidono. I report hanno 0 riferimenti completi, 3 saltati,
precisione e richiamo null: l'uscita 2 è lo smoke test previsto, non un errore
tecnico. Il tempo di inferenza conservato è circa 5,271 s e comprende startup e
caricamento in debug; questi numeri non dimostrano maggiore velocità del modello.
Artefatti e cache restano locali in `/tmp`, esclusi dal commit. Non sono stati
avviati training, risorse cloud o confronti con nuovi modelli.
