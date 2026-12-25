# Secondo passaggio sulla rete · prova offline

Aprire Rapporto.pdf e index.html dopo aver estratto l’intera cartella. Il confronto
parte dal gruppo a 27:31,333. Scegliere una delle sei sequenze, l’istante e la vista.
I fotogrammi 00–17 appartengono a Evaluation v1. I successivi 18 sono materiale di
controllo separato della stessa camera, a 06:00, 15:00 e 24:00. La sequenza di sei
immagini per intervallo usa la stessa decodifica a 3 Hz di v1. Le bozze aggiuntive
sono tracciate dall’assistente sui fotogrammi privi di sovrapposizioni, prima
di lanciare le predizioni aggiuntive. Incluse le presenze visibili parzialmente,
con incertezza particolare vicino ai cambi a bordo campo. Nessun ID assegnato.
Le immagini contengono persone riconoscibili. Conservare il pacchetto in locale.

## Tracciabilità

Il protocollo locale protocol.json è stato fissato e sottoposto a hash prima
delle misure. Non si tratta di una preregistrazione esterna. Il banco verifica
quell’hash e quelli del filmato, del modello, del binario e dell’archivio congelato.
Il posizionamento geometrico usa i pali della rete. La prova precedente sul libero
e le difficoltà di v1 erano già note. Nessun adattamento dopo i risultati.
Il ritaglio ampio è la versione rimappata della geometria precedente, non il
riuso delle uscite da video ricodificato a 960 × 540. Le uscite baseline sono
state confrontate con quelle congelate in float32, inclusi ID, classi,
confidenze e coordinate. Per le misure di v1 si usano i valori del file congelato.
I parametri del vecchio motore restano invariati. I suoi ID interni non sono
utilizzati per la fusione e non identificano atlete.

In dati/evaluation e dati/additional si trovano i JSON delle singole uscite,
metrics.json con i dettagli e timing.json con misure individuali, ordine e
mediane. Liste e indici nei JSON partono da zero. Le box dei riferimenti sono
xyxy in pixel. Le bbox automatiche sono xyxy normalizzate all’intera immagine.
raw+wide e raw+net rappresentano la concatenazione prima della fusione.
I riquadri soppressi durante la fusione non coincidono con il numero di
duplicati secondo i riferimenti. Possono comprendere anche falsi positivi e
riquadri utili. I recuperi si riferiscono agli indici delle presenze abbinate.
Il criterio per i duplicati è restrittivo e non intercetta necessariamente
due frammenti della stessa persona. La precisione sportiva penalizza anche
persone correttamente rilevate fuori dal gioco. Le 13 osservazioni nella
zona dell’arbitro per gruppo sono un riscontro visivo a posteriori, non un
filtro applicato alla misura. Nessun conteggio di scambi d’identità.

Il costo è quello dei due passaggi completi in processi distinti più la fusione
misurata in memoria. I tempi CPU includono i figli attesi e possono superare
il tempo reale. Le mediane dei totali appaiati non coincidono necessariamente
con la somma delle mediane. Il banco riusa i tempi del primo passaggio per
confrontare i due totali senza attribuire loro i costi della valutazione.
Il confronto non misura il tempo di un’app ottimizzata con decodifica condivisa.

I sorgenti sono inclusi per ispezione. Per riprodurre le misure servono il
progetto originale, il modello locale, il video e il binario Rust di prova
già compilato. Non inclusi nell’archivio. I riferimenti aggiuntivi originali
sono in dati/extra/labels.json. Per la consultazione delle foto usare i file
frames/18.png–35.png nell’ordine dei riferimenti.
