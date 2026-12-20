# Verifica manuale delle tre viste

## Stato al 20 dicembre 2026

**Prova browser da completare.** Il tentativo di accesso ha restituito
`The browser access host is unavailable`; l'inventario non contiene browser.
Nessuna riproduzione video, interazione visiva o scena WebGL è stata osservata.

Controlli rieseguiti con Node 24.19.0:

- `npm test`: 32 test passati, incluso il percorso DOM di revisione/export/reimport.
- `npm run build`: build statica riuscita.
- `npm run check:pages`: 35 risorse, 16 moduli, 7 video e 3 JSON accessibili sotto
  `/rallylab/`; risposte Range 206 per i video. `browser_playback_verified: false`.
- `npm run dataset:check -- web/examples/reference/dataset.json`: hash validi,
  3 riferimenti evaluation, 0 completi, nessun dato train/validation.

I controlli HTTP richiedono una porta locale: la prima esecuzione nella sandbox
è stata bloccata con EPERM; test e controllo Pages sono poi passati con il permesso
di aprire la porta. Questi risultati non attestano lo stato corrente del sito pubblico.

## Preparazione

Eseguire dalla radice del repository:

```sh
npm run build
WEB_ROOT=dist BASE_PATH=/rallylab/ npm run dev
```

Aprire `http://127.0.0.1:1420/rallylab/`. Usare come video locale
`web/examples/clip-132-134.mp4`. Conservare gli export di prova separati dalle
annotazioni reali: i riquadri disegnati per questo controllo non sono riferimenti
validati. Non confermare riferimenti completi durante questa prova.

Annotare browser/versione, sistema, dimensioni della finestra, esito di ciascun
controllo ed eventuali errori della console. Tutte le caselle sotto sono da eseguire.

La nuova interfaccia presenta quattro passaggi e distingue automaticamente web e
desktop. Nel browser il pulsante di analisi è disattivato con una spiegazione;
i comandi di revisione si attivano dopo aver aperto i risultati. La checklist usa
le nuove etichette; la prova visiva resta da completare.

## Progetto — index.html

- [ ] Aprire la clip locale: primo fotogramma visibile, play/pausa e ricerca
  temporale funzionanti, senza deformazioni del video.
- [ ] Selezionare quattro angoli del campo nell'ordine indicato. Controllare che
  punti e griglia rimangano allineati dopo un ridimensionamento della finestra.
  Questa è una prova dell'interfaccia, non una validazione geometrica.
- [ ] Impostare un intervallo entro i due secondi della clip e alcuni valori di
  prova nella formazione. Esportare il progetto JSON, ricaricare la pagina,
  importarlo e selezionare di nuovo la stessa clip: intervallo, formazione e
  calibrazione devono essere conservati.
- [ ] Nella sezione “Informazioni sull’app e assistenza tecnica”,
  “Verifica gli strumenti di analisi” mostra la diagnostica browser e le indicazioni
  per usare il motore nativo.

## Tracking — tracking.html

- [ ] Sotto “Un altro esempio disponibile”,
  “Apri solo i risultati automatici: 02:12–02:14” mostra clip, tabella e riquadri.
  Controllare play/pausa e avanzamento sui sei campioni; i tempi dell'analisi
  partono da 132 s, quelli della clip da 0 s.
- [ ] Prima di aprire dati, i comandi di revisione e salvataggio sono disattivati;
  il messaggio “Il prossimo passo” spiega come iniziare.
- [ ] “Prova con il video di esempio” mostra dodici identità e la bozza per
  una sola atleta. Nell’approfondimento del passaggio 3,
  “Mostra gli errori del riconoscimento” deve
  riportare zero riferimenti revisionati e accuratezza non disponibile.
- [ ] Selezionare una riga di rilevamento e un'atleta; associare e controllare
  che la tabella delle identità riporti l'associazione confermata.
- [ ] Proporre tracking e passare al fotogramma successivo: le proposte devono
  risultare distinguibili dalle associazioni confermate.
- [ ] Aggiungere una persona con un riquadro di prova sul video; verificare che
  il rettangolo corrisponda al trascinamento, anche dopo aver ridimensionato la
  finestra. Attivare/disattivare proposte, riferimenti ed etichette.
- [ ] Esportare risultati e correzioni. Ricaricare la pagina, riaprire prima il
  campione incluso, poi importare il JSON dal passaggio 1, sotto
  “Voglio usare un mio video o riprendere un lavoro”: associazioni, correzioni e tempi
  devono corrispondere. Il test DOM verifica separatamente la conservazione di
  `raw_frames` e identità.
- [ ] Provare con finestra stretta: pulsanti utilizzabili, tabelle scorribili,
  riquadri ancora allineati. Non dedurre visibilità o identità dalle sole proposte.

## Replay — replay.html

- [ ] Il campo 3D e le etichette sono visibili; rotazione, zoom e cambio camera
  funzionano. Se manca WebGL, registrare il limite e verificare il messaggio
  “WebGL non disponibile”: questo non costituisce una prova riuscita del 3D.
- [ ] Nelle viste “Affiancato” e “Video”, riprodurre il primo scambio e usare
  timeline, pausa e avanzamento fotogramma. Controllare che video e indicazione
  temporale seguano la navigazione.
- [ ] Attivare/disattivare le etichette e aprire “Metodo e limiti”. Il replay
  deve restare presentato come ricostruzione manuale stimata.
- [ ] Tornare a Tracking e Progetto tramite i collegamenti; nessuna risorsa
  deve perdere il prefisso `/rallylab/`.

## Criterio di completamento

La verifica è completa quando tutti i controlli hanno un esito registrato e gli
eventuali difetti bloccanti sono corretti e ricontrollati. Ripetere sul sito pubblico
se si vuole attestare anche la versione distribuita, registrando la versione provata.
Solo dopo avviare l'annotazione completa descritta in [EVALUATION.md](EVALUATION.md).
