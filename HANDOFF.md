### Obiettivo del progetto

Applicazione autonoma e riproducibile che, partendo da un video di pallavolo, permetta di analizzare le azioni, correggere le incertezze ed esportare i dati, fino a generare un replay 3D collegato alle osservazioni.

Scelte concordate:

- Tauri e Rust per il desktop; interfaccia condivisa con il web.
- Inferenza in Rust con modelli ONNX, senza dipendenza operativa da Python.
- Three.js per la visualizzazione 3D.
- Build e verifiche ripetibili tramite GitHub Actions.
- Esportazione CSV, JSON e DataVolley `.dvw`, prendendo come riferimento `https://github.com/napo/openvolleyscout`.

Il browser può inizialmente preparare e rivedere le sessioni; non dare per disponibile l’inferenza nel browser.

### Stato e limiti conosciuti

Nella precedente sessione remota è stato eseguito il motore Rust sul video originale `compresso.mp4`, intervallo 132–134 secondi, a 3 fps. Ha prodotto sei fotogrammi con rispettivamente **9, 10, 10, 7, 5 e 6 rilevamenti di persona**.

Questi conteggi **non corrispondono alle atlete presenti**: in campo sono sei per squadra. Il modello generico perde atlete e può includere arbitri o pubblico. Non è stata misurata l’accuratezza mediante annotazioni indipendenti.

La versione remota usava:

- modello generico YOLOv8n COCO ONNX, non addestrato da noi;
- inferenza CPU tramite `tract-onnx`;
- decodifica tramite FFmpeg esterno;
- associazione provvisoria delle identità tramite IoU;
- interfaccia per correggere riquadri e ID, assegnare squadra e maglia ed escludere tracce;
- esportazione delle correzioni conservando rilevazioni originali e storico.

Verifica che questi componenti siano effettivamente presenti nella copia locale. La compilazione della shell Tauri non era stata completata nell’ambiente remoto per mancanza delle librerie grafiche.

Il vecchio replay 3D rappresenta **8,5 secondi ricostruiti manualmente**. Non è l’output del nuovo motore. Non collegarlo ai nuovi video come se fosse stato generato automaticamente.

Il file originale analizzato non conteneva una traccia audio. Per altri video, verificare la presenza dell’audio; un suono isolato non conferma un contatto.

### Prossimo obiettivo prioritario

Realizzare un percorso verificabile per **inizializzare e mantenere le dodici identità delle atlete**, con correzione umana e segnalazione delle perdite.

Procedi in questo ordine:

1. Controlla struttura, versioni, dipendenze e test. Correggi documentazione e diagnostica obsolete, incluso il riferimento a `rust-toolchain.toml` se assente. Non eliminare componenti utili senza verificarne l’uso.
2. Prepara alcuni fotogrammi di riferimento del breve scambio e consenti di annotare manualmente tutte le atlete visibili, distinguendo quelle nascoste o fuori immagine.
3. Confronta i rilevamenti con queste annotazioni: atlete mancate, falsi positivi e scambi di identità. Il semplice conteggio dei riquadri non misura l’accuratezza.
4. Introduci un’inizializzazione assistita: l’utente seleziona le sei atlete per lato e associa le identità alla formazione. Deve poter aggiungere una persona mancata dal rilevatore.
5. Usa calibrazione del campo, continuità temporale e formazione per assistere il tracking. Le posizioni di rotazione non sono coordinate fisse durante il gioco.
6. Mantieni separati identità dell’atleta e rilevamento corrente. Se un’atleta scompare, conserva l’identità ma marca la posizione come sconosciuta o stimata, con provenienza esplicita.
7. Salva e riapri inizializzazione, associazioni e correzioni, senza perdere i dati originali.

Non creare dodici riquadri artificiali per ottenere il conteggio atteso. Valuta modello, risoluzione e tracker sulla base degli errori osservati.

### Formazioni e libero

All’inizio di ogni set, mostra un campo dall’alto per assegnare le maglie alle sei posizioni. Visto dalla propria linea di fondo verso la rete: prima linea **4–3–2**, seconda linea **5–6–1**.

Distingui:

- sei posizioni nell’ordine di rotazione;
- identità delle titolari;
- atlete effettivamente presenti in campo.

Il libero sostituisce una delle sei atlete: non è una settima persona. Gestisci esplicitamente anche il caso in cui sia già in campo all’inizializzazione. In seguito, proponi ingressi e uscite rilevati e chiedi conferma quando ambigui. Le sostituzioni ordinarie e gli scambi del libero devono essere eventi distinti.

### Scouting ed esportazioni successive

Non assegnare maglie illeggibili né trasformare gesti o suoni in tocchi confermati. Per ciascun evento conserva timestamp, squadra, atleta se nota, azione, esito, evidenza e stato di conferma.

Le esportazioni DVW devono usare solo informazioni supportate e revisionate, lasciando sconosciuti i campi ignoti. Non inventare battute precedenti se il filmato inizia a scambio avviato.

### Criterio di completamento del prossimo incremento

L’utente deve poter aprire uno scambio, inizializzare le dodici identità, avviare il tracking, vedere dove fallisce, correggerlo e riaprire la sessione salvata. Riporta separatamente ciò che è stato verificato in esecuzione e ciò che è soltanto presente nel codice.

Non iniziare nuove funzioni 3D prima di avere questo percorso funzionante.

