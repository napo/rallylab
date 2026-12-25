# RallyLab · piccolo campione di valutazione

Apri **index.html** in un browser dopo aver estratto tutta la cartella.
Non servono server o internet. Per iniziare prova **Caso libero** e scegli
uno dei sei ritagli temporali. Il clic seleziona per vicinanza geometrica,
senza attribuire un’identità. Controlla ogni volta chi è inquadrato.

## Revisione

1. Verifica una persona per volta. Trascina il centro o un angolo sul campo
   o nell’ingrandimento per stringere il contorno sulle parti visibili.
   Ogni modifica geometrica riapre la decisione. I numeri dei riquadri
   valgono solo nella singola foto.
2. Assegna un codice stabile nell’arco dei sei fotogrammi. Anche P01 va bene
   quando riconosci la stessa persona ma non leggi la maglia. I codici già
   usati sono scorciatoie da confermare. Non riutilizzare un codice per due
   persone diverse. Le sequenze sono indipendenti.
3. Per un’atleta certa ma indistinguibile usa **Atleta · ID ignota**.
   **Incerto** mantiene aperta la foto. Per panchina, pubblico o arbitro
   scegli **Fuori gioco / staff**. Per strutture o assenza di corpo visibile
   scegli **Nessuna persona**. Scarta eventuali doppioni. Se una persona
   è completamente coperta o fuori immagine, non inventare un contorno.
4. Nascondi i riquadri e controlla l’intero campo, soprattutto rete, gruppi,
   bordi e persone dietro lo staff. Aggiungi eventuali atlete visibili
   mancanti con **+ Persona mancante**. Il campione comprende entrambe le
   squadre in gioco, anche in pausa e al servizio. Nessun vincolo di dodici.
5. Chiudi la foto solo se tutte le atlete visibili sono coperte.
   **Esporta JSON** conserva anche il lavoro parziale. Per continuare usa
   **Importa** con lo stesso dataset. Conserva copie separate per revisioni
   indipendenti. Il salvataggio locale dipende dal browser.

## Origine e limiti

Tre finestre di due secondi a 3 Hz da compresso.mp4, 1280×720 a 60 Hz.
02:12 ricezione e libero già segnalato, 10:10 gruppo ed entrata dal bordo,
27:30 sovrapposizioni e passaggio in primo piano. Sono casi mirati della
stessa partita. I primi due intervalli erano già stati esaminati. Il campione
non è casuale né indipendente per scegliere o ottimizzare soglie.

I PNG sono privi di overlay. Il filtro FFmpeg fps=3:start_time=0 usato
dal motore seleziona il fotogramma 9+20i di ciascun segmento. Controllo
RGB esatto su tutti i PNG mediante seconda decodifica per indice.
In dataset.json, t è il tempo nominale in secondi, pts il tempo effettivo
(+0,15 s), source_frame l’indice video a base zero. Tutto il materiale
è entro 02:12–28:14. Le coordinate box sono x1,y1,x2,y2 in pixel originali.
Le bbox storiche e delle predizioni sono normalizzate.

- history.files conserva SHA-256 di video, modello, binario e fonti.
  Da rallylab-detections-reviewed.json provengono formazione, 3 associazioni
  umane, riferimenti incompleti con 3 bozze visive e stati non revisionati.
  Le 14 proposte IoU sono escluse. Le associazioni ai ritagli sono indicative.
- Da rallylab-tracking-formazioni-recuperate.json provengono la decisione
  umana T4/A #22, il conflitto con near-6/#24, la bozza near-1 e le esclusioni
  T1/T2/T9. Il nuovo giudizio non modifica la fonte. La nota sul libero
  proviene da focus-review.md della prova cpu-crop sulla clip ricodificata.
- 178 bozze visive dell’assistente sul video locale e 3 riquadri storici
  di esclusione. Le bozze sono approssimative, specie nei gruppi. Le uscite
  dei tracker erano già disponibili durante la preparazione. Nessuna
  predizione ha valore di riferimento e la pagina non carica predictions.json.
  data.js è la copia locale dei dati di revisione. Ogni elemento esportato
  rimanda alla bozza per indice nella foto. Le aggiunte sono in coda.
- predictions.json contiene solo le uscite separate dei due replay Rust
  congelati sullo stesso input. Stato azzerato all’inizio di ogni finestra.
  Nessuna modifica dell’app, dei tracker o del modello. Nessun training.

## Misure dopo la revisione

Dalla cartella estratta, con Python 3.11 o successivo e senza dipendenze esterne

```sh
python3 evaluate.py ~/Downloads/rallylab-revisione.json > risultati.json
```

Solo le foto esplicitamente chiuse concorrono alle misure. Verifica la
copertura riportata in coverage. Per ridurre la selezione dei casi facili
completa tutte le foto prima di confrontare le varianti. La provenienza
dichiarata nel JSON documenta la revisione, non autentica il revisore.

Abbinamento uno a uno per foto, IoU ≥ 0,50, prima massimo numero di
abbinamenti e poi massima somma di IoU. Le ID ignote valgono per la
presenza. Le ambiguità geometriche con più abbinamenti ammissibili sono
segnalate e le coppie ambigue escluse dai confronti d’identità.

- **misses** conta osservazioni visibili senza abbinamento. **loss_onsets**
  conta il passaggio da abbinata a persa per la stessa atleta riconosciuta.
- **false_positives** conta riquadri senza atleta in gioco corrispondente,
  inclusi duplicati, staff e pubblico. È una misura per il compito sportivo.
  Una localizzazione imprecisa può generare insieme una perdita e un falso
  positivo. Ispeziona i casi prima di attribuirli al modello.
- **id_switches** conta cambi di traccia per la stessa atleta su
  **matched_transitions**. **track_transfers** conta il passaggio della
  stessa traccia da un’atleta a un’altra. Non sommare i due conteggi.
  Uno scambio reciproco può interessare due atlete. I confronti sono solo
  tra foto adiacenti chiuse della stessa sequenza, senza colmare assenze.
  Questi indicatori locali non sono IDF1 o MOTA.

I test sintetici si eseguono con `python3 test_metrics.py`. Il test
`python3 test_ui.py` richiede Playwright e Chromium locali e usa un profilo
temporaneo. Per rigenerare i file nella macchina di origine, prepare.py
richiede il progetto, i file sorgente locali, FFmpeg, Pillow e il binario
Rust congelato. Rigenerare in una copia separata per conservare la
compatibilità con i JSON di revisione già esportati.
