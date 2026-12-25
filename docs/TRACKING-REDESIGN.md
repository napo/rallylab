# Percorso di tracking: video, persone e mappa

Stato: implementato localmente il 21 dicembre 2026 su richiesta dell'utente.
La verifica visiva nel browser rimane da completare: l'host CUA non è disponibile.

## Sequenza concordata

1. Scegliere il video o riprendere un JSON.
2. Scegliere un fotogramma nel video.
3. Calibrare a tutta finestra, con quattro angoli, rete, tre metri, zoom e pan.
4. Scegliere una persona nella foto o dalla pianta corrispondente.
5. Dichiarare squadra e numero di maglia, oppure identità sconosciuta.
6. Correggere e confermare la posizione, oppure lasciarla sconosciuta.
7. Controllare le foto del lavoro in ordine, correggere e salvare.

La conferma della posizione riporta alla scelta delle persone. Un altro fotogramma
richiede una nuova conferma del campo, anche quando si riusa la bozza precedente.
Non sono richiesti formazione, posto di rotazione o titolare sostituita dal libero.
Squadra A e Squadra B sono nomi modificabili. Il ruolo è facoltativo.

## Interazione e corrispondenza

Una sola fase principale è visibile. La calibrazione occupa l'intera finestra;
negli altri passaggi foto e compito sono affiancati sul desktop. La navigazione
rimane nella barra inferiore. La selezione della persona apre la foto ingrandita;
le maglie già note si riusano senza creare nuove identità.

La proiezione usa il punto a terra, inizialmente il centro inferiore del riquadro.
Un clic nella pianta viene proiettato inversamente nella foto, dove compare una
croce. Nella conferma della posizione la persona selezionata resta bloccata:
la foto è il riferimento e i clic non cambiano selezione o posizione. Il punto
si corregge sulla mappa, che occupa la metà destra e supporta zoom 1–6×, rotellina,
pan, centratura sul pallino e ripristino dell'intero campo. Il punto deve essere
visibile nella foto e rientrare nella pianta, compresa l'area esterna rappresentata.
Zoom e pan cambiano soltanto la vista, non coordinate o calibrazione; la vista
mappa è salvata per quel fotogramma e persona in `workflow.mapView`, separata
dalla foto. Le frecce spostano il pallino di 5 cm; +/− e 0 navigano la mappa.
Le posizioni sconosciute non vengono inventate. Una calibrazione cambiata rende
da ricontrollare le precedenti conferme di posizione.

La scelta del fotogramma mostra un overlay trasparente sul video in pausa,
con riquadri/punti e nomi squadra + maglia già disponibili a quel tempo. Non usa
persone di altri istanti e non crea rilevamenti nei fotogrammi non analizzati.
I riquadri restano selezionabili dopo la conferma del campo. Seek e riproduzione
rimuovono l’overlay fino alla foto corrispondente; i punti manuali salvati tornano
quando si riapre lo stesso fotogramma.

Dalla scelta delle persone **Controlla sequenza** apre il settimo passaggio.
Presenta le foto del lavoro in ordine, foto/pianta e stato delle persone: escluse,
controllate o da controllare. Una proposta o una posizione con vecchia calibrazione
non conta come controllata. Non certifica che tutte le persone reali siano presenti.
Si può correggere una persona cliccandola, riaprire il fotogramma, aggiungerne uno
oppure esportare. La navigazione di controllo non modifica le conferme.

## Implementazione e conservazione dei dati

`web/tracking.html` carica soltanto il controller `tracking-workflow-ui.mjs` e il
foglio `tracking-workflow.css`. `tracking-workflow.mjs` gestisce stati, identità,
calibrazione e geometria. Le interfacce precedenti non sono montate nella pagina:
sono disponibili in `tracking-legacy.html` per valutazione e lavori storici.

Le annotazioni risiedono in `review_wizard.workflow`, con fotogrammi, persone,
identità aggiuntive, conferme del campo, posizioni, bozze e punto del percorso.
`raw_frames`, `frames`, registro storico delle atlete e riferimenti indipendenti
restano conservati. Le correzioni aggiungono uno storico; le nuove identità non
diventano riferimenti per le metriche. Un video personale senza inferenza ha
fotogrammi manuali nel solo workflow, senza rilevamenti sintetici.

Il salvataggio usa `rallylab-tracking-workflow-v1`, distinto dal vecchio wizard.
L'importazione conserva una copia locale precedente prima di sostituirla; un
fallimento per quota non sovrascrive il salvataggio esistente. Export, import e
ripristino conservano anche bozze e selezione. Il video personale deve essere
riaperto e corrispondere per nome e dimensione. La cronologia Annulla è in memoria.

## Verifica e limiti

92 test automatici passano, inclusi 20 test di dominio e interazione DOM:
video personale senza inferenza, percorso completo, zoom/pan, protezione durante
seek, trasformazione foto/pianta e inversa, conferme, conflitti, dati storici,
import/export, ripristino e quota locale. Il DOM simulato non prova layout o codec.
Build e controllo HTTP Pages passano con 45 risorse e 23 moduli.

Questo intervento riscrive il percorso di annotazione: non migliora il modello
né aggiunge associazioni automatiche su nuovi video. La nuova vista controlla soltanto i fotogrammi scelti, senza estensione automatica
delle identità. Il controllo tecnico di continuità esistente resta nella pagina precedente. Il collaudo visivo va eseguito
seguendo `docs/BROWSER-VALIDATION.md`.

## Continuità dei fotogrammi analizzati — 24 dicembre 2026

Il video occupa la colonna principale; la mappa e i dettagli rimangono nel pannello
laterale. Foto e mappa usano etichette compatte A/B, maglia e `?` per le proposte.
Il posizionamento evita sovrapposizioni e privilegia la persona selezionata; se lo
spazio non basta, il dettaglio resta nel pannello. “Nascondi etichette” vale per
foto, video e mappa e sopravvive alla riapertura. Il riquadro evidenzia soltanto la
persona selezionata.

Dopo le prime identità confermate, “Proponi continuità” chiama il tracker IoU già
presente tramite `workflow-tracking.mjs`. Il tracker lavora su una copia temporanea
del registro: non importa vecchie associazioni video e non modifica il modello,
i risultati, i riferimenti, le formazioni o il registro storico. Le proposte
risiedono esclusivamente nei fotogrammi del workflow. Le conferme umane e le
esclusioni presenti rimangono intatte. La calibrazione non viene trasferita né
confermata sulle immagini successive; le proposte riguardano l'identità sul
riquadro rilevato, non una nuova posizione confermata sul campo.

Il pannello ordina conflitti, perse, ambigue, persone non identificate e proposte.
“Prossimo caso da controllare” naviga senza confermare. Si può scegliere una
persona e una maglia, confermare o rifiutare una proposta, escludere un non
giocatore o dichiarare un'identità non individuata senza ripetere il wizard.
Le correzioni di conferme/esclusioni richiedono la casella esplicita; una maglia
non può essere confermata su due persone nella medesima immagine. Le decisioni
aggiornano le proposte, si possono annullare e restano nel JSON.

La continuità usa IoU >= .25, gap <= .7 secondi e candidati univoci (stesse soglie
del tracker esistente). Non usa l'uguaglianza del numero T come prova d'identità.
Le proposte possono proseguire una catena IoU non ancora confermata: rimangono
proposte. Rifiuto e non individuazione interrompono quella continuità fino a
una nuova conferma. Una persona esclusa non viene usata come candidata in quel
fotogramma: l'esclusione locale non è una classificazione automatica della stessa
traccia per l'intero video. Nessuna interpolazione o riempimento a dodici persone.

La clip inclusa ha **sei fotogrammi analizzati**, a 132, 132.333333, 132.666667,
133, 133.333333 e 133.666667 secondi dell'originale (offset clip 132). Il pannello
segnala esplicitamente gli istanti non elaborati e le annotazioni manuali.
Il caso reale recuperato produce cinque proposte T4/#22, una per immagine
successiva, preservando la conferma iniziale e il conflitto storico #24/#22.

Verifica automatica: `tests/workflow-tracking.test.mjs` copre clip inclusa,
perdita/ambiguità sintetiche, rifiuto, conferma esplicita, esclusioni, assenza di
posizioni inventate, priorità della coda, etichette senza sovrapposizione,
salvataggio/restore e doppio export tramite gli handler DOM. La prova visiva
reale resta da eseguire: browser CUA non disponibile. Il modello non è stato
modificato o addestrato.
