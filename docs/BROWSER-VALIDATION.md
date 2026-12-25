# Verifica manuale delle tre viste

## Nuovo percorso e controllo finale — 21 dicembre 2026

Questa checklist riguarda `tracking.html`; le sezioni successive documentano
incrementi storici ora in `tracking-legacy.html`. La verifica visiva corrente
non è stata eseguita: l'host browser CUA è indisponibile.

1. Aprire `http://127.0.0.1:1420/tracking.html`, ricaricare con Ctrl+Maiusc+R.
   Provare sia l'esempio sia un MP4 personale senza risultati automatici.
2. Scegliere un tempo con video e campo numerico. In pausa, verificare l’overlay
   delle persone disponibili, con ID o squadra/maglia: scompare durante seek e
   riproduzione. Nei tempi senza rilevamenti non devono comparire vecchi riquadri. Verificare che **Usa questo
   fotogramma** conservi proprio la foto scelta e che durante seek non sia cliccabile.
3. Verificare la calibrazione a tutta finestra, senza dialogo flottante. Allineare
   quattro angoli, rete e tre metri usando zoom, pan e tastiera. Uscire con Esc,
   rientrare e confermare; nessuna bozza deve risultare confermata prima del clic.
4. Scegliere un riquadro, poi una persona priva di riquadro cliccando i piedi.
   Verificare l'ingrandimento automatico e l'identificazione Squadra A/B + maglia.
   Rinominare le squadre, indicare un libero e provare **Non riconoscibile**.
   Provare **Non è un giocatore**: torna alla selezione senza chiedere maglia o
   posizione, rimuove il pallino dalla mappa e conserva la classificazione dopo
   il ripristino. Provare Annulla e la riclassificazione come giocatore.
5. Nella conferma della posizione verificare che il campo occupi la metà destra
   e che solo la persona selezionata sia evidenziata nella foto. Provare clic su
   altre persone nella foto: non devono cambiare identità, selezione o posizione.
   Correggere il pallino sulla mappa e verificare la croce corrispondente nella foto.
   Provare +/−, rotellina, trascinamento, ◎ e ⌂: trascinare la mappa non deve
   spostare il pallino, e cliccare dopo zoom/pan deve ancora collocarlo correttamente.
   Le frecce spostano il punto di 5 cm, 0 ripristina la vista del campo. Esportare e
   riaprire durante una correzione: zoom della mappa e bozza devono restare distinti
   dalla foto. Confermare, selezionare lo stesso pallino e verificare la persona.
6. Provare maglia duplicata, posizione sconosciuta, Annulla e cambio fotogramma.
   Le maglie già note devono essere riutilizzabili e il campo va riconfermato.
7. Dalla scelta persone premere **Controlla sequenza**. Scorrere le foto con
   frecce o elenco, verificare etichette, foto e mappa corrispondenti, conteggi
   delle persone controllate e da controllare. Riaprire una persona cliccandola,
   provare **Correggi fotogramma** e **Aggiungi fotogramma**. La vista deve spiegare
   che le identità non sono ancora estese automaticamente al resto del video.
8. Esportare e reimportare il JSON, poi ricaricare e riprendere il salvataggio
   locale. Un video personale richiede la selezione dello stesso file.
9. Provare un desktop a 1366×768 e 1920×1080 e uno schermo stretto: foto,
   comando principale e navigazione devono restare raggiungibili. Controllare
   anche video ad alta risoluzione e leggibilità dei pallini con zoom.

Verifiche automatiche correnti: 92 test passati, build e controllo HTTP Pages
passati (45 risorse, 23 moduli, 7 video, 3 JSON). I test DOM non sostituiscono
la prova di layout, riproduzione e usabilità sopra descritta.


## Calibrazione a tutta finestra — incremento corrente

Pulsante Posiziona il campo accanto al titolo della foto e nella pianta non
ancora calibrata. Entrambi aprono una schermata dedicata che occupa il viewport.
72 test, build e check Pages; CUA ancora non disponibile per i controlli visivi.

- [ ] Verificare i due pulsanti nelle posizioni richieste e il clic dal riquadro
  della pianta vuota (prima era un messaggio non interattivo).
- [ ] Entrare in calibrazione: foto a tutto spazio disponibile, pannelli del
  wizard e navigazione generale nascosti, nessuna finestra o dialog sovrapposto.
- [ ] Conferma e annullamento sempre disponibili nella barra in basso; zoom,
  pan e angoli corretti a 1366×768, 1280×720 e 390×844, senza scroll della pagina.
- [ ] Provare Annulla, Esc e conferma: ritorno alla revisione e fuoco sul pulsante
  vicino alla foto; nessuna variazione alle associazioni precedenti.
- [ ] Ripristinare una bozza con video personale non ancora aperto: deve restare
  possibile riaprire il video, senza rimanere bloccati nella calibrazione.

Le note sotto sugli accessi generali o sul pulsante sopra il wizard sono storiche:
le posizioni correnti sono l’intestazione della foto e la pianta vuota.

## Accesso evidente al posizionamento — incremento corrente

Il pulsante verde “Posiziona campo sulla foto” è sopra la foto, fuori dai
pannelli e disponibile in tutte le fasi. 71 test e build passati. Il server
locale su 127.0.0.1:1420 restituisce il nuovo markup via HTTP.

- [ ] Nel lavoro aperto trovare il pulsante senza scorrere fino al fondo della pianta.
- [ ] Da riconoscimento, eccezioni e riepilogo: un clic deve aprire foto e campo
  da sistemare senza passare per Altre opzioni.
- [ ] Su schermo stretto il pulsante occupa una riga ben leggibile sopra la foto.
- [ ] Durante il posizionamento un secondo clic non deve azzerare gli angoli.

La verifica visiva richiede ancora un browser accessibile. Le sezioni precedenti
che citano “Allinea campo alla foto” si riferiscono alla vecchia etichetta.

## Campo da allineare sulla foto e nomi delle squadre — incremento corrente

Sostituiti i quattro clic sequenziali con un campo sovrapposto e quattro angoli
trascinabili. Le schede ora sono Squadra A/B, rinominabili. I controlli sotto
richiedono ancora un browser reale; 70 test Node e build passati.

- [ ] Premere Allinea campo alla foto: vedere perimetro, rete e due linee dei 3 m,
  con quattro angoli ben visibili, prima di qualsiasi conferma.
- [ ] Usare rotellina, +/− e pan mentre si sistema il campo. Linee e angoli devono
  restare agganciati alla foto anche con proporzioni diverse e letterboxing.
- [ ] Trascinare un angolo sotto zoom; usare anche Tab, frecce e Maiusc+frecce.
  Il trascinamento dell’angolo deve restare distinto dal trascinamento della foto.
- [ ] Incrociare due angoli: errore chiaro, conferma disabilitata e possibilità
  di correggerli senza perdere il campo precedentemente salvato.
- [ ] Confermare esplicitamente; provare Annulla modifiche, cambio fotogramma,
  uscita dalla fase e riapertura di una bozza non confermata.
- [ ] Rinominare Squadra A e Squadra B, cambiare scheda/fotogramma, esportare e
  riaprire: nomi conservati senza cambiare maglie o identificativi.
- [ ] A 1366×768, 1280×720 e 390×844, conferma e annullamento accessibili mentre
  si vede la foto. La barra di navigazione della foto deve restare utilizzabile.

## Pianta per inserire le maglie — incremento corrente

La fase iniziale ora è “Riconosci le maglie sul campo”: foto, scelta del
fotogramma e due schede della pianta. Sostituisce le precedenti caselle di
formazione. Il resto di questa checklist contiene anche controlli storici.
65 test Node, build e check Pages passati (41 risorse, 21 moduli, 7 video, 3 JSON).
CUA ritentato: browser non disponibile; tutte le prove visive sotto restano aperte.

- [ ] A 1366×768 e 1280×720 vedere foto a sinistra, pianta a destra e barra in basso.
  Scegliere un pallino: numero e foto devono restare utilizzabili insieme.
- [ ] Su 390×844 e 360×740, la foto resta ancorata, la pianta mantiene le proporzioni
  e i pallini restano accessibili anche con tastiera, senza scorrimento orizzontale.
- [ ] Se manca il campo, indicare quattro angoli nella foto. Verificare che zoom,
  letterboxing e posizione del mouse non spostino i punti; annullare e ricominciare.
- [ ] Provare una ripresa dal fondo e una laterale: nomi delle schede appropriati,
  posizioni coerenti e scambio delle metà senza modificare maglie e identificativi.
- [ ] Cliccare un pallino: evidenziazione della stessa persona nella foto, ingresso
  del numero con tastiera, ruolo libero facoltativo senza richiesta della titolare.
- [ ] Cambiare fotogramma dal menu e dalle frecce; niente immagine precedente
  durante il seek e niente associazione nuova causata dalla navigazione.
- [ ] Verificare punti vicini e sovrapposti, selezione tramite Tab, proposte
  tratteggiate e conferme piene; distinguere stima della posizione e identità.
- [ ] Esportare con una nuova maglia, reimportare e riaprire dal salvataggio locale:
  calibrazione, ID, ruolo e numeri devono restare conservati. Provare Annulla.
- [ ] Controllare le posizioni se la camera si muove: la calibrazione fissa richiede
  correzione; piedi nascosti e salti non sono posizioni certe sul pavimento.

## Percorso dei posti — ultimo incremento

La formazione guidata mostra schede in ordine 1 → 6 → 5 → 4 → 3 → 2,
con etichette di posto iniziale; non simula lo schieramento nella foto.
57 test passati, compresa l’indipendenza del tracking dai posti iniziali.

- [ ] Foto e schede restano vicine; l’ordine comincia da 1 e prosegue 6,5,4,3,2.
- [ ] Maglie già salvate e associazioni restano sulle stesse identità, anche
  se la disposizione delle schede è cambiata.
- [ ] Le indicazioni distinguono percorso individuale, schema dei posti e
  posizione nel fotogramma, senza chiedere di dedurre la rotazione dalla foto.

## Foto durante la compilazione — ultimo incremento

La foto reale del campo è ora visibile anche nella formazione iniziale,
accanto ai campi sul desktop e ancorata sopra di essi sugli schermi stretti.
56 test Node e build passati; verifica visiva ancora da eseguire.

- [ ] Aprire l’esempio: formazione e foto devono comparire insieme. Ingrandire
  la foto e compilare entrambe le squadre mantenendo visibile il riferimento.
- [ ] Passare al riconoscimento, regolare lo zoom e tornare alla formazione:
  ciascuna fase deve conservare la propria vista, con barra minima utilizzabile.
- [ ] Senza video corrispondente o durante il seek, mostrare il messaggio di
  attesa senza presentare un fotogramma precedente come riferimento corretto.

## Schermata compatta — ultimo aggiornamento 21 dicembre 2026

Implementati layout di lavoro con immagini/scelte affiancate, fasi visibili,
foto verticale, zoom automatico sulla nuova persona e barra foto minima.
55 test Node, build e check Pages passati (39 risorse); HTML/CSS verificati
staticamente. Nessun controllo di layout è attestato: CUA resta indisponibile.

- [ ] A 1366×768 e 1280×720, in “Chi è questa persona?” vedere contemporaneamente
  foto, entrambe le squadre e navigazione senza dover scorrere per rispondere.
- [ ] A 390×844, 360×740 e al 200% di zoom del browser verificare leggibilità,
  assenza di scroll orizzontale, accesso a tutti i pulsanti e foto utilizzabile.
- [ ] Cambiando persona, la foto navigabile deve ingrandirla e centrarla;
  ripristinare il campo e verificare che il refresh dello stesso fotogramma non
  annulli la regolazione manuale. La persona successiva viene inquadrata di nuovo.
- [ ] Provare barra −/zoom/+/⌂, menu ⋯, trascinamento e tastiera. Il menu deve
  aprirsi interamente nella foto, senza coprire i comandi necessari.
- [ ] Aprire formazione, riepilogo e video esteso; verificare scorrimento e
  navigazione accessibili, pannelli senza tagli e chiusura del menu dopo la scelta.

Le note sotto descrivono anche gli incrementi precedenti. La bottoniera estesa
è ora nel menu ⋯; il campo si apre sulla persona e torna completo con ⌂.

## Percorso semplificato — stato corrente al 21 dicembre 2026

Branch `review/athlete-wizard`, derivato da `review/cpu-experiment-01` (`98f14a0`).
La revisione mostra un compito alla volta, con pulsanti diretti squadra/maglia
sulla formazione. Ritaglio e fotogramma completo sono affiancati; la scelta
avanza automaticamente, Indietro conserva i dati e Annulla ripristina la scelta.
Le immagini successive iniziano da perdite/conflitti; controllare tutte le
proposte stabili è facoltativo e non ne cambia automaticamente la provenienza.

Verifiche automatiche finali riuscite: 52 test Node, inclusa l'importazione del
vero `/tmp/rallylab-detections-reviewed.json`, build web, controllo HTTP Pages
(38 risorse, 19 moduli, 7 video, 3 JSON, Range 206), controllo dataset invariato.
Conservati integralmente scelte umane, correzioni, riferimenti, `raw_frames` e
provenienza; testati ripresa su T6, import errato senza perdita del lavoro, undo,
export/reimport e ripristino locale. Il conflitto della bozza con near-6 #24 è
segnalato nei tre riferimenti (nei successivi la continuità resta una proposta).
La domanda sul libero è esplicita, senza deduzioni dal colore.

**Verifica browser reale ancora bloccata:** l'inventario CUA restituisce
`The browser access host is unavailable` e nessun browser. Non sono stati verificati
layout, interazione visiva, playback o WebGL nel browser, né la WebView desktop.

Verificati separatamente i gestori DOM e le chiamate canvas con la demo inclusa:
ritagli dal video aperto, attesa del seek, rifiuto del video non corrispondente,
offset 132 s, formazione/libero, conferme distinte dalle proposte, Indietro,
Salta, annullamento, conflitti, clic su rilevamenti esistenti, fallback manuale,
export senza perdita dei dati e ripristino locale. Provato anche l'errore di
quota del salvataggio e la necessità di riaprire un video personale.

FFmpeg ha realmente decodificato la clip 960×540 (2 s) e prodotto ritagli e
fotogrammi di contesto a 0, 0,333333, 1 e 1,666667 s della clip, corrispondenti a
132, 132,333333, 133 e 133,666667 s originali. Ispezionati il ritaglio e il
contesto del secondo campione. Queste prove non equivalgono a vedere il canvas
nel browser. Artefatti locali: `/tmp/rallylab-wizard-media-joMvAZ/`.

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

La preparazione mantiene i suoi passaggi; la revisione presenta un solo compito
alla volta e distingue automaticamente web e desktop. Nel browser il pulsante di analisi è disattivato con una spiegazione;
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

Tutte le caselle richiedono ancora una prova visuale in un browser reale.

- [ ] Sul fotogramma usare +/−, frecce, mano, trascinamento, rotellina e doppio
  clic. Il punto sotto il mouse deve restare fermo durante lo zoom a rotellina;
  il bordo giallo deve seguire la persona. Provare tutto il campo, centra persona
  e tastiera (+/−, frecce, 0). Esportare e riaprire: zoom e pan devono essere
  ripristinati senza cambiare associazioni, riquadri o provenienza. Nei test DOM
  questi controlli sono passati; il layout della bottoniera resta da osservare.

- [ ] Aprire “Prova con il video di esempio”: formazione con due metà campo,
  percorso dei posti iniziali 1 → 6 → 5 → 4 → 3 → 2, distinto dalle posizioni nella foto. Inserire una maglia,
  un libero e la titolare sostituita; provare anche i campi sconosciuti.
- [ ] Iniziare la revisione: controllare che il grande ritaglio mostri la persona
  evidenziata nella miniatura completa, che si possa espandere. Il tempo 132 s
  della ripresa deve corrispondere a 0 s della clip. Cambiare persona e immagine:
  nessun ritaglio deve provenire da un fotogramma precedente al seek.
- [ ] Scegliere direttamente un pulsante squadra/maglia sulla formazione.
  Verificare evidenziazione immediata e avanzamento automatico. Provare fuori
  gioco, non distinguibile e Salta. Indietro deve tornare alla persona precedente
  conservando i dati; Annulla deve annullare la scelta e tornare al suo punto.
- [ ] Verificare che le proposte restino distinte dalle conferme, senza dover
  avviare ripetutamente il tracking. Le immagini successive devono mostrare prima
  perdite e conflitti; le proposte stabili sono controllabili separatamente.
- [ ] Verificare che proposte di continuità e colore riportino gli indizi e
  “da confermare”, senza punteggi. Il colore non identifica una singola atleta;
  nessuna assegnazione deve derivare dall'essere l'ultima identità libera.
- [ ] Importare un lavoro con numeri già compilati ma nessun libero: deve
  comparire la domanda esplicita su chi è il libero. Provare scelta, annullamento,
  nessuno in campo e Non so, senza inferenze automatiche dalla divisa bianca.
- [ ] Importare il file reale revisionato e verificare che la scelta near-6 #24
  rimanga confermata, mentre la bozza near-1 a destra sia segnalata come conflitto
  e non come ground truth. L'importazione deve riprendere da T6 dopo la domanda
  sul libero; l'export successivo deve conservare il punto raggiunto.
- [ ] Tornare Indietro e annullare una conferma: il lavoro precedente deve
  riapparire. Provare due identità sulla stessa persona: conflitto esplicito.
- [ ] Nelle eccezioni, scegliere un'identità mancante e cliccare una persona
  nel campo completo. Il clic seleziona un rilevamento esistente; senza un
  riquadro utilizzabile, il disegno manuale è un fallback esplicito. Verificare
  l'allineamento anche dopo ridimensionamento. Nascosta/fuori immagine non deve
  creare alcun riquadro.
- [ ] Nel riepilogo vedere sei identità per squadra, con stato confermata,
  proposta o non individuata. Passare all'immagine successiva: le nuove
  associazioni devono richiedere conferma.
- [ ] Controllare l'indicatore di salvataggio; ricaricare, scegliere “Ripristina
  il lavoro locale” e verificare immagine, passaggio e associazioni. Con un video
  personale, selezionare nuovamente lo stesso file prima di vedere i ritagli.
- [ ] Esportare il JSON e reimportarlo dopo aver riaperto l'esempio. Controllare
  associazioni e tempi. I test DOM verificano separatamente `raw_frames`,
  correzioni, riferimenti e provenienza. Le annotazioni originali incluse non
  devono risultare complete per effetto delle conferme del wizard.
- [ ] Provare finestra stretta e larga: pulsanti e ritagli utilizzabili,
  miniature espandibili. Tabelle e strumenti di valutazione devono rimanere
  negli strumenti avanzati, senza essere necessari per il wizard.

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
