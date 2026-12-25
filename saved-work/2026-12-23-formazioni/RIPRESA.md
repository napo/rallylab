> Ripresa del 24 dicembre 2026: verificati tutti gli hash delle copie persistenti.
> Il JSON recuperato è stato importato, salvato, ripristinato ed esportato senza
> differenze tramite gli handler DOM. Fase ripresa: `review`; T4/#22 invariata,
> conflitto #24/#22 aperto, zero osservazioni storiche importate. Dettagli in
> `verifica-ripresa-2026-12-24.json`. Browser CUA ancora indisponibile: prova
> visiva NON completata. Server locale avviato sulla porta 1420; se necessario
> riavviarlo con `npm run dev`. Il file di partenza rimane quello recuperato.

# Ripresa del lavoro — 23 dicembre 2026

Ripartire da `rallylab-tracking-formazioni-recuperate.json` in questa cartella.
È il nuovo lavoro con le sole formazioni recuperate dal vecchio export reale.
Non ripartire dal campione demo o dal vecchio export di rilevamenti.

## Stato da preservare

- Squadra A, posti 1–6: 68, 17, 8, 2, 15, 24.
- Squadra B, posti 1–6: 13, 9, 8, 6, 3, 10.
- A 132 secondi T4 è confermata come #22 (`wf-near-22`).
- Il vecchio export collegava T4 a near-6/#24: conflitto aperto
  `historical_binding`, stato `needs_review`. Non risolverlo automaticamente.
- Le 17 osservazioni video del vecchio export NON sono state importate.
- Conservati workflow, calibrazione, posizioni, bozze, esclusioni T1/T2/T9,
  dati originali e provenienza. Originali in Downloads non modificati.

## Verifiche completate

101 test Node passati. Verificati anteprima senza modifiche, recupero delle sole
formazioni, salvataggio/riapertura locale tramite handler DOM, export → import →
nuovo export identico e conservazione del conflitto. Build e asset HTTP verificati
nel corso della sessione. Nessuna verifica visiva reale del browser: accesso CUA
indisponibile. Non confondere i test DOM con una prova visiva.

## Da dove ripartire nella prossima sessione

1. Leggere questa nota e HANDOFF.md; rispettare le modifiche locali già presenti.
2. Aprire il JSON recuperato di questa cartella nell'interfaccia `tracking.html`.
   Per avviare il server usare `npm run dev`, normalmente sulla porta 1420.
3. Controllare visivamente formazioni, T4/#22, esclusioni, calibrazione e conflitto
   #24/#22; attendere “Salvato su questo dispositivo”. Non ripetere il recupero.
4. Ricaricare e scegliere “Riprendi il salvataggio locale”, quindi confrontare
   anche l'export. Le prove visive e ulteriori correzioni vanno concordate con
   l'utente; il conflitto resta aperto fino a una sua decisione esplicita.

## File di supporto

- `anteprima.json`: recupero dei dodici posti e conflitto rilevato.
- `verifica.json`: hash degli originali e controlli di integrità.
- `nuovo-export.json`: secondo export, identico al JSON recuperato.
- `integrita.json`: hash delle copie persistenti in questa cartella.
- Sorgenti reali riproducibili: `tests/fixtures/rallylab-tracking.json` e
  `tests/fixtures/rallylab-detections-reviewed.json` (percorsi dalla radice repo).
- Test: `tests/lineup-recovery.test.mjs`, `tests/review-data.test.mjs`.
- Implementazione: `web/lineup-recovery.mjs`, `web/review-data.mjs`, controller
  `web/tracking-workflow-ui.mjs`. Procedura in `docs/EVALUATION.md`.

La copia su disco è persistente; il localStorage del browser dell'utente non è
stato modificato da queste verifiche. Le modifiche al codice restano nel working
tree; non sono stati creati commit o eseguiti push in questa sessione.
