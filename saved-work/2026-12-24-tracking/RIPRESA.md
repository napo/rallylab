# Video principale e continuità — 24 dicembre 2026

Il file `rallylab-tracking-proposte.json` contiene la copia del lavoro recuperato
con le cinque proposte di continuità sui fotogrammi analizzati successivi.
L'originale resta in `../2026-12-23-formazioni/` ed è invariato. Nessuna delle
cinque proposte è stata confermata in questo artefatto. T4/#22 a 132 s e il
conflitto storico #24/#22 sono conservati. Nessun addestramento o modifica modello.

## Prova nell'interfaccia

1. Avviare `npm run dev`, aprire `http://127.0.0.1:1420/tracking.html` e aggiornare
   la pagina per caricare il controller aggiornato.
2. Importare `rallylab-tracking-proposte.json` di questa cartella. In alternativa
   importare il JSON recuperato del 23 dicembre e premere “Proponi continuità”.
3. Controllare il video più ampio e le etichette compatte. “Nascondi etichette”
   vale anche per mappa e fotogramma, senza nascondere le persone nel pannello.
4. La coda apre prima i conflitti; “Prossimo caso da controllare” naviga senza
   confermare. Si può selezionare direttamente una proposta dalla lista.
5. A 0.333 s nella clip, T4/#22 è una proposta. “Conferma identità selezionata”
   conferma solo quel collegamento; non assegna una posizione o calibrazione.
   “Rifiuta proposta” interrompe la relativa continuità e rigenera le proposte.
6. Per i casi persi/ambigui, scegliere la persona visibile nel menu o dichiarare
   “Non individuata in questa immagine”. Non riempire il campo a dodici persone.
7. A 0.2 s nella clip il pannello deve dire che l'istante non è elaborato. Solo
   sei timestamp sono analizzati; nessun overlay deve copiare riquadri tra tempi.
8. Esportare, ricaricare e ripristinare il salvataggio locale. Verificare anche
   reimport/export, esclusioni T1/T2/T9 iniziali e conflitto #24/#22 ancora aperto.

## Verifiche e limiti

Il percorso sulla clip è coperto tramite handler DOM/canvas e storage simulato,
oltre a test del tracker su perdita/ambiguità, decisioni umane, annotazioni manuali,
priorità della coda ed etichette senza sovrapposizioni. Build e asset HTTP sotto
`/rallylab/` verificati. Prova visiva e decodifica reale restano non certificate:
il browser CUA continua a restituire “browser access host unavailable”.

Il tracker riusa `proposeTracking` esistente tramite una copia temporanea:
`athletes`, `frames`, `raw_frames`, formazione, riferimenti e calibrazione originali
non vengono riscritti. Ogni nuovo fotogramma resta senza calibrazione e posizione
confermata finché un umano non le verifica. Le esclusioni locali non sono estese
automaticamente all'intero video. Correzioni esplicite e rifiuti si conservano.

File tecnici: `web/workflow-tracking.mjs`, `web/compact-labels.mjs`,
`tests/workflow-tracking.test.mjs`, `docs/TRACKING-REDESIGN.md`.
Rapporto e provenienza della copia: `verifica.json`. Nessun commit/push eseguito.
