# Evidenze video e formato DataVolley

RallyLab integra due livelli indipendenti: la tabella delle evidenze del video e il replay 3D stimato. Ogni osservazione può rimandare alla scena tramite un riferimento esplicitamente provvisorio al modello. Una maglia sconosciuta resta sconosciuta anche quando esiste un ID 3D.

## Revisione

- Stato del contatto: confermato, da rivedere, non è un tocco.
- Classificazione dell’azione separata dalla conferma del contatto.
- Squadra vicina/lontana oppure non attribuita; maglia ignota ammessa.
- Evidenza visiva, indizio audio, motivo di dubbio e finestra temporale.
- Riepilogo dei soli contatti confermati con azione verificata, senza estrapolare statistiche di partita.
- Tre momenti selezionati per il controllo a 0.5x, con istruzioni su cosa guardare e cosa potrebbe cambiare la chiamata.
- Tutti i contatti preliminari della demo partono da rivedere. Un gesto osservato non viene promosso automaticamente a contatto confermato.

Le revisioni e il relativo storico sono salvati sul dispositivo ed esportabili in JSON. La modifica di una riga non ricalibra le posizioni o la traiettoria: il modello 3D rimane una stima.

## DVW

È incluso il serializzatore reale di OpenVolleyScout e, per la verifica, il relativo parser, dal commit `dbba7efde1890f095664e490bbbb9c3d461d7036` di https://github.com/napo/openvolleyscout . Si trovano in `vendor/openvolleyscout`, con provenienza e licenza. Vengono usati senza l’estrattore OVS: nessun servizio, muro o punto è aggiunto per inferenza.

Il file usa sezioni `[3DATAVOLLEYSCOUT]`, `[3MATCH]`, `[3TEAMS]`, `[3SET]`, `[3PLAYERS-H]`, `[3PLAYERS-V]` e `[3SCOUT]`, terminatori CRLF e righe scout di 26 colonne con punto e virgola finale.

Sono esportati solo gli eventi confermati (contatto oppure mancato intervento/esito senza contatto, es. errore di ricezione) con fondamentale verificato e squadra attribuita, riferiti all’intervallo dello scambio selezionato; gli eventi fuori intervallo restano nel JSON. Profilo di codifica: Data Volley standard 4.03.13 (`docs/SCOUTING-PROFILE.md`); Squadra A/B sono identità stabili, casa/ospite (`*`/`a`) si sceglie in export. La corrispondenza Casa/Trasferta e il numero reale del set devono essere indicati esplicitamente: non sono dedotti dalla camera.

- Maglia ignota: `$$`. Gli ID del modello non diventano numeri di maglia.
- Valutazione ignota: `~`, senza attribuire una valutazione neutra inventata.
- Zone, formazioni, punteggi, set vinti e orario reale sconosciuti: vuoti.
- `videoTime`: secondi del file originale, con il suo offset di inizio, non del ritaglio.
- Copertura confermata: difesa `D` con sottotipo `C`, secondo la convenzione OVS.
- Campo custom `RL000001`: collega ogni riga al manifest delle evidenze.
- Il manifest JSON conserva tutte le evidenze esportate, esclusioni e diagnostica. CSV e JSON conservano anche i casi dubbi e gli eventi senza tocco.

La compatibilità è verificata con il parser reale OVS, non con il programma proprietario DataVolley desktop. Sono attesi avvisi del parser per valori mancanti come valutazioni e orari reali: sono intenzionalmente sconosciuti. Alcuni importatori possono aggiungere autonomamente azioni composte dalle valutazioni; RallyLab non le aggiunge e segnala questo rischio nel manifest.

Un DVW parziale non descrive una partita completa. Non contiene arbitrarie formazioni, rotazioni o righe punto per farlo sembrare completo.

## Uso da terminale

```bash
node scripts/review-export.mjs runs/partita/session.json --out runs/partita/revisione
```

Per esportare una revisione verificata in DVW:

```bash
node scripts/review-export.mjs runs/partita/session.json \
  --review rallylab-revisione.json --out esportazione \
  --dvw --home near --set 1
```

`near` significa che l’utente ha identificato la squadra vicina come Casa; non è un valore da usare senza verifica. L’esportazione si arresta se non vi sono contatti confermati o mancano i dati necessari. CSV e revisione JSON vengono comunque scritti prima del tentativo DVW.

## Test

```bash
node --test tests/evidence-dvw.test.mjs
```

Sono verificati il passaggio serializzatore OVS -> parser OVS, le maglie sconosciute, i tempi originali, le esclusioni, i CSV, la distinzione gesto/contatto e l’assenza di azioni aggiunte per inferenza.

Il codice del progetto e dei componenti derivati OVS è GNU AGPL v3 or later (AGPL-3.0-or-later). Three.js conserva la propria licenza MIT. Il video resta materiale fornito dall’utente.
