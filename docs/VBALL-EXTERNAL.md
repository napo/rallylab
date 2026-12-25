# Adattatore vball-external-2

Scambio bidirezionale con [Volleyball-Metrics](https://github.com/kairsato/Volleyball-Metrics)
di kairsato, che importa ed esporta il formato JSON `vball-external-2`:
persone con squadra, riquadri normalizzati, posizioni in metri, palla,
scambi e azioni, tempi in millisecondi dall'inizio del video.

## Comandi

```bash
# RallyLab -> Volleyball-Metrics
node scripts/vball-external.mjs to-vball risultati.json scambio.vball-external-2.json \
  --project progetto.json --evidence revisione.json --net-height 2.24

# Volleyball-Metrics -> RallyLab (intervallo obbligatorio oltre 4000 fotogrammi campionati)
node scripts/vball-external.mjs from-vball scambio.vball-external-2.json risultati.json \
  --from-ms 0 --to-ms 60000 --video-size 400557951
```

Il modulo riusabile è `web/vball-external.mjs`
(`rallylabToVball`, `vballToRallylab`, `validateVball`); i test sono in
`tests/vball-external.test.mjs`.

## Corrispondenze e limiti dichiarati

- Le dodici identità RallyLab diventano persone `1..6` (vicina, squadra 1) e
  `7..12` (lontana, squadra 2). Le osservazioni legate a un'atleta portano
  il suo id; i rilevamenti non assegnati sono esportati **senza id**, perché
  possono includere arbitri e pubblico. Nel formato esterno non c'è un campo
  provenienza per riga: legatura umana e proposta IoU non si distinguono lì,
  e il file lo dichiara in `_notes`.
- La posizione in metri è la proiezione planare del fondo del riquadro con la
  calibrazione RallyLab: una stima, non un piede osservato. I quattro angoli
  del campo sono esportati come `near_left`, `near_right`, `far_right`,
  `far_left`, ricavati dai punti del progetto o invertendo l'omografia.
- La palla è il centro dei riquadri COCO `sports ball`: non un rilevatore di
  pallavolo validato. In import, i riquadri palla sono quadrati sintetici
  intorno al centro importato.
- Le azioni sono esportate solo da evidenze con contatto e classificazione
  confermati (`pass` diventa `receive`, `spike` e `freeball` diventano
  `attack`). Copertura e palla a terra non hanno equivalente e restano fuori.
- In import, le prime sei persone di ogni squadra occupano i sei posti
  RallyLab; le altre restano rilevamenti non legati. Le associazioni
  importate sono **proposte da revisionare** (`iou_proposal`), mai
  osservazioni umane. Squadra 1 è mostrata come vicina e squadra 2 come
  lontana: nel formato esterno le squadre non cambiano campo, i posti
  RallyLab sono per set.
- Scambi, azioni, posa e punti del campo importati sono conservati in
  `external_import`, perché il formato dei rilevamenti RallyLab non li
  rappresenta: non vengono persi in silenzio.
- RallyLab accetta al massimo 4000 fotogrammi campionati per analisi: un
  match intero da Volleyball-Metrics va importato per intervalli con
  `--from-ms`/`--to-ms`.
- `video_size` deve essere la dimensione reale del file, altrimenti la vista
  Tracking non abbina l'analisi al video aperto.
