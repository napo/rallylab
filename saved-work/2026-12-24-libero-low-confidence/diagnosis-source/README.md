# Diagnosi CPU del libero perso · 24 dicembre 2026

## Risultato osservato

Diagnosi separata, realmente eseguita qui con ONNX Runtime 1.26.0 CPU e NumPy 2.5.5, sui pesi e sulla clip originali del confronto, verificati tramite SHA-256. Nessun addestramento o modifica all'app. I conteggi dopo filtraggio/NMS sono 9,9,9,7,5,7, come la baseline del confronto. Non è una nuova esecuzione tract Rust né una misura di prestazioni del computer dell'utente.

A clip 1.333333 s il candidato 5426 ha punteggio persona 0.0980078 e riquadro [623.144,261.135,663.365,321.402] px nel video 960x540. Visivamente è compatibile con il libero bianco. È una lettura manuale di un caso, non ground truth indipendente o accuratezza misurata. La soglia 0.30 lo respinge prima di NMS; a 0.05 quel candidato sopravvive alla NMS della diagnosi. Quest'ultima soglia produce però 22 riquadri persona nell'immagine, rispetto ai 5 della soglia 0.30; comprende persone estranee e proposte da controllare.

Le osservazioni vicine hanno punteggi circa 0.732 a 1.0 s e 0.454 a 1.667 s. Una semplice interpolazione fra i due riquadri è geometricamente compatibile con il candidato debole (valore IoU nel JSON). Usa un fotogramma futuro: è supporto offline, non un tracker causale già implementato. Non utilizzare l'interpolazione come posizione osservata.

Il candidato locale con punteggio più alto (0.170) ha un riquadro diverso, esteso verso la persona dietro: non identificarlo automaticamente con il libero. Non scegliere il massimo punteggio nell'intera zona senza controllare geometria e sovrapposizioni.

## Contenuto

- diagnostic.json: candidati, punteggi e prove di soglia; osservazioni su tutti i sei istanti.
- frame-04-raw.npz: input NCHW e uscita grezza ONNX del fotogramma critico, senza NMS o soglia.
- diagnose-portable.py: ripetizione della diagnosi baseline. Non modifica il progetto.
- requirements.txt: dipendenze della sola diagnosi, non dell'app.

## Ripetere localmente

Da un ambiente Python isolato con le dipendenze e FFmpeg nel PATH:

```sh
python diagnose-portable.py --project /percorso/rallylab --output /percorso/nuovo-risultato
```

La destinazione deve essere nuova. Lo script controlla gli hash prima di caricare il modello. Ricalcola i candidati/punteggi; l'interpretazione manuale del candidato 5426 è documentata in questo README e nel diagnostic.json allegato. I risultati numerici possono variare leggermente fra runtime/versioni del decoder. Confrontare anche il motore Rust prima di cambiare l'app.

## Prossimo esperimento circoscritto per Codex

1. Riprodurre il candidato debole nel postprocessing Rust della baseline, conservando l'output grezzo e le ragioni di esclusione.
2. Provare due livelli di soglia: rilevamenti forti per avviare tracce e candidati deboli soltanto per riassociare una traccia già attiva. Le soglie 0.30 e 0.05 sono valori sperimentali, non impostazioni finali ottimizzate.
3. Un candidato debole non deve creare nuove identità né essere mostrato come confermato. Usare previsione del movimento, compatibilità geometrica e assegnazione univoca; se ambiguo mantenere perdita/incertezza. Conservare il punteggio originale.
4. Verificare che il libero sia riassociato al fotogramma critico senza scambi con la persona dietro. Controllare anche peggioramenti, nuove associazioni errate e frammenti vicino alla rete, non solo il totale di riquadri.
5. Non modificare la soglia globale dell'app, il modello distribuito, le formazioni o la UI per questa prova. Conservare baseline e risultati sperimentali separati. Ampliare successivamente la valutazione a clip diverse prima di promuovere la soluzione.

Questo esperimento può affrontare questa perdita breve, non dimostra di risolvere le dodici identità o le occlusioni lunghe. Le atlete completamente nascoste restano prive di posizione osservata. Nessun training richiesto per la diagnosi.
