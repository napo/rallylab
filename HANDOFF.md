
> **1 gennaio 2027 — profilo scouting Data Volley standard 4.03.13:**
> manuale fornito da napo (pagine 16, 50–60, 68) come riferimento
> esplicito: nuovo `web/scouting-profile.mjs`
> (`datavolley-standard-4.03.13`) con fondamentali S/R/A/B/D/E/F,
> tabelle valutazione pp.54–56 con descrizioni in italiano,
> semantica zone per fondamentale pp.57–58 (ricezione: partenza =
> provenienza battuta avversaria; battuta: partenza zone di fondo;
> muro: zone a rete), differenze dalle etichette parser
> OpenVolleyScout documentate in `docs/SCOUTING-PROFILE.md`.
> Contesto video Tocchi: default 3 s prima + 3 s dopo, modificabili
> separatamente, oltre lo scambio entro i limiti del video,
> ripetizione, rallentamento, zoom, passi fotogramma; etichette
> nascoste di default anche in Tocchi, evidenziazione persona
> temporanea solo contorno. Revisione separata: osservabile
> (contatto / mancato intervento-esito / nessun evento / non
> determinabile), fondamentale, squadra/atleta anche sconosciuta,
> valutazione facoltativa con descrizione italiana; nessun voto
> obbligatorio, contatto confermato ≠ valutazione confermata.
> Errore ricezione senza contatto fisico registrabile ed
> esportabile senza attribuirlo alla persona più vicina. Rimossa
> l'inferenza ricezione/alzata perfetta o positiva dalla catena
> successiva o dall'attacco vincente; sequenza battuta/ricezione/
> alzata/attacco solo aiuto contestuale (muro, copertura, difesa,
> free ball, secondo tocco, clip a scambio avviato come osservati,
> nessun evento mancante aggiunto come confermato). Proposte
> residue con evidenza/motivo, correggibili, mai voti confermati da
> sole. A/B identità stabili distinte da casa/ospite `*`/`a`
> scelto in export. Corretto fuori intervallo: tabella, conteggi,
> catene valutazione e CSV/DVW dello scambio usano lo stesso
> filtro intervallo (riga 6,60 s fuori dal riepilogo 60–75 s),
> eventi fuori conservati nel JSON. Ignoti mai sostituiti:
> valutazione `~`, maglia `$$`, zone vuote; eventi non esportabili
> DVW segnalati con motivo e conservati in JSON/CSV. Test
> automatici separati: suite JS 245/245, build e check-pages verdi,
> regressioni profilo/valutazioni/senza contatto/zone ricezione/
> filtro intervallo/conservazione, export → rilettura parser
> OpenVolleyScout con confronto eventi. Data Volley Reader non
> disponibile qui: apertura non verificata, eventi con `~`
> elencati in diagnostica/status export. Prova Tauri separata:
> `--json-rally-smoke` Xvfb 1440×1000 sul JSON di napo ok:true — contesto default 3+3, modificato 5 s prima/1 s dopo (65,50–71,50 s) salvato, decisioni visibili senza sovrapposizioni, zoom/risposte come prima, annotazioni originali preservate; esito in `your_files/rallylab-scouting-profile/json-rally-smoke.json`. Nessun training o modifica modelli, niente build
> installer/tag/release.
> **1 gennaio 2027 — Tocchi: pannelli separati e zoom:** la schermata
> Tocchi è divisa strutturalmente in intestazione/progresso, contenuto
> scorrevole (domanda e Sì/No/Non determinabile sempre visibili,
> campi, evidenza e dettagli tecnici in pannello espandibile) e piede
> riservato con precedente/salta/salva: nessun comando sticky o
> absolute copre risposte, campi o evidenze, testi e pulsanti a
> dimensione normale. Il pannello laterale si richiude dalla barra
> foto per dare spazio al fotogramma e si riapre dallo stesso comando.
> Zoom Tocchi con comandi − / + / Adatta fotogramma e fattore con
> percentuale in una barra fuori dalla foto; rotellina centrata sul
> cursore, trascinamento per esplorare, zoom e zona mantenuti tra
> fotogramma precedente/successivo e tra momenti, ripristino esplicito
> alla vista completa. Lo zoom non cambia timestamp, calibrazione o
> annotazioni; palla, riquadri ed etichette seguono la stessa finestra
> di preview e lo still FFmpeg desktop è estratto a risoluzione
> originale (dettaglio reale, niente ingrandimenti generativi).
> Corretto anche il gate rotellina/trascinamento, che in Tocchi era
> bloccato dal controllo sul tempo del fotogramma persone. Test
> automatici separati: suite JS 236/236, build e check-pages verdi,
> regressioni su struttura riservata, ancora rotellina, trascinamento,
> conservazione zoom e crop overlay. Prova Tauri reale separata:
> `--json-rally-smoke` Xvfb 1440×1000 sul JSON di napo, ok:true —
> geometria testa/scroll/piede senza sovrapposizioni, risposte
> visibili, barra zoom fuori dalla foto, zoom 2,5×→3× rotellina,
> trascinamento, fotogramma avanti/indietro a zoom invariato,
> pannello richiudi/riapri, Adatta, salvataggio Sì/No/Non
> determinabile su tre momenti con zoom mantenuto, annotazioni
> originali preservate; esito in
> `your_files/rallylab-touch-zoom/json-rally-smoke.json`. Lo smoke
> ora attende handler e import prima di proseguire (corsa all'avvio).
> Niente build installer/tag/release.
>
> **1 gennaio 2027 — Home ingresso unico alla radice:** la Home
> (Nuova analisi da video / Apri lavoro JSON / Continua l'ultimo
> lavoro) è ora `web/index.html`, cioè la radice servita da Tauri e
> da GitHub Pages sotto `/rallylab/`; la vecchia landing "Inizia il
> wizard" è rimossa e `web/tracking.html` rinvia soltanto a `./`
> (query/hash conservati), senza essere un secondo ingresso. Logo e
> comando ⌂ Home sono lo stesso comando non distruttivo: lavoro,
> video e annotazioni restano, Continua torna allo stesso passo.
> Al primo paint compare solo la Home (fasi/pannelli nascosti in
> HTML). `check-pages` verifica l'ingresso reale dalla radice
> `/rallylab/` (tre scelte, niente vecchia landing, tracking solo
> rinvio) e i percorsi relativi sotto `/rallylab/`. Test automatici
> separati: suite JS 235/235, build e check-pages verdi (entry
> root-home, 66 risorse, 43 moduli). Prova Tauri reale separata:
> smoke Linux Xvfb 1440×1000 part-02 partendo dalla radice `/`
> (non da tracking.html) ok:true — Home con tre scelte subito,
> percorso completo, Home → Continua con video/salvataggio/passo;
> esito in `your_files/rallylab-home-entry/wizard-smoke-part02.json`.
> Niente build installer/tag/release.
>
> **1 gennaio 2027 — verifica sul JSON esportato da napo:** riaperto
> `rallylab-detections-reviewed.json` (part-02, fase Palla, 9 persone
> a 0 s con R1/R2 non giocatori, palla completa 2397 punti) in Tauri
> 673ca53: import chiede lo stesso video, riselezione conserva
> calibrazione/persone/esclusioni/palla/corrections originali,
> Continua → scelta scambio 60–75 s (readiness: solo proposte persone
> nell'intervallo, palla riusata) → analisi persone intervallo →
> 4 momenti proposti, primo tocco a 70,50 s da revisionare, nessuno
> confermato automaticamente. Trovato e corretto: `go('rally'/'touches')`
> renderizza subito prima del seek asincrono dello still FFmpeg, così
> la schermata precedente non resta visibile con la fase già cambiata.
> Nuova modalità prova `--json-rally-smoke VIDEO WORK.json OUT.json
> [START END]`; esito ok:true in
> `your_files/rallylab-json-rally/json-rally-smoke.json`. Test
> automatici separati sotto. Niente build installer/tag/release.
>
> **1 gennaio 2027 — schermata iniziale e analisi scambio in coda:**
> prima del wizard tre scelte (Nuova analisi da video / Apri lavoro
> JSON / Continua l'ultimo lavoro con video, ultimo salvataggio e
> passo raggiunto; riselezione dello stesso video mantenendo le
> annotazioni); nessuna elaborazione prima della scelta, preparazione
> modelli inclusa (parte solo dopo la scelta). Comando Home sempre
> accessibile e non distruttivo: lavoro, video e annotazioni restano,
> Continua torna allo stesso passo. Analisi scambio: i rami
> `activeFeedbackJob` in `runRallyPeopleThenContacts` non promettono
> più “Aspetto…” senza accodare — la richiesta è accodata davvero
> (`web/rally-queue.mjs`) e parte da sola quando l'operazione attiva
> finisce, viene annullata o va in errore (tutti i `finally`
> rilasciano lo stato occupato); stato sempre comprensibile e distinto
> (in attesa di [operazione] / elaborazione persone o palla /
> completato / annullato / errore), annullamento dell'attesa, niente
> avvii doppi. Test automatici separati: suite JS 234/234 (nuovi
> `tests/home-queue.test.mjs`: decisione, accodamento con
> completamento/annullamento/errore, Home/Continua, riapertura JSON
> con stesso video fino al primo tocco), build e check-pages verdi
> (44 moduli). Prova Tauri reale separata: smoke Linux Xvfb
> 1440×1000 part-02 ok:true — Home con tre scelte e nessuna
> elaborazione, percorso completo fino a riepilogo, Home →
> Continua (part-02.mp4, ultimo salvataggio, Riepilogo) → riapertura
> JSON esportato con stesso video → scelta scambio → analisi →
> primo tocco (4 momenti, stato completato). Limite: accodamento con
> operazione attiva provato nei test automatici, non forzato nello
> smoke Tauri; pannello tocchi bottom 1001/1000. Niente build
> installer/tag/release.
>
> **27 dicembre 2026 — riproduzione tocchi nativeFrame/FFmpeg:** un unico
> controller per video e anteprima nativa (`web/media-playback.mjs`):
> stessa velocità 1×/0,5×/0,25× e stesso arresto al limite prima/dopo
> il contatto; prima il timer nativo avanzava 0,25 s ogni 280 ms
> ignorando `wfTouchRate` e `touchPlayUntil` era controllato solo in
> `video.ontimeupdate`. Pausa, cambio momento e cambio schermata
> invalidano token e timer: nessun caricamento tardivo riavvia la
> riproduzione. Limite dichiarato in UI: anteprima FFmpeg a circa
> 4 fotogrammi/s, non fluida come il video. Test: suite JS 229/229,
> build e check-pages verdi; prova Tauri visiva di questo giro non
> rieseguita (copertura unitaria velocità/arresto + UI pausa/cambi).
>
> **26 dicembre 2026 — schermate distinte persone → scambio → tocchi:**
> conclusione persone con ambito esplicito (fotogramma, fotogrammi
> scelti o intervallo; mai “tutto il video”), riepilogo, “Continua:
> scegli lo scambio” e correzioni; ultima persona senza “Salva e
> prossima”. Scelta scambio su video intero senza zoom persona/mappa,
> inizio/fine da riproduzione o tempi modificabili, readiness che
> dichiara cosa manca; “Analizza questo scambio” riusa persone, palla
> e annotazioni e calcola solo l’intervallo scelto (mai analisi
> automatica dell’intero video), preservando frame persone e punti
> palla fuori intervallo e contatti già revisionati/manuali.
> Revisione tocchi dedicata, un momento alla volta: video/fotogramma
> sincronizzato, riproduzione prima/dopo, rallentamento, passi
> fotogramma, “Qui avviene un contatto con la palla?” Sì/No/Non
> determinabile, squadra/atleta/azione correggibili anche sconosciuti,
> timestamp correggibile, contatto mancante aggiungibile, evidenza
> osservato/stimato separata (stimato mai prova), Salva e prossimo /
> precedente / salta. Tabella completa solo nel riepilogo in area
> ampia; CSV/DVW/JSON da riepilogo, export parziale con incerti
> dichiarati, proposte mai confermate automaticamente. Correzioni
> trovate dalla prova reale: tempi scambio digitati non più azzerati
> dal render, decisione tocco non più persa se cliccata prima che il
> fotogramma nativo finisca di caricare, pannello tocchi entro la
> finestra. Test automatici separati: suite JS 226/226, build e
> check-pages da riverificare a ogni push. Prova visiva reale separata:
> smoke Tauri Linux Xvfb 1440×1000 part-02 ok:true — 11/11 persone
> nel fotogramma a 6 s, scambio 60–75 s analizzato solo in intervallo,
> 4 momenti, decisioni confermato/escluso/non determinabile salvate,
> riepilogo 4 righe, export parziale dichiarato, pannello tocchi
> bottom 979/1000 e foto 933/1000. Limiti: accuratezza tocchi non
> misurata contro annotazioni napo; calibrazione automatica resta
> proposta da confermare. Niente build installer/tag/release.
>
> **26 dicembre 2026 — navigazione guidata completata:** `applyGuided`
> rispetta lo step di `personQuestion`: selezionando una persona già
> identificata si apre la domanda aperta (posizione o confronto), mai
> di nuovo identità/partecipazione. Avanti da posizione passa a
> confronto solo con associazioni dubbie, altrimenti conclude la
> scheda (“nessuna domanda aperta”, focus su Salva e prossima);
> Indietro dalla conclusione torna a confronto/posizione. Risposte
> salvate preservate. Test UI sul percorso (non solo `personQuestion`):
> persona già identificata → confronto, riapertura senza placement →
> posizione, manuale senza associazioni posizione → conclusione.
> Suite JS 224/224, build e check-pages verdi. Niente build
> installer/tag/release.
>
> **26 dicembre 2026 — Prossimo caso guidato, già taggata, legenda A:**
> “Prossimo caso da controllare” seleziona la rilevazione, aggiorna
> foto/mappa (zoom sulla persona), chiude elenchi/riepiloghi/diagnostica
> e porta in vista una sola domanda concreta (“R4 a 52 s: questa
> persona partecipa al gioco?”). Una domanda alla volta: partecipazione,
> squadra/identità facoltativa, posizione se da verificare, confronto
> solo con associazioni dubbie; decisioni salvate non richieste di nuovo
> (`personQuestion`). Indietro/Salta per ora/Avanti sempre visibili,
> Salva e prossima persona a fine scheda; Tutti i casi, tecnici e
> riepilogo su richiesta; nessun caso = “Revisione completata” con
> riepilogo ed esportazione. Stessa squadra+maglia in fotogrammi diversi:
> avviso “Già taggata” con ID e timestamp, confronto apribile, identità
> riutilizzata senza creare altra atleta né cancellare/sovrascrivere
> conferme (campi stabili vuoti non azzerano quelli salvati); conflitto
> solo stesso fotogramma, segnalato e bloccato. Legende esterne con
> colori A/B: squadra A vicino alla telecamera oppure a sinistra laterale
> scritta in legenda foto e mappa. Test automatici 222/222 (regressione
> due fotogrammi). Prova Tauri Linux reale part-02: clic Prossimo caso →
> “R1 a 6 s: questa persona partecipa al gioco?” in vista, un solo
> pannello aperto, extra chiusi, ok:true. Niente build installer/tag.
>
> **26 dicembre 2026 — rotazione manuale mappa e sovrapposizioni:**
> comandi sempre visibili fuori dal rettangolo del campo
> “↶ Ruota 90°” / “↷ Ruota 90°” / “Ripristina orientamento”
> (barra sopra la superficie mappa, distinti da zoom/inquadratura).
> Rotazione solo di vista (`map_rotation_deg` nel workflow, salvata
> nel progetto, preservata a cambio persona/fotogramma, riapertura
> ed export/import; vecchi lavori senza campo = proposta telecamera):
> calibrazione, coordinate fisiche, identità A/B, metà occupate,
> posizioni e annotazioni intatte; campo, punti, angoli 1–4 ed
> etichette ruotano insieme, clic/trascinamento/zoom/centratura e
> trasformazione inversa seguono la vista. Nomi squadre spostati in
> legende esterne a foto e mappa (mai disegnati su atlete, punti o
> angoli; legenda mappa aggiornata a ogni rotazione, foto segue la
> telecamera); etichetta completa solo selezionata e “Mostra tutte
> le etichette” invariati. Pulsanti Persona precedente / Salta per
> ora / Salva e prossima in zona footer riservata: contenuto
> scheda scorrevole sopra, niente sticky che copre le risposte
> “Partecipa al gioco?”. Passo Palla: colonna mappa sparita, fotogramma riprende tutto lo
> spazio (dimensioni inline del passo Persone azzerate). Prossimo
> giocatore (Salva e prossima / Salta / Precedente / Non partecipa /
> Posizione sconosciuta): foto si sposta e zooma sulla persona.
> Test automatici: suite JS 221/221 (quattro
> rotazioni, inversa clic, legenda, persistenza export/riapertura,
> comandi/footer), build web e check-pages ok. Prova visiva reale
> separata: smoke Tauri Linux Xvfb part-02 1440×1000 ok — rotazioni
> 90→180→270→0→90, orario e ripristino alla proposta 90°, legenda
> aggiornata, comandi fuori dal campo, footer non copre risposte,
> foto/mappa affiancate senza scroll pagina in Persone. Limiti:
> pannello compito può scorrere internamente (contenuto scheda);
> ritagli 0 nello smoke singolo fotogramma; calibrazione automatica
> resta proposta a confidenza bassa. Niente build
> installer/tag/release.
>
> **26 dicembre 2026 — etichette selezionata e blocco riconferma:**
> con “Mostra tutte le etichette” disattivato foto e mappa mostrano
> l’etichetta completa solo della persona selezionata; riquadri e punti
> degli altri restano visibili e selezionabili. Se
> `needs_reconfirmation` è vero la conferma definitiva della
> calibrazione è bloccata in UI e in `confirmCalibration`: resta bozza
> da correggere, dati precedenti conservati, messaggio spiega bordo
> vicino scelto vs coerente con ordine angoli 1–4. Niente build
> installer/tag/release.
>
> **26 dicembre 2026 — lato vicino esplicito, CI asincrona, leggibilità:**
> screenshot napo bordo 4–1 in alto in mappa: con gli angoli segnati il
> bordo 3–2 è più basso nella foto, quindi è il lato vicino alla
> telecamera e in mappa sta in basso; 4–1 è il lato lontano, in alto.
> Nessun ribaltamento fisso aggiunto. In Campo nuovo controllo visivo
> “Bordo vicino alla telecamera” (3–2 / 4–1) con proposta dalla
> geometria; se la scelta è incoerente con l’ordine angoli la
> calibrazione è segnalata specchiata/da riconfermare
> (`near_sideline`, `orientation_consistent`, `needs_reconfirmation`),
> coordinate e annotazioni esistenti mai riscritte in silenzio.
> Calibrazione usa lo spazio centrale: foto ingrandita, mappa nascosta
> in quel passo. Etichette A/B fuori dal campo (oltre i fondi, foto e
> mappa), persona selezionata evidenziata, altre attenuate ma
> selezionabili, “Mostra tutte le etichette” invariato.
> CI: `video.removeEventListener is not a function` e attività
> asincrona dopo i test corretti alla radice — mock video con
> add/removeEventListener, seek/metadata sincroni, timer ritagli
> chiusi, done idempotente in browser-models, guard render/timer
> senza document. Suite JS 215/215. Prova Tauri reale Xvfb part-02:
> smoke ok, 5 fotogrammi, campo confidenza bassa, foto leggibile,
> Persone 11 rilevazioni, mappa orizzontale rotazione 90, azioni
> visibili, niente scroll pagina in revisione ordinaria. Limiti:
> pannello compito può scorrere internamente; ritagli 0 nello smoke
> singolo fotogramma (dichiarato in UI); calibrazione automatica
> resta proposta a confidenza bassa da correggere. Niente build
> installer/tag/release.
>
> **26 dicembre 2026 — mappa ruotata come la foto (screenshot napo):**
> con telecamera di lato la mappa restava verticale (fondo vicino in
> basso) mentre in foto il campo è orizzontale: numeretti 1-4 e A/B
> non corrispondevano a colpo d'occhio. Ora `mapViewTransform` ruota
> la vista secondo telecamera e angoli segnati: vista laterale =
> mappa orizzontale 24×15 m, fondo a sinistra in foto a sinistra in
> mappa, laterale lato telecamera in basso, angoli 1 alto-destra /
> 2 basso-destra / 3 basso-sinistra / 4 alto-sinistra nel caso di
> napo (rotazione 90°, 270° nel caso opposto); vista dietro fondo =
> verticale 15×24 come prima (0/180°). Solo disegno: coordinate
> fisiche, identità A/B e annotazioni intatte, rotazioni proprie mai
> specchi. Layout Persone usa l'aspect reale della mappa; wheel,
> trascinamento e frecce tastiera seguono la rotazione. Suite JS
> 214/214. Niente build installer/tag/release.
>
> **26 dicembre 2026 — pannelli persone e orientamento campo:**
> revisione una persona alla volta con pannelli espandibili
> riapribili (1 Partecipa al gioco? Atleta / Non partecipa al gioco /
> Non determinabile; 2 Squadra, maglia facoltativa, nome e note;
> 3 Posizione e confronto con altri fotogrammi; Salva e prossima
> sempre visibile), progresso Persona X di N e riviste. Dicitura
> esplicita “Non partecipa al gioco” (arbitro/staff/panchina),
> esclusione reversibile conservata e non riproposta come nuova
> rigenerando lo stesso fotogramma. Elenco 44 px sostituito da
> pulsante “Tutte le rilevazioni (N)” con pannello ampio 560 px e
> pulsanti leggibili; testo/ritagli non compressi, foto/mappa/azioni
> visibili, scroll solo pannello compito/elenchi. Percorso visibile
> unificato in 6 passi (Video, Fotogramma, Campo, Persone, Palla,
> Controlla): identità e posizione dentro Persone, duplicazione
> Persona/Identità rimossa, vecchie fasi identity/map riaperte lì.
> In Campo: posizione telecamera (dietro fondo / di lato) e metà
> iniziale Squadra A (vicina/lontana oppure sinistra/destra) con
> proposta geometrica da correggere; A/B etichettate su foto e mappa,
> angoli 1–4 su entrambe per corrispondenza foto↔mappa incluso R1.
> `web/court-orientation.mjs` separa trasformazione di vista
> (rotazione mappa 0/180, fondo vicino in basso) e coordinate
> fisiche mai ribaltate; dopo cambio campo si aggiorna solo la metà
> iniziale di A, identità A/B e annotazioni conservate. Vecchi
> lavori compatibili. Suite JS 212/212; prova Tauri reale sotto.
> Niente build installer/tag/release.
>
> **26 dicembre 2026 — revisione persone: unico wizard, anche
> Controlla tutto:** una persona alla volta, foto e mappa grandi
> affiancate con stessi ID sincronizzati in Persona e in Controlla
> tutto (rimossa la seconda interfaccia di conferma continuità: la
> coda seleziona, la scheda decide). Scheda modificabile: squadra
> A/B/sconosciuta sempre visibile, maglia diretta facoltativa con
> suggerimenti dalle formazioni registrate, nome/soprannome, nota
> sulla singola rilevazione separata dalla nota identità stabile;
> si può salvare solo squadra o nota con maglia/identità sconosciute,
> e nulla si propaga ad altre rilevazioni senza collegamento
> d'identità confermato dall'utente (`review_card` sulla rilevazione,
> `name`/`nickname`/`stable_note` sull'identità stabile). Ritagli
> della possibile stessa atleta in più fotogrammi con timestamp e
> accesso al fotogramma intero; associazioni tracker/identità sono
> proposte (l'ID del tracker non garantisce la stessa persona) con
> scelte Stessa persona / Persona diversa / Non determinabile
> (`person_links`); separare un'associazione errata annulla solo ciò
> che quel collegamento aveva propagato, conservando scheda, note,
> posizione ed esclusioni, e il tracker non la ripropone. Tutte le
> rilevazioni con stati, non proiettabili in "Rilevate, da
> posizionare", esclusione reversibile conservata e non ripresentata
> rigenerando lo stesso fotogramma, mai estesa ad altri fotogrammi
> tramite tracce dubbie. Navigazione Salva e prossima persona /
> Persona precedente / Salta per ora; palla fuori dal ciclo; azioni
> sempre visibili, niente scroll pagina nella revisione ordinaria,
> scroll solo elenchi/ritagli; modelli/importazioni/diagnostica in
> Avanzate. Vecchi lavori compatibili; export → riapertura → nuovo
> export senza perdita dei nuovi campi (test dedicati). Suite JS
> 204/204. Prova reale Tauri Linux: vedi report smoke allegato alla
> consegna. Niente build installer/tag/release.
>
> **26 dicembre 2026 — fotogramma francobollo in Persona (screenshot
> napo):** la superficie foto ereditava `height:100px` da una vecchia
> media query; con `position:absolute;inset:0` restava alta 100 px in
> un pannello grande e il fotogramma intero si vedeva come francobollo.
> Le sezioni del pannello si schiacciavano (flex shrink) sovrapponendo
> i testi quando job feedback "Fatto" ed elenco rilevazioni erano
> presenti. Ora superficie foto/mappa a tutto pannello con intestazioni
> statiche (mai sopra l'immagine), layout che conta l'intestazione,
> sezioni pannello non schiacciabili, job feedback concluso compatto,
> elenco unico scroller. `--wizard-smoke` ora aspetta le proposte
> RF-DETR finite, misura superficie/canvas mostrato e sovrapposizioni
> sezioni, e inizializza ONNX Runtime (prima il branch smoke usciva
> prima dell'init e le proposte andavano in panic solo nello smoke).
> Prova reale Tauri Linux Xvfb part-02, 11 proposte: 1440×1000 foto
> 773×471 immagine mostrata 763×429; 1600×900 foto 883×532 immagine
> 871×490; zero sovrapposizioni, pannello senza scroll, azioni
> visibili. Suite JS 198/198. Niente build installer/tag/release.
>
> **26 dicembre 2026 — sincronizzazione 6,000 s e layout Persona:**
> R1 spostato non era un offset arbitrario dei riquadri: il decode
> RF-DETR desktop usava il filtro FFmpeg `fps=1`, che arrotonda al tick
> di uscita più vicino e su part-01/part-02 a 6,000 s restituiva il
> frame a **6,467 s** etichettandolo 6,000 s (verificato byte per byte
> contro still esatti; R1 vecchio bbox x 0,712–0,744, R1 esatto
> 0,298–0,351). Ora selezione per PTS esatto
> (`select=isnan(prev_selected_t)+gte(t-prev_selected_t,step)` +
> `-fps_mode passthrough`, app e CLI), regressione Rust su entrambi i
> video a 6,000/6,500/7,000 s identici agli still; `proposalsAt`
> accetta solo lo stesso fotogramma (tolleranza 40 ms, non più 0,5 s),
> `applyPersonProposals` rifiuta proposte di altro istante e registra
> `proposal_t`/`proposal_delta_seconds`. Etichette declutterate hanno
> linea guida al riquadro/punto esatto. Layout Persona per la finestra
> reale: foto | mappa | pannello compatto affiancati, immagine intera
> al suo aspect ratio senza bande né taglio, azioni
> Conferma/Salva-e-prossima ed Escludi sempre visibili, elenco compatto
> con scroll solo nell'elenco, rigenerazione/importazioni in Avanzate,
> niente scroll pagina e niente Palla per persona. Prova reale Tauri
> Linux Xvfb 1440×1000 (`--wizard-smoke` fino a Persona, part-02):
> foto 773×435, mappa 272×435, pannello 338×716, azioni dentro la
> finestra, scrollHeight = innerHeight. Suite JS 197/197, engine e
> Tauri verdi. Niente build installer/tag/release.
>
> **26 dicembre 2026 — revisione persone unificata:** passo Persona con
> foto e mappa grandi affiancate, selezione sincronizzata e stessi ID;
> tutte le rilevazioni del fotogramma subito, stati proposta / atleta
> confermata / esclusa / posizione da verificare, non proiettabili in
> “Rilevate, da posizionare”. Pannello unico persona + identità
> facoltativa + posizione, **Salva e prossima** nello stesso fotogramma;
> palla fuori dal ciclo (Persona → Palla → Controlla). Esclusione
> frame-locale reversibile: conserva rilevazione, provenienza, scelta e
> identità/posizione precedenti; rigenerazione stesso fotogramma non la
> fa ricomparire come nuova (`suppressedExcluded`), nessuna propagazione
> tra fotogrammi senza associazione affidabile. Vecchie fasi
> identity/map riaperte nello stesso pannello, export/riapertura
> preservati. Suite JS 195/195. Niente build installer/tag/release.
>
> **26 dicembre 2026 — insecure persistente, wizard vero:** napo
> riproduceva ancora "The operation is insecure · 0 miniature su 61"
> su part-01/part-02. Cause chiuse: video originale via asset protocol
> contamina il canvas e la sonda nero ingoiava l'eccezione come "non
> nero"; scansione/fondo mediano su desktop ora usano sempre still
> FFmpeg data-URL, video asset mai disegnato su canvas leggibile;
> errori canvas riportano fase e tipo sorgente (data/asset/blob/video,
> mai base64) con stack in console; dev server `Cache-Control:
> no-store` contro frontend stale in WebKitGTK. Prova reale Tauri
> Linux Xvfb col vero wizard (`--wizard-smoke VIDEO OUT.json`, stessa
> VideoSource del dialogo nativo, DOM Fotogramma→Campo): part-01 e
> part-02, 5 proposte ciascuno, campo rilevato, foto calibrazione
> leggibile e non nera. Riavviare `desktop:dev` dopo pull: processo
> vecchio = frontend/backend vecchi. Niente build installer.
>
> **26 dicembre 2026 — still desktop leggibili su canvas:** gli still
> FFmpeg non passano più da `convertFileSrc` (asset protocol, origine
> diversa: canvas contaminato su Linux WebKitGTK, "The operation is
> insecure", 0 miniature su 61). `extract_video_frames` restituisce
> anche `data_url` JPEG stessa origine; scansione Fotogramma, anteprima
> nativa e fondo mediano Campo caricano via `loadNativeStill`. Nessuna
> protezione WebView disabilitata, CSP invariata. Prova reale Tauri
> Linux (Xvfb, part-02): `--still-canvas-smoke` disegna nella WebView
> 61 miniature scansione + 9 still fondo mediano e legge i pixel:
> 70/70 leggibili, nessun errore. CI Linux ORT applicata da napo in
> `17b1251`. Niente build installer/tag/release.
>
> **26 dicembre 2026 — direzione corretta, CI Linux ancora da
> correggere:** (1) NON ancora in `main`: in
> `.github/workflows/build.yml` manca lo step Linux
> `npm run desktop:prepare-ort` (archivio pinnato SHA-256) prima di
> "Test native commands", che su checkout pulito valida le risorse
> bundle. La GitHub App non può scrivere i workflow (403 verificato),
> quindi la patch va applicata e pushata da napo dal suo PC
> (`ci-linux-prepare-ort.patch`, si applica pulita su `c61e54a`).
> CI verificata su `c61e54a` (run 43, "Web and desktop"): job
> `desktop (ubuntu-24.04)` FALLITO su "Test native commands";
> macOS/Windows quello step verde. (2) Prima conferma attacco/battuta:
> `applyContactReview` (usato dal gestore tabella in
> `tracking-workflow-ui.mjs`) conserva la direzione appena calcolata da
> `enrichContacts` invece di sovrascriverla col null pre-enrich, e
> mantiene le zone schematizzate confermate/scelte dall'utente.
> Regressione in `tests/touch-direction.test.mjs` inclusa direzione nel
> JSON esportato; suite JS 193/193. Storia ripulita già force-pushato da
> napo: main `365a0ab`, branch review cancellati, clone `.git` 51 MB.
> Lavoro salvato preservato. Niente build/tag/release.
>
> **26 dicembre 2026 — saved-work archiviato fuori da git:** i 1.134 file
> di `saved-work/` (esperimenti 23–24 dicembre, ~693 MB) sono archiviati
> fuori dal repository (`rallylab-saved-work-fdfc304.tar.gz`, SHA-256
> `b24bc717f6e8331e78abc3d0a59aca36b6844a2044770cf3a44cebffd0c185b1`,
> manifest per-file e README nell'archivio). L'unico file usato dai test,
> il JSON formazioni recuperate, vive ora in
> `tests/fixtures/formazioni-recuperate.json` (stesso SHA-256
> `3bfc6709…ce13`). `saved-work/` è in `.gitignore`: gli script probe lo
> ricreano solo in locale. Rimozione dallo storico preparata con
> `git filter-repo --path saved-work --invert-paths` in un clone di prova;
> force-push NON eseguito, in attesa di approvazione esplicita di napo
> (cambia gli hash, clone da riallineare).
>
> **26 dicembre 2026 — direzioni reali vs zone schematizzate DVW:**
> `direction` schema `rallylab-direction/2`: `real` conserva la polilinea
> dei punti palla osservati (immagine, proiezione pavimento se affidabile,
> punteggio) nel progetto (`rally_review`, export JSON intero) e nel CSV
> (`direction_real_observed_json` + stato/fonte schematica); `schematic`
> contiene solo zone DataVolley partenza/arrivo proposte o corrette a
> mano, nel DVW solo se confermate (zone ignote mai "confermate" dal solo
> contatto). Conferma/correzione zone e re-enrich non sovrascrivono la
> direzione reale; direzioni legacy piatte migrate da
> `normalizeDirection`. Tabella/freccia 2D etichettano reale vs DVW
> schematizzate. Prova part-02 spike 72,67 s: 39 punti reali conservati,
> zone schematiche ignote (proiezione inaffidabile), DVW senza zone.
> Test touch-direction 6/6, suite JS 192/192. Niente build/tag/release.
>
> **26 dicembre 2026 — voto solo se esito/catena confermata lo sostiene:**
> audit riuso OpenVolleyScout in `docs/OPEN-VOLLEYSCOUT-REUSE.md`:
> vendorizzati parser/serializer/rotation-repair, nessuna inferenza voti
> in OVS; riusate semantica etichette valutazione per skill (attacco `!`
> = muro-rigioco, non difesa), zone e round-trip DVW. Regola napo:
> valutazione proposta solo con esito punto/errore confermato (selettore
> nel passo Controlla, `rally.outcome`) o catena confermata
> (ricezione→alzata→attacco, alzata→attacco, battuta specchio ricezione
> confermata, attacco specchio difesa confermata); gap >1,6 s = probabile
> tocco mancante, voto ignoto con motivo. Caso debole part-02 alzata
> 70,90 s: ora ignota, non più `-`. Direzione attacchi/battute invariata
> (palla osservata, zone ignote se proiezione inaffidabile). Test
> touch-direction 5/5. Niente build/tag/release.
>
> **26 dicembre 2026 — direzione attacchi/battute + valutazioni:**
> `web/touch-direction.mjs`: per serve/spike confermati, freccia da punti
> palla osservati dopo il tocco (stimati solo contesto, mai prova), zone
> partenza/arrivo da proiezione pavimento campo calibrato con guardia
> anti-proiezione assurda (palla in aria: zone ignote, correggibili in
> tabella). Valutazione proposta con evidenza per ogni tocco; conferma/
> correzione in tabella, CSV/DVW (`contactsToDVW`) con voto e zone solo
> se confermati, altrimenti ignoti. Freccia 2D nel wizard e freccia 3D
> aggiunta alla scena esistente senza sostituirla. Prova reale part-02:
> spike 72,67 s, 39 punti osservati, valutazione proposta `!` (difeso a
> 74,00 s), zone ignote per proiezione inaffidabile; battuta controllo
> 65,2 s, 28 osservati. Test touch-direction 4/4, suite JS 190/190.
> Niente build/tag/release.
>
> **26 dicembre 2026 — test completo part-02, 3D esteso + DVW:** scambio
> 60–75 s, RF-DETR 363 proposte persone su 31 fotogrammi, palla 206
> osservati + 31 stimati, 4 proposte contatto. Revisione visiva esplicita
> nel test: 70,50 dig near, 70,90 set near, 72,67 spike far, 74,00 dig
> near; identità/maglie ignote (`$$` in DVW), home/set fixture dichiarati.
> DVW riletta dal parser OpenVolleyScout: 4 azioni, warning solo roster
> assente e valutazione ignota. Il 3D esistente non è sostituito:
> `replay.html?rally=part02-test` aggiunge marcatori/archi stimati alla
> scena pilota (`web/replay-rally-extension.mjs` + esempio JSON).
> Suite JS 186/186, build/check-pages verdi. Niente build/tag/release.
>
> **26 dicembre 2026 — singolo scambio, proposte contatto, CSV:** nel
> passo Controlla si sceglie uno scambio (inizio/fine, max 120 s).
> Automatico: persone RF-DETR ogni 0,5 s nell'intervallo (desktop o web
> locale) + traiettoria palla esistente; proposte da vicinanza
> palla-persona, cambio direzione/velocità e continuità temporale
> (`web/contact-proposals.mjs`). Una proposta richiede palla osservata;
> punti stimati/ponte non sono prova e non creano proposte da soli.
> Conferma umana obbligatoria: tocco, squadra/atleta e azione non sono
> mai confermati automaticamente, identità incerte restano non
> assegnate. Tabella con timestamp cliccabile, squadra, atleta, azione
> proposta/sconosciuta, evidenza e stato; conferma, correzione,
> esclusione e aggiunta manuale salvate in `analysis.rally_review`;
> CSV riusa `toCSV` evidenze esistente. Replay 3D non toccato.
> Verifica reale part-02 60–75 s: persone 61 fotogrammi/704 proposte,
> palla 206 osservati + 31 stimati, 5 momenti proposti
> (64,63/70,50/70,90/72,67/74,00 s), tutti da rivedere e non assegnati;
> battuta/ricezione nel buco palla stimato non proposte, limite onesto.
> Test contact-proposals 4/4, suite JS 185/185, build/check-pages verdi.
> Niente build/tag/release.
>
> **26 dicembre 2026 — Campo sullo stesso fotogramma scelto:** riprodotto
> su part-02 a 16 s confrontando sfondo calibrazione e ingresso rilevatore.
> Lo still scelto (originale o FFmpeg) è ora l'esatto sfondo Campo, disegnato
> con le sue dimensioni naturali, e viene incluso nel fondo mediano passato
> al rilevatore (`background_time`, `detector_input` salvati nella bozza).
> Se manca o è nero: rilievo interrotto, niente “campo rilevato”, geometria
> dichiarata bozza e Conferma campo disabilitata. Nuovo fotogramma invalida
> il rilievo precedente. Test JS 181/181, build/check-pages verdi.
> Niente build/tag/release; clic GUI sul PC di napo da confermare.
>
> **26 dicembre 2026 — isolamento elaborazioni:** job persone e palla
> associati al progetto e al video di partenza (`web/job-isolation.mjs`);
> cambio progetto/video li annulla e invalida, risultati tardivi ignorati
> prima di applicare o salvare. Conversione già isolata con token video.
> `invalidateJobs()` ripristina subito controlli dell'elaborazione
> invalidata (pulsanti utilizzabili, Annulla nascosti, feedback attivo
> rimosso, stato passo resettato); il finally del vecchio job è
> identity-guarded (`createJobUiState`) e non interferisce con un nuovo
> job già avviato. Regressione A/B: avvia su A, apri B prima della fine,
> completa A, B resta invariato, controlli/feedback coerenti.
> Test JS 178/178. Niente build/tag/release.
>
> **26 dicembre 2026 — desktop senza copia video intera:** napo ha
> chiesto di evitare la copia H.264 completa (spazio su disco; sul web
> lo stesso file si vede). Ora desktop prova prima l'originale diretto
> via asset protocol; se WebKitGTK lo dà nero o in errore, anteprima a
> fotogrammi FFmpeg su richiesta (`pick_video_source`,
> `extract_video_frames`): singoli JPEG 1280 px per scrub/foto, batch
> 320 px per miniature e fondo mediano, play dichiarato a still circa
> 4 fps. Cache `frame-cache/` dichiarata in UI con byte/file, tetto
> rigido 64 MiB con prune oldest-first, pulsante cancella cache che
> rimuove anche le vecchie copie intere `video-cache/` di versioni
> precedenti. Nessun transcode intero nel codice; persone/palla leggono
> sempre il file originale ricordato. Limite onesto: anteprima stills
> non è riproduzione fluida; clic GUI sul PC di napo da confermare.
> Niente build/tag/release; prova con `npm run desktop:dev`.
>
> **26 dicembre 2026 — desktop: niente dialoghi FFmpeg a sorpresa:**
> napo caricava il file, diventava nero, compariva veloce una finestra
> FFmpeg incomprensibile e annullando sparivano i fotogrammi. Causa: il
> file scelto via HTML non lascia il percorso nativo, quindi il proxy
> automatico riapriva la scelta file e l'annulla lasciava il video nero
> con proposte cancellate. Ora su desktop la scelta video è un unico
> dialogo atteso, spiegato prima nella barra del wizard; il percorso
> viene ricordato e proxy/persona/palla lo riusano senza secondo
> dialogo. Proxy FFmpeg con progresso nella barra e annulla che conserva
> video, fotogrammi e proposte; recupero automatico solo dal percorso
> ricordato, altrimenti stato spiegato e pulsante esplicito. Test JS
> 171/171, cargo test --locked src-tauri 2/2. Niente build/tag/release;
> prova GUI sul PC di napo da confermare.
>
> **25 dicembre 2026 — ETA palla, wizard alleggerito, clessidra, pausa/ripresa:**
> barra palla con stima tempo rimanente onesta da fotogrammi/s misurati
> (null finché non c'è misura sufficiente: "stima tempo in corso"),
> dettaglio in una riga. Informazioni secondarie dei passi in
> `<details>` chiusi; etichette grezze R/T nascoste di default (restano
> selezionata e identità confermate, toggle "Mostra etichette").
> Clessidra SVG animata solo mentre un job gira, ferma con
> `prefers-reduced-motion`, nessuna GIF. Pausa calcolo palla: blocchi
> completati e punti salvati in `analysis.ball_progress`/`analysis.ball`;
> "Riprendi traiettorie" salta i blocchi fatti, "Ricomincia da zero"
> esplicito; entrando nel passo con lavoro in pausa non riparte da solo.
> Test JS 170/170. Niente build/tag/release.
>
> **25 dicembre 2026 — rete facoltativa, spenta di default (decisione
> napo):** niente rilevamento/disegno rete automatico; toggle esplicito
> nel passo Campo per attivarla. Campo, Persona e Palla funzionano
> senza; ponti balistici senza vincolo rete, dichiarato in UI.
> Calibrazione confermata salva `net_enabled` e, se spenta, `net: null`.
>
> **25 dicembre 2026 — RF web e Persona automatica:** corretto il
> riferimento temporale mancante nei risultati browser RF-DETR e
> VballNet, che a 120 s venivano scartati al 98%; regressioni offset
> 0 e 132. Entrando in Persona senza persone nel fotogramma, RF-DETR
> parte automaticamente con feedback esplicito; il pulsante resta per
> rigenerare. Niente build/tag/release.
>
> **25 dicembre 2026 — modelli anche sul web locale:** napo ha chiesto
> perché le traiettorie palla non girassero sul web se gira in locale.
> Ora RF-DETR e VballNet girano anche nel browser con ONNX Runtime Web
> 1.22.0 WASM su CPU in un worker (`web/browser-models.mjs`,
> `web/browser-models-worker.mjs`, contratti in `web/browser-ball.mjs`):
> nessun server, video mai caricato; modello scaricato al primo uso,
> SHA-256 verificata, Cache Storage; feedback barra con fotogrammi e
> segmenti, annullamento. Decodifica/filtro/ponti e soglie mirror del
> motore Rust. Prova reale ORT Web WASM su part-02 (CPU condivisa,
> 1 thread): palla 60–70 s 95 osservati + 75 stimati (54 ponti) in
> 27,3 s; RF-DETR a 65 s 12 proposte in 3,5 s inclusa creazione
> sessione. Limiti: runtime WASM caricato da CDN jsDelivr pinnata,
> fotogrammi campionati a 30 fps via seek del browser, più lento del
> desktop; clic GUI sul PC di napo da verificare. Niente build/tag/release.
>
> **Uso corrente (napo, 25 dicembre 2026):** niente build finché non ha
> qualcosa che gli piace; si usa `npm run desktop:dev` da main.
>
> **25 dicembre 2026 — niente righe prolungate:** nel passo Campo si
> disegnano solo segmenti reali, clippati al fotogramma e ai pali:
> nastro fra le maniglie R, fondo telo entro la stessa campata,
> centrale tratteggiata fra le laterali, 3 m arancioni, laterali/fondi
> verdi fra gli angoli 1–4, antenne rosse. Legenda minima nel pannello.
> Rete a confidenza molto bassa (es. copertura 31%) è dichiarata
> debole e da verificare, mai presentata come buona.
>
> **25 dicembre 2026 — rete rilevata, non allineata a mano:** il passo
> Campo rileva il rettangolo della rete sul fondo mediano
> (`detectNet` in `web/court-proposal.mjs`): nastro all'altezza
> confermata, fondo telo 1,00 m sotto (tolleranza 3 cm), scala
> verticale prospettica diversa ai due pali, prior dalla geometria
> del campo contro righe di parete/pavimento. Feedback con confidenza
> e copertura nastro; maniglie R trascinabili con zoom, fondo telo
> solidale. Verificato su part-02 (copertura 69%) e nuova palestra
> (86%), confidenza media in entrambe: proposta da correggere, non
> calibrazione silenziosa.
>
> **25 dicembre 2026 — nastro rete disegnato, stato palla persistente:**
> nel passo Campo la linea rosa in alto è il nastro all'altezza
> confermata, con pali, rete e antenne, etichetta con il valore; serve
> per ponti palla, possibile tocco nastro e altezze stimate, scala
> verticale stimata dalla larghezza centrale (riferimento da controllare
> sul nastro vero, non misura calibrata). Passo Palla: feedback
> immediato al click, stato persistente separato dal testo per-fotogramma
> (che lo sovrascriveva), pulsante "✓ Traiettorie pronte — rigenera" e
> riepilogo segmenti/punti con dove vederle.
>
> **25 dicembre 2026 — palla automatica, niente silenzio:** entrando nel
> passo Palla su desktop, VballNet genera da solo tutte le traiettorie
> dell'intero video (blocchi sequenziali da 240 s, punti uniti sullo
> stesso orologio progetto; annullare conserva i blocchi completati come
> parziali dichiarati). Niente intervallo da scegliere. La barra dice
> sempre se sta calcolando oppure no e perché (web, attesa video,
> altra elaborazione, già complete), con fotogrammi, blocco e segmenti
> trovati finora. Il percorso nativo del video già scelto viene
> ricordato e riusato solo per stesso nome+dimensione: persona/palla non
> riaprono la finestra di selezione che sembrava piantare il desktop.
>
> **25 dicembre 2026 — video non riproducibile in WebView:** part-02 è
> H.264 High valido ma la WebKitGTK di napo non lo decodifica (metadati
> ok, fotogrammi neri, proposte nere punteggio 14). Ora su desktop il
> proxy FFmpeg H.264 baseline parte automaticamente all'errore o a
> miniature nere, con barra feedback (riselezione stesso file nella
> finestra nativa: il browser nasconde il percorso); scansione
> fotogrammi solo su video decodificato, miniature nere mai proposte né
> 100%. Pulsante “Apri con FFmpeg” resta come riprova visibile. Cache
> app-data `video-cache/`, originale intatto.
>
> **25 dicembre 2026 — desktop:dev su clone pulito:** Tauri valida le
> risorse bundle anche in dev e lo staging ORT è gitignored, quindi
> `desktop:dev` falliva con `resources/ort/ThirdPartyNotices.txt doesn't
> exist`. Correzione: `beforeDevCommand` Linux esegue prima
> `prepare-ort` (download solo la prima volta, fast path con SHA in
> cache), poi il dev server; bundle invariato.
>
> **25 dicembre 2026 — Fotogramma con barra e proposte:**
> barra di navigazione sotto il video (play/pausa, ±10 s, fotogramma
> precedente/successivo, scrub con marcatori, tempo/durata). Al passo
> Fotogramma, per video di almeno 8 s, scansione automatica annullabile dei
> primi 120 s: massimo 61 miniature 160x90 su CPU, nessun modello.
> Criteri dichiarati e mostrati per proposta: campo visibile, nitidezza,
> poche occlusioni/atlete sparse rispetto al fondo mediano, rete/pali,
> luminosità. Cinque miniature cliccabili con tempo, punteggio e criteri;
> scelta sempre dell'utente, barra libera. Feedback con la barra unica.
> Prova reale part-02 primi 120 s: proposte 0:04, 0:40, 1:12, 1:24, 1:54,
> punteggi circa 76/100; anteprima composta, non screenshot app.
>
> **25 dicembre 2026 — avanzamento automatico wizard:** scelta/apertura di
> un video utilizzabile completa il passo Video e passa da sola a
> Fotogramma; lavoro ripristinato conserva il passo salvato e, se era
> fermo su Video, avanza a Fotogramma quando il file corrisponde. Audit
> altri passaggi: Fotogramma→Campo, conferma Campo→Persona,
> Identità→Mappa e posizione/non-giocatore→Persona già avanzano;
> generazione RF-DETR resta in Persona per controllo/esclusione e
> VballNet resta in Palla per ispezionare osservato/stimato, poi
> “Continua”. Conferme esplicite Campo e Identità invariate.
>
> **25 dicembre 2026 — installer Linux e prova ambiente pulito CPU:** audit confermato, ORT e
> FFmpeg non erano dichiarati e l’eseguibile richiedeva
> `libonnxruntime.so.1` di sistema. Correzione: `ort` in `load-dynamic`,
> libreria ufficiale ONNX Runtime 1.22.0 scaricata da
> `scripts/prepare-ort.mjs` con SHA-256 dell’archivio fissato e
> impacchettata come risorsa (`src-tauri/tauri.linux.conf.json`, gitignored
> lo staging); app la carica all’avvio e scarica i modelli in background al
> primo avvio; `.deb` dipende da `ffmpeg`; `src-tauri/Cargo.lock`
> rigenerato (era rimasto indietro, `--locked` falliva); modalità
> `--smoke-test VIDEO OUT.json`. Prova: `.deb` 0.5.0 amd64 72,55 MiB
> estratto in root pulita, HOME vuota, solo CPU condivisa (~1,5 core, 2
> thread): download modelli SHA ok, RF-DETR part-02 65–67 s proposte
> 12/11/9, VballNet 60–70 s 100 osservati + 73 stimati (54 ponti) su 300,
> 22,1 s totali primo avvio, 6,2 s con cache; GUI vera avviata sotto Xvfb
> (screenshot). Non certifica: installazione apt su macchina reale,
> AppImage, Windows/macOS.
>
> **25 dicembre 2026 — feedback modelli nel wizard:** una sola barra incrementale accessibile, spostata
> nel passo corrente, per download modelli (preparazione, MB/%, verifica
> SHA-256, cache), rilievo campo (campionamento, fondo mediano, adattamento
> 18x9, proposta da correggere), RF-DETR persone, VballNet palla
> (decodifica/inferenza, filtro e ponti) e YOLO legacy. Stati fatto, errore
> e annullato distinti; Annulla quando annullabile; annunci live solo a
> cambi fase/traguardi; UI non bloccata. Eventi motore con `stage` esplicito
> in `models.rs`, `ort_models.rs` e YOLO `lib.rs`; formattazione/controller
> in `web/job-feedback.mjs`, test `tests/job-feedback.test.mjs`.
>
> **25 dicembre 2026 — wizard pulito (locale, in attesa approvazione diff
> prima del push; separato dal lavoro installer in corso):** ingresso
> `index.html` con una azione principale e demo 3D in alto, vecchia
> preparazione in `prepare.html` sotto Avanzate. Sette passi visibili
> Video, Fotogramma, Campo, Persona, Palla, Identità, Controlla; controlli
> solo del passo corrente, modelli/formazioni/strumenti in Avanzate chiuse.
> Passo Campo: proposta rilevata dal fondo mediano campionato dal video
> (`web/court-proposal.mjs`, template rigido 18x9, trasversali 0/6/9/12/18,
> bordi orientati), angoli e pali derivati correggibili con zoom/pan,
> opacità 75%, altezza rete da confermare, ripristina proposta. Mai quattro
> angoli da segnare da zero e mai calibrazione silenziosa: su part-02 la
> proposta è riconoscibile ma imprecisa, confidenza dichiarata bassa.
>
> **25 dicembre 2026 — tempi progetto/file e VballNet a blocchi (locale,
> in attesa approvazione diff prima del push):** i comandi in-app RF-DETR e
> VballNet ricevono tempi progetto e `projectOffsetSeconds` esplicito
> (demo inclusa 132 s, file personale 0 s); il motore decodifica a tempo
> file (`progetto - offset`) e rimappa ogni risultato a tempo progetto,
> con metadati `time_reference` verificati dalla UI. Regressioni offset 0
> e 132: il fotogramma richiesto riceve risultati del medesimo istante.
> VballNet elabora in streaming a blocchi di 9 fotogrammi con memoria
> limitata a una finestra del modello, stessa sequenza/soglie, coda finale
> corta e fine video gestite, annullamento verificato. Modelli e soglie
> invariati.
>
> **25 dicembre 2026 — manifest multimodello corretto (locale, in attesa di
> approvazione diff prima del push):** contratti espliciti distinti
> `yolo-detect`, `rf-detr`, `vballnet-grid` in `models/manifest.json`; niente
> campi YOLO inventati per RF-DETR/VballNet. Il loader Rust valida checksum e
> contratto tensoriale di ogni voce e rifiuta per contratto i modelli non
> YOLO nel motore YOLO; manifest legacy senza campo `contract` restano
> YOLO-only. Regressione Rust+JS sul manifest distribuito completo,
> `npm run engine:smoke` ripristinato (inferenza reale YOLO incluso sulla clip
> inclusa: 6 frame, 45 rilevamenti). Stato componenti in README: wizard e
> YOLO integrati nell'app; `person-rfdetr`, `ball-grid` e adattatore sono
> strumenti CLI con import JSON nel wizard; autocalibrazione/ReID/azioni/3D
> automatico restano sperimentali o non integrati. Packaging ONNX Runtime e
> modelli RF-DETR/VballNet ancora da decidere.

> **24 dicembre 2026 — nuovo incremento video e tracking:** ripartire da
> `saved-work/2026-12-24-tracking/RIPRESA.md` (archivio esterno, vedi nota 26 dicembre).
> Video principale, etichette compatte nascondibili, tracker IoU già esistente
> collegato al nuovo workflow, coda conflitti/perse/ambigue prima delle proposte.
> Clip: sei frame analizzati, cinque proposte #22; nessuna conferma automatica.
> Conservati recupero formazioni, T4/#22 e conflitto #24/#22 aperto. Modello invariato.
> Prova visiva ancora bloccata dal browser CUA; verifiche DOM e HTTP disponibili.

> **24 dicembre 2026 — ripresa verificata:** import/ripristino/export esatti del
> JSON persistente; rapporto in `saved-work/2026-12-23-formazioni/verifica-ripresa-2026-12-24.json` (archivio esterno).
> Prova visiva ancora bloccata dall'accesso browser CUA. Nessuna correzione alle
> identità: T4/#22 resta confermata e il conflitto con #24 resta aperto.

> **Ripresa più recente — 23 dicembre 2026:** leggere prima
> `saved-work/2026-12-23-formazioni/RIPRESA.md` (archivio esterno, vedi nota 26 dicembre).
> Ripartire dal JSON recuperato, ora `tests/fixtures/formazioni-recuperate.json`. T4 → #22 resta confermata;
> conflitto con il vecchio #24 aperto, nessuna vecchia associazione importata.
> Dati e rapporti copiati da /tmp nel progetto e verificati con SHA-256.

# RallyLab · handoff · 21 dicembre 2026

> **25 dicembre 2026 — download modelli con proxy di sistema (locale, in
> attesa approvazione diff prima del push):** `fetch_https` onora
> HTTPS_PROXY/https_proxy, HTTP_PROXY/http_proxy, ALL_PROXY/all_proxy e
> bypass NO_PROXY/no_proxy; certificati verificati con lo store di
> piattaforma; errore dichiara la rotta (proxy o diretta) senza credenziali.
> ureq aggiornato a 3: la 2.x rompeva il CONNECT con proxy autenticato.
> Separato in questo diff: fix `run_window` per video sotto SEQ.
> Main resta b7b4bbe finché napo non approva.

> **25 dicembre 2026 — modelli al primo avvio e inferenza in-app (locale,
> in attesa approvazione diff/anteprima prima del push):** all'avvio desktop
> RF-DETR/VballNet mancanti o invalidi si scaricano con progresso, verifica
> SHA-256 e cache app-data; cache valida = nessun download; offline/checksum
> errato = errore chiaro, app apribile, riprova o file locale. Comandi Tauri
> `ensure_models`, `install_model_file`, `run_person_proposals`,
> `run_ball_trajectory` con progresso e annulla; risultati diretti nel wizard
> Persona/palla, JSON solo percorso avanzato. FFmpeg esterno rilevato;
> packaging libreria nativa ONNX Runtime per piattaforma ancora da verificare
> nelle build release. Main resta 57f6236 finché napo non approva.
>

## Mappa ampia e persona bloccata nella conferma posizione — 22 dicembre 2026

Su richiesta dell’utente, il passo Mappa ora divide lo spazio desktop a metà:
foto a sinistra come riferimento, mappa a destra a tutta altezza disponibile.
La foto mostra solo l’overlay della persona selezionata e i suoi clic non cambiano
più né persona né punto. Zoom/pan della foto restano comandi di sola vista;
il punto si corregge sulla mappa e la croce proiettata continua a corrispondere.

La mappa usa la dimensione effettiva del suo contenitore, osservata con ResizeObserver.
Zoom 1–6× con +/− o rotellina ancorata al cursore; trascinamento per pan, ◎ per
inquadrare il pallino, ⌂/0 per tutto il campo. Le frecce spostano il pallino di 5 cm.
Il pan non genera un clic di posizionamento. La trasformazione inversa include
zoom, pan e dimensione del canvas, senza cambiare la calibrazione. La vista mappa
è salvata in `workflow.mapView`, con tempo e persona, distinta da `workflow.camera`.
Import e ripristino conservano vista e bozza. Foto, identità e dati originali restano
invariati durante la navigazione della mappa. Le istruzioni e la checklist riflettono
il nuovo blocco della foto, sostituendo la precedente modifica dei piedi con clic.

Verifiche finali riuscite: **92 test**, build e controllo Pages (**45 risorse,
23 moduli, 7 video, 3 JSON**). Nessun commit, push o deploy eseguito.

Due test UI aggiunti per blocco selezione/foto, zoom/pan senza modifiche ai dati,
click e proiezione a coordinate note, protezione seek, rotellina ancorata, frecce,
centratura/reset, export/import e ripristino. Il browser CUA continua a restituire
«browser access host is unavailable»: nessuna verifica visiva dichiarata.
Le sezioni successive sono storiche.


## Overlay del fotogramma e proseguimento dopo le associazioni — 21 dicembre 2026

L’utente chiede di vedere persone selezionabili in overlay sul fotogramma e come
proseguire dopo aver associato i giocatori. Il nuovo percorso nascondeva l’overlay
nella scelta del fotogramma e non esponeva un controllo finale.

Aggiunto canvas trasparente sul video in pausa: mostra riquadri/punti e etichette
ID o squadra/maglia dei dati allo stesso tempo. Non propone box di altri istanti;
nessuna analisi viene inventata per i video personali privi di rilevamenti.
La selezione delle persone dopo la conferma campo mostra gli stessi dati con
etichette leggibili, mantenendo zoom e pan.

Nuovo pulsante **Controlla sequenza** nella scelta persone e fase `review`, settima
nel percorso. Elenco cronologico dei fotogrammi del lavoro, foto e mappa, frecce,
conteggi per persone controllate/escluse/da controllare. Correggi fotogramma,
selezione diretta per correggere, aggiunta fotogramma ed export. La fase e il tempo
si ripristinano. Le posizioni con calibrazione cambiata e le proposte non contano
come confermate; i conteggi non dichiarano completezza dei dodici giocatori.

**Limite spiegato all’utente e nella vista:** il controllo rivede le annotazioni
sulle foto scelte; l’estensione automatica delle identità al resto del video non
è ancora collegata al nuovo percorso. Il browser non esegue inferenza su un nuovo
video. È stata chiesta facoltativamente la provenienza del video, ancora senza
risposta durante il lavoro. Nessun modello o algoritmo automatico aggiunto.

Verifiche finali riuscite: **90 test**, build e controllo Pages (**45 risorse,
23 moduli, 7 video, 3 JSON**). Nessun commit, push o deploy eseguito.

Quattro test nuovi: preview senza mutazioni o box stantii, conteggi e invalidazione,
overlay DOM con protezione seek/play e punti manuali, controllo finale con
navigazione/correzione/export/ripristino. Test DOM, non collaudo visivo: host CUA
ancora indisponibile. Le sezioni sotto sono storiche.


## Escludere una persona che non gioca — 21 dicembre 2026

Aggiunto **Non è un giocatore** al passo identità del nuovo workflow. Registra
`non_player: true`, rimuove l'associazione locale e l'eventuale posizione e torna
alla scelta delle persone senza chiedere maglia o mappa. Il rilevamento originale
resta intatto. Il riquadro è grigio tratteggiato, l'elenco riporta «Non giocatore»;
la persona resta riselezionabile per correggere la classificazione. Esclusa dalla
mappa e dal conteggio dei possibili giocatori. Se aveva un'identità confermata,
serve la casella esplicita di correzione già presente. Export e ripristino
conservano la scelta; Annulla ripristina lo stato precedente.
Due test aggiunti: conservazione dati e riclassificazione nel dominio, percorso
UI con esclusione, annullamento, export, ripristino e correzione protetta.


## Nuovo percorso implementato — 21 dicembre 2026

L'utente ha autorizzato la riscrittura con «sviluppa allora», sulla sequenza:
video → fotogramma → calibrazione → persona → identità → mappa.
La pagina principale `web/tracking.html` ora monta un solo controller, nei nuovi
`tracking-workflow-ui.mjs`, `tracking-workflow.mjs` e `tracking-workflow.css`.
La versione precedente resta in `tracking-legacy.html`, collegata dagli strumenti
tecnici. I test precedenti usano quella pagina; nessun test storico è stato rimosso.

Calibrazione a tutta finestra, zoom/pan, selezione nella foto o sulla mappa,
ingrandimento della persona, Squadra A/B rinominabili, maglia e libero facoltativo,
conferma separata della posizione. Foto e mappa condividono il punto a terra
tramite proiezione e inversa. Un altro fotogramma richiede conferma del campo;
le calibrazioni cambiate invalidano la conferma delle precedenti posizioni.
Un video personale funziona manualmente senza inferenza e senza inventare box.

Le nuove annotazioni sono additive in `review_wizard.workflow`; originali,
identità storiche, osservazioni e provenienza sono preservati. Nuova chiave locale
`rallylab-tracking-workflow-v1`, recupero del vecchio wizard, archivio del lavoro
precedente, errori quota visibili, export/import e riapertura del file personale.
Annulla conserva 20 modifiche nella pagina aperta. Modello, Rust e dataset immutati.

Backup prima della riscrittura: `/tmp/rallylab-before-workflow-yg_6u4gv/`.
Le modifiche preesistenti nel branch sono state conservate. Nessun commit, push
o deploy eseguito. Server locale: `http://127.0.0.1:1420/tracking.html`.

Verifiche finali: **84 test passati** (12 nuovi), `npm run build` e
`npm run check:pages` riusciti: **45 risorse, 23 moduli, 7 video, 3 JSON**.
Test nuovi: percorso DOM completo, video manuale, geometria inversa, zoom/pan,
seek, conflitti, quota, export/import, ripristino e compatibilità storica.
L'host CUA non è disponibile: collaudo visivo non eseguito. Checklist aggiornata
in `docs/BROWSER-VALIDATION.md`. Architettura in `docs/TRACKING-REDESIGN.md`.

Le sezioni successive descrivono gli incrementi storici e non la pagina corrente.


## Ripensamento complessivo richiesto dall’utente — 21 dicembre 2026

L’utente considera ancora inadeguato il percorso e chiede di rifare il tracking
in modo ragionato e passo passo. Interrotti gli aggiustamenti locali ai pulsanti.
Ispezionati i percorsi sovrapposti della pagina e i quattro moduli che gestiscono
selezione, fotogramma e rendering. Preparata `docs/TRACKING-REDESIGN.md` come
proposta da discutere prima di riscrivere il runtime.

La proposta distingue cinque attività: aprire lo scambio, sistemare il campo,
riconoscere le persone, controllare il tracking, salvare/riprendere. Mantiene le
preferenze espresse: calibrazione dedicata a tutta finestra con zoom/pan,
Squadre A/B rinominabili, maglie inserite sulle persone visibili, nessuna
formazione o sostituzione del libero dedotta. Chiede una navigazione unica e
una verifica del percorso completo su un caso reale. Nessuna riscrittura del
codice è stata eseguita in questo passaggio; le modifiche locali precedenti
restano presenti. Non presentare il rifacimento come già realizzato.

## Calibrazione a tutta finestra e due accessi contestuali — 21 dicembre 2026

Ultime correzioni dell’utente: pulsante a destra di “Fotogramma di riferimento”
e pulsante al posto del messaggio “Campo da posizionare” nella pianta vuota.
Entrambi si chiamano “Posiziona il campo” e condividono la stessa azione.
Rimosso il comando dalla riga generale dei metadati sopra il wizard.
Il contenitore della pianta vuota ora permette di cliccare il pulsante;
non è più un testo con pointer-events disabilitati.

La calibrazione è ora una modalità dedicata che occupa tutto il viewport,
attivata da `data-calibrating=true` su reviewWizard. Vengono nascosti navigazione
generale, intestazioni del wizard, pianta, schede squadra e strumenti secondari.
Rimangono titolo, foto originale con zoom/pan/angoli e barra in basso con stato,
Conferma campo e Annulla modifiche. Non viene creato un dialog o una copia del
video; il canvas esistente si adatta alla finestra e conserva la geometria.
È il viewport della pagina, senza invocare la Fullscreen API del browser.

Annulla, Esc e conferma ripristinano la schermata normale e il fuoco torna al
pulsante sulla foto. Se il video non è ancora pronto, la bozza resta conservata
ma non blocca a tutto schermo la selezione del video. La matrice resta invariata
fino alla conferma esplicita, come nel precedente incremento.

Verifica: 72 test Node, build e check Pages (41 risorse, 21 moduli, 7 video,
3 JSON). Il nuovo test copre ingresso da entrambi i pulsanti, modalità a tutto
viewport, uscita con Esc/conferma e dati conservati. Verificati staticamente
HTML, unicità degli ID, posizione dei due pulsanti e sintassi CSS. HTTP locale
su 127.0.0.1:1420 restituisce già il nuovo markup. CUA ritentato, host ancora
indisponibile: non attestata la resa visiva o il layout in un browser reale.

Modifiche locali sul branch review/athlete-wizard; nessun commit o pubblicazione.

## Comando del campo sempre sopra la foto — 21 dicembre 2026

L’utente non trovava il comando: era piccolo, in fondo al pannello della pianta,
e compariva solo nella fase iniziale. Spostato nella riga sopra lo spazio di
lavoro, fuori da tutti i pannelli del wizard, come pulsante principale verde
“Posiziona campo sulla foto”. Etichetta stabile anche con campo già confermato.
Visibile in ogni fase dopo aver aperto il lavoro; un clic da riconoscimento,
eccezioni o riepilogo apre direttamente foto e campo da sistemare. Se manca il
fotogramma corrispondente resta visibile ma disabilitato con spiegazione.
Un secondo clic durante il posizionamento non azzera gli angoli già modificati.

Aggiunto test sui tre accessi da altre fasi, visualizzazione della foto, mancata
modifica dei dati e stato durante il seek. Verifica statica di unicità del
pulsante e posizione fuori dai pannelli. 71 test Node e build passati.
Il server reale esterno alla sandbox su `http://127.0.0.1:1420/tracking.html`
risponde con il nuovo pulsante e stato nel markup: verificato tramite HTTP,
non mediante browser. CUA continua a restituire host indisponibile.

Chiesto all’utente se usa localhost/127.0.0.1, GitHub Pages o desktop: nessuna
risposta ancora ricevuta durante l’incremento. Nessuna pubblicazione effettuata;
GitHub Pages e installer precedenti non ricevono automaticamente queste modifiche.

## Campo sovrapposto trascinabile e nomi Squadra A/B — 21 dicembre 2026

Sostituita la precedente sequenza di quattro clic, giudicata poco chiara, con
un campo già disegnato sulla foto. “Allinea campo alla foto” apre una bozza con
quattro angoli trascinabili, perimetro chiuso, rete e linee dei tre metri. Le
linee interne sono proiettate via omografia dalle distanze 6/9/12 m del campo,
non interpolate linearmente nell’immagine. All’avvio si mostra tutta la foto;
poi zoom, rotellina, frecce, pan e trascinamento continuano a funzionare. I quattro
controlli DOM seguono la stessa trasformazione dell’immagine e ammettono frecce
da tastiera (Maiusc: 10 px). Gestita la cancellazione di un trascinamento.

La bozza è nel cursore `courtPlacement` e si ripristina localmente. Non modifica
la matrice del campo, le associazioni o lo storico delle correzioni finché non
si preme “Conferma campo”. Una geometria incrociata o degenere disabilita la
conferma e lascia gli angoli correggibili. Annulla, cambio fotogramma o uscita
dalla fase nascondono i comandi e non sovrascrivono la calibrazione precedente.
La conferma crea una sola correzione annullabile. Rimossa la frase fuorviante
“Il campo è pronto” quando mancava ancora la calibrazione.

Le schede ora si chiamano “Squadra A” e “Squadra B”. Ogni scheda permette di
modificare il nome e salvarlo in `review_wizard.team_names`; i nomi sono mostrati
anche nelle scelte e nei riepiloghi del wizard. Sono etichette: gli ID interni
near/far, maglie, riferimenti e associazioni non vengono rinominati. La posizione
vicina/lontana o sinistra/destra rimane una descrizione secondaria del campo.
Testati nomi distinti, cambio fotogramma, export/import e riapertura locale.

Verifica: 70 test Node passati, compresi proiezione delle tre linee, bozza senza
commit, trascinamento e tastiera sotto zoom/pan, conferma esplicita, annullamento,
ripresa della bozza e nomi squadra. Build passata; sintassi HTML/CSS e struttura
dei controlli verificate staticamente. Check Pages: stessi 41 asset e 21 moduli.
CUA ritentato, ancora inventario vuoto e “The browser access host is unavailable”:
nessuna prova visiva attestata. Il test geometrico/DOM non equivale al browser.

Backup prima dell’incremento in `/tmp/rallylab-before-field-overlay-ymqeu492/`.
Nessun modello, dato demo, training o servizio cloud modificato. Modifiche locali
sul branch `review/athlete-wizard`, senza commit né pubblicazione.

## Foto, due schede squadra e maglie sulla pianta — 21 dicembre 2026

Sostituita la compilazione della formazione nella fase iniziale con “Riconosci
le maglie sul campo”: foto a sinistra, selettore dei fotogrammi e frecce sotto,
metà campo dall’alto a destra. Due schede squadra: vicina/lontana per asse del
campo prevalentemente verticale, sinistra/destra per ripresa laterale. Il criterio
usa i centri proiettati delle metà campo e le dimensioni dell’immagine; è
un’euristica di orientamento. Il comando Scambia le due metà corregge la
corrispondenza senza rinominare identità salvate.

Nessuna posizione inventata per riempire il campo: servono la calibrazione già
presente o quattro clic sugli angoli della foto, in ordine perimetrale. La vista
si porta temporaneamente a tutto campo durante questa operazione; rifiutati
punti incrociati e matrici singolari. Posizione stimata dal centro inferiore del
riquadro, con area esterna per servizio/difesa; proiezioni troppo esterne vengono
segnalate, non spostate dentro il campo. La metà di campo filtra i pallini, ma
non conferma l’identità della squadra. Calibrazione da rivedere se cambia la camera.

Clic su un pallino → stessa persona evidenziata/ingrandita nella foto → numero
di maglia, ruolo facoltativo. Conferme piene, proposte tratteggiate. Si riusa
l’identità esistente per squadra/maglia, preservando gli ID, oppure si aggiunge
un record `identity_basis: visible_jersey`, `rotation_slot: null`,
`starter_jersey: null`, `role: unknown|libero|player`. Le dodici identità storiche
rimangono intatte e non vengono mostrate come caselle da riempire nella pianta.
Nessun ruolo o cambio del libero dedotto. Il nuovo percorso non impone la
precedente domanda sul libero; i vecchi export continuano a riprendere il loro
cursore. La nuova maglia resta disponibile nel passaggio guidato successivo.

Esteso il validatore per questi record, con controllo duplicati e transazione
atomica nell’assegnazione; preservate le conferme precedenti e bloccate due
persone con la stessa maglia nella stessa squadra/fotogramma. Aggiornati i
vecchi strumenti di formazione per conservare i record osservati senza
attribuire loro una posizione iniziale. I riferimenti di valutazione restano
separati, con le dodici identità storiche: nessuna nuova ground truth generata.
Export, reimport, salvataggio locale e annullamento conservano anche calibrazione,
maglie nuove, ruoli e selezione. I vecchi lettori che richiedono esattamente
12 record non supportano questa estensione; nessuna migrazione distruttiva.

Backup prima dell’incremento: `/tmp/rallylab-before-court-i_kzs3ve/`, con diff e
copia di tutti i nuovi file precedenti. Nuovi moduli `court-setup.mjs` e
`court-setup-ui.mjs`; nessun pacchetto aggiunto, modello o dato demo modificato.
Verifiche: 65 test Node passati, build e check Pages (41 risorse, 21 moduli, 7 video,
3 JSON). HTML parsato senza errori, ID unici e collegamenti tab verificati;
CSS controllato staticamente. Test su proiezione, due orientamenti, cambio
fotogramma, selezione, ruolo libero senza titolare inventata, duplicati,
conservazione dei dati originali, annullamento, export/import e riapertura locale.
Il JSON reale opzionale non era disponibile: usato lo scenario riproducibile.

Prova visiva ancora bloccata: CUA ritentato, inventario vuoto e `The browser
access host is unavailable`. Non attestati layout o interazione browser reale.
Nessun commit o pubblicazione; branch sempre `review/athlete-wizard`.

## Distinzione tra percorso di rotazione e posizione nella foto — 21 dicembre 2026

Correzione richiesta dall’utente: lo schieramento reale varia con la situazione;
il percorso dei posti di una singola atleta è 1 → 6 → 5 → 4 → 3 → 2 → 1.
Verificata la regola FIVB 7.6.2 (2025–2028): alla conquista del servizio chi era
in 2 passa in 1 a battere, chi era in 1 passa in 6. Il percorso individuale e
la successione delle battitrici vanno distinti.

Il wizard chiamava erroneamente `ROTATION_ORDER` l’ordine grafico di un campo
4–3–2 / 5–6–1. Ora `COURT_LAYOUT` indica quella disposizione, mentre
`ROTATION_ORDER` è 1,6,5,4,3,2. Nel wizard formazione e scelte sono schede neutre
ordinate lungo il percorso, senza rete o falsa rappresentazione dello schieramento
nel fotogramma. Il posto è esplicitamente iniziale. La foto aiuta a leggere le
maglie, non a ricostruire una rotazione sconosciuta; le istruzioni consentono di
lasciare i numeri ignoti. Aggiornate anche le spiegazioni nella preparazione e
negli strumenti avanzati. Nessuna riassegnazione di ID, maglie o associazioni
salvate: le schede trovano sempre l’atleta tramite `rotation_slot`.

Ispezionato `proposeTracking`: usa continuità IoU, assenza di ambiguità e, se
presente, calibrazione/distanza; non usa zone di rotazione per identificare
l’atleta. Algoritmo invariato. Aggiunto un test che modifica tutti gli slot di
rotazione e inverte elenco atlete e rilevamenti: associazioni proposte identiche.
Verificato anche l’ordine delle schede nel DOM. Suite: 57 test Node passati.
Build passata; prova visiva ancora aperta per indisponibilità CUA. Modifiche locali.

Fonte consultata: https://www.fivb.com/wp-content/uploads/2025/01/FIVB-Volleyball_Rules2025_2028-EN.pdf

## Foto accanto alla formazione iniziale — 21 dicembre 2026

Anche “Prepara la formazione iniziale” mostra ora il fotogramma reale del video
aperto, affiancato alle due formazioni sul desktop. Il ritaglio individuale e la
scelta della persona sono nascosti in questa fase. La foto parte dall’intero
campo, senza evidenziare una persona precedente; si può ingrandire e spostare
con la barra minima. Questa vista ha una camera separata (`lineupPreview`),
conservata tornando alla formazione e senza alterare lo zoom della revisione.
Su schermi stretti la foto precede i campi e resta ancorata durante la compilazione.
Il messaggio sotto la foto indica se manca il video corrispondente o si attende
il seek. Nessuna deduzione automatica delle maglie o delle posizioni di gioco.

56 test Node passati, compresa foto effettiva nella fase iniziale, nessuna
modifica ai dati tramite zoom, ritorno alla formazione e camere indipendenti.
Build passata; sintassi HTML e CSS verificate staticamente. Il check Pages è
passato nell’incremento precedente (stessi 39 asset). La prova visiva resta
aperta per l’indisponibilità CUA già registrata. Modifiche sempre locali.

## Schermata compatta, foto già ingrandita e comandi minimi — 21 dicembre 2026

Richiesta: ridurre gli scroll del wizard e modernizzarlo; in “Chi è questa
persona?” aprire la fotografia già ingrandita; minimizzare la bottoniera.
Preservate tutte le modifiche locali sul branch `review/athlete-wizard`.

La pagina di revisione usa ora `web/review-workspace.css`: indicatore di fase
Formazione / Riconosci / Controlla, immagini a sinistra e risposte a destra sul
desktop, due squadre compatte affiancate, navigazione in basso e opzioni secondarie
in un menu. L’introduzione iniziale viene nascosta durante la revisione; i messaggi
generali restano sotto lo spazio di lavoro. Su desktop da 1000 px e 650 px di
altezza lo spazio di lavoro è vincolato alla finestra; pannelli estesi, formazione
e riepilogo possono scorrere internamente. Sotto 760 px foto e scelte sono in
sequenza compatta. La riduzione effettiva dello scroll resta da osservare.

Il ritaglio è verticale (canvas 360×480). La vista navigabile viene centrata
automaticamente sul riquadro di ogni nuova persona, con margine e zoom limitato
a 6×, senza cambiare dati o riquadri. Una chiave immagine/persona conserva le
regolazioni manuali sulla stessa persona anche al refresh, Indietro e riapertura.
Il comando ⌂ permette sempre di tornare al campo completo. Toolbar visibile:
−, livello, +, ripristino; menu ⋯ con frecce, mano e centratura. I suggerimenti
estesi sono raccolti in un dettaglio. Il menu opzioni si chiude dopo la scelta
di una sezione.

Verifica: 55 test Node passati, compresi zoom automatico, persona successiva,
regolazioni manuali, Indietro, geometria ai bordi e dati invariati; build e check
Pages passati (39 risorse, 19 moduli, 7 video, 3 JSON). Il file reale opzionale
`/tmp/rallylab-detections-reviewed.json` non era disponibile in questo giro:
eseguito lo scenario riproducibile incluso nei test. HTML parsato senza errori,
ID unici e struttura verificati; controllata la sintassi dei 131 selettori/regole
CSS, escludendo dal compilatore dei selettori il solo pseudo-elemento vendor
`::-webkit-details-marker`. Queste verifiche non misurano il layout.

CUA ritentato: inventario vuoto, `The browser access host is unavailable`.
Nessuna prova visiva attestata, né commit o pubblicazione.

## Navigazione del fotogramma tipo mappa — 21 dicembre 2026

Sul branch locale `review/athlete-wizard`, preservando tutte le modifiche già
presenti, aggiunta una bottoniera sovrapposta al fotogramma di riconoscimento:
zoom +/− (1×–6×), frecce di pan, mano per attivare/disattivare il trascinamento,
tutto il campo e centra persona selezionata. Zoom con rotellina ancorato al
puntatore e doppio clic; tastiera con +/−, frecce e 0 per ripristinare il campo.
Il bordo della persona usa la stessa trasformazione dell'immagine. Non viene
modificato alcun riquadro di rilevamento o riferimento. Nessuna dipendenza Leaflet
aggiunta: sono controlli di navigazione sul canvas esistente.

Zoom e centro della vista sono salvati nel cursore locale/JSON e ripristinati
alla riapertura, senza creare operazioni di correzione o consumare l'annullamento.
Su schermi stretti ritaglio e fotogramma si dispongono in verticale per lasciare
spazio alla bottoniera. Rimane il comando di espansione del fotogramma.

Verificati nei gestori DOM e nelle chiamate canvas: ingrandimento della sorgente
video effettiva, pan con frecce e trascinamento, disattivazione della mano, punto
fisso sotto il cursore durante lo zoom a rotellina, centratura, limiti 1×/6×,
reset da tastiera, ripristino dello zoom e conservazione integrale delle
associazioni e della provenienza. Suite completa: **53 test Node passati**,
incluso il caso reale tramite `RALLYLAB_REVIEW_CASE`; build web e check Pages
passati (38 risorse, 19 moduli, 7 video, 3 JSON). La verifica visiva nel browser
resta aperta per l'indisponibilità CUA già registrata. Modifiche non pubblicate.

## Semplificazione sul JSON reale — 21 dicembre 2026

Branch sempre `review/athlete-wizard`, con le modifiche locali precedenti
preservate. Prima di intervenire creato un backup del diff e di tutti i nuovi
file in `/tmp/rallylab-before-simple-review-8s5l5itk/`, compresa una copia del
JSON reale. Nessun commit, push o sostituzione del file originale in questo giro.
All’importazione di un lavoro diverso viene conservata anche una copia locale
precedente, ripristinabile nelle opzioni secondarie. Se la copia fallisce per
quota, il salvataggio precedente non viene sovrascritto; il lavoro nuovo rimane
esportabile. Questo comportamento è coperto da test.

Caso reale letto: `/tmp/rallylab-detections-reviewed.json`, SHA-256
`055c744068fdcbe88b7988ac0491bdfeeebf8ddeb420083c7266920930766725`.
Contiene formazione con maglie, tre associazioni umane nel primo fotogramma
(near-1→T3, near-6 #24→T4, near-4→T5), proposte IoU nei successivi e ultimo
passaggio sulla persona T6: squadra indicata, identità non ancora scelta.
Nessuna atleta è marcata libero: una divisa bianca non autorizza a dedurlo.

Percorso corrente: un solo compito visibile, ritaglio grande e fotogramma
completo affiancati; scelta diretta sulla formazione con pulsanti squadra/maglia,
senza selezione preliminare della squadra. Evidenziate conferme e ultima scelta;
avanzamento automatico, Indietro come navigazione e Annulla con ripristino del
compito prima della scelta. Formazione e riepilogo sono opzioni secondarie.
Nelle immagini successive si mostrano prima perdite/conflitti, non tutte le
persone; le proposte stabili restano tali, controllabili a richiesta. Il tracking
si aggiorna con le associazioni, senza richieste ripetute di avvio.

Con maglie compilate e nessun libero compare una domanda esplicita per squadra:
scelta della maglia, nessuno già in campo oppure Non so ancora. Titolare
sostituita facoltativa, sconosciuta se non specificata. Il punto T6 viene
conservato e ripreso dopo la domanda. I nuovi JSON esportano anche cursore e
contesto video; i vecchi export riprendono dall'ultima operazione umana utile,
ignorando i passaggi della bozza. La demo viene riconosciuta all'importazione
confrontando metadati e `raw_frames` con quelli inclusi, applicando offset 132 s.

Conflitto segnalato nei tre riferimenti: `manual_visual_draft` etichetta la
persona a destra come near-1, mentre la conferma umana del primo fotogramma
la associa a near-6 #24; ai tempi successivi questo collegamento è una proposta
di continuità, non una conferma aggiuntiva. Non riscritti osservazioni, riquadri,
etichette o provenienza originali: aggiunte note separate
`review_wizard.reference_reviews`, stato `needs_reference_review`, escluse dalla
ground truth. Il pulsante di presa visione conserva la scelta umana e lascia
la bozza non verificata. L'overlay la etichetta come bozza e segnala il conflitto;
è disattivato per impostazione iniziale. Il completamento di un riferimento
rifiuta bozze non riviste; la valutazione le salta anche se un vecchio file
avesse `complete:true`. Un'associazione non diventa automaticamente annotazione.

Verifiche riuscite: **52 test Node**, eseguiti anche con
`RALLYLAB_REVIEW_CASE=/tmp/rallylab-detections-reviewed.json npm test`; build web,
check Pages (**38 risorse, 19 moduli, 7 video, 3 JSON**, Range 206) e controllo
dataset (3 riferimenti / 0 completi, hash invariati). Il test reale importa il
file senza aprire prima la demo, verifica domanda sul libero senza assegnazioni
automatiche, ripresa T6, scelta simulata e undo, import errato senza perdere il
lavoro, export/reimport e ripristino locale, conflitto #24, permanenza delle
proposte nei fotogrammi successivi e conservazione dei dati e della provenienza.
Originale riletto a fine test: SHA-256 invariato. Il file reale non è incluso
nel repository: i test ordinari hanno uno scenario minimo riproducibile, mentre
la variabile sopra permette di ripetere la verifica sul vero export.

Copia esportata prima delle azioni simulate di test, con sole note sui conflitti
e cursore ripristinabile (nessun libero inventato):
`/tmp/rallylab-reviewed-checked-cBAk44/rallylab-detections-reviewed-conflicts.json`.
Nella stessa cartella `checks.json` registra la verifica. Modello, sorgenti Rust,
cache del benchmark e dati demo invariati. Accesso CUA ritentato, ancora
`The browser access host is unavailable`: verificati DOM e chiamate canvas,
non layout/interazione visiva in un browser reale. Nessun training o servizio
cloud avviato.

## Wizard precedente in cinque passaggi — storico del 21 dicembre 2026

Letto questo handoff e verificato Git prima delle modifiche: branch
`review/cpu-experiment-01`, HEAD `98f14a0`, working tree pulito e allineato al
remoto. Lavoro svolto sul nuovo branch `review/athlete-wizard`, derivato da quel
commit: cache CLI, patch precedente, modello, sorgenti Rust e dati inclusi
preservati. La richiesta corrente autorizza questo incremento di interfaccia;
non avvia il successivo esperimento su dati o modelli.

`tracking.html` presenta ora cinque passaggi principali:

1. Formazione con sei identità per squadra, 4–3–2 davanti e 5–6–1 dietro viste
   dalla propria linea di fondo; numeri sconosciuti ammessi, libero già in campo
   e titolare sostituita. Nessuna coordinata durante il gioco dedotta dai posti.
2. Ritaglio ampio della persona dal video effettivamente aperto e miniatura del
   fotogramma completo con evidenziazione, espandibile. Classificazione per
   squadra, fuori gioco o non distinguibile; scelta dell'identità con un clic.
3. Proposte da confermare con indizi espliciti: continuità IoU già disponibile,
   colore mediano del busto rispetto a campioni confermati e appartenenza alla
   formazione. Il colore suggerisce una squadra, non un'identità; nessun
   punteggio di affidabilità o assegnazione dell'ultima atleta per esclusione.
4. Eccezioni: clic su un rilevamento esistente nel fotogramma completo; se non
   disponibile, fallback esplicito al riquadro manuale. Non è segmentazione.
   Nascosta/fuori immagine conserva identità e posizione sconosciuta.
5. Sei stati per squadra, collegamenti confermati/proposti/non individuati,
   controllo conflitti, rilascio del collegamento e passaggio all'immagine
   successiva privilegiando persone non ancora confermate.

Avanti, Indietro, Salta, Non so e annullamento delle ultime 25 operazioni nella
pagina; autosalvataggio locale di analisi e passaggio con indicatore e ripristino.
La cronologia undo non sopravvive alla riapertura. Il video personale deve essere
selezionato di nuovo e non è copiato nell'archivio locale. Limite: quota o blocco
di localStorage vengono segnalati, con invito a esportare il JSON. Export esplicito
conserva `raw_frames`, correzioni, riferimenti e provenienza, aggiungendo metadati
del wizard. Tabelle, correzioni di basso livello e riferimenti per la valutazione
restano negli strumenti avanzati. Nessuna nuova dipendenza Python/GPU.

Verifiche finali passate: `npm test` (**44 test Node**), `npm run build`,
`npm run check:pages` (**37 risorse, 18 moduli, 7 video, 3 JSON**, Range 206),
`npm run dataset:check -- web/examples/reference/dataset.json` e `git diff --check`.
Confronto Git con `98f14a0` senza differenze per cache/benchmark, engine, models
e web/examples. Nessuna compilazione desktop eseguita per questo incremento web.

Verifiche effettive: test di logica e integrazione DOM sulla demo per offset
132→0 s e 132,333333→0,333333 s, sorgente canvas uguale al video aperto, attesa
seek, video non corrispondente, formazione/libero, conferme contro proposte,
Indietro, Salta senza conferme, undo, conflitto senza perdita di dati, clic su
rilevamento esistente, fallback manuale, nascosta senza riquadro, export/reimport
preesistente e ripristino locale anche con video personale. Simulato errore quota.
I test verificano gestori e chiamate canvas: non sono un browser reale.

FFmpeg ha decodificato realmente la clip demo 960×540 di 2 s ed estratto ritagli
con contesto a 0, 0,333333, 1 e 1,666667 s; ispezionati ritaglio e contesto del
secondo campione. Artefatti esclusi da Git in
`/tmp/rallylab-wizard-media-joMvAZ/`. **Prova visiva del wizard nel browser ancora
bloccata:** CUA restituisce `The browser access host is unavailable`, inventario
vuoto. Non attestati layout, playback browser o WebView desktop. Checklist
aggiornata in `docs/BROWSER-VALIDATION.md`. Nessun nuovo training, modello,
annotazione reale o risorsa cloud avviati. Riferimenti ancora 3 / 0 completi,
nessuna nuova misura di accuratezza.

## Patch ChatGPT CPU-EXPERIMENT-01 — verifica locale sul branch

Istruzioni lette da `/tmp/1/ISTRUZIONI.md`; contributo in
`/tmp/1/rallylab-cpu-experiment-01.patch`, preparato sulla base `956c8dd`.
Applicato sul branch `review/cpu-experiment-01`, creato da `main` a `fcbe423`;
working tree inizialmente pulito. Il controllo della patch originale segnala
sovrapposizioni soltanto in HANDOFF e nel test dataset: preservata la correzione
Windows già pubblicata, adattata questa sezione e applicati gli altri quattro
file dopo `git apply --check` riuscito con esclusione dei due file sovrapposti.

Il benchmark CLI può conservare inferenze e ricalcolare le metriche dai riferimenti
attuali. Cache non integrata nella UI web/Tauri. Nessun peso, annotazione o sorgente
Rust modificato. Protocollo e limiti: `docs/CPU-EXPERIMENT-01.md`.

Verifiche della patch: 34 test Node e 3 test Python training passati; build web,
check Pages (35 risorse, 16 moduli, 7 video, 3 JSON) e controllo dataset passati.
Due benchmark reali sul modello e sulla clip inclusi, con cache inizialmente nuova
e output distinti: miss poi hit, codice 2 in entrambi i casi, nessun errore tecnico.
I riferimenti restano 3 / 0 completi: precisione e richiamo null, nessuna classifica.
Controllata una sola chiamata Cargo complessiva tramite wrapper che inoltra al
vero `/usr/bin/cargo`; la seconda richiesta non avvia Cargo né la rete del modello.
Confrontati i `raw_frames` tramite `initializeReview`: 6 fotogrammi identici,
conteggi persone **9,9,9,7,5,7**. Il JSON Rust della prima richiesta contiene
`frames`; la hit salva anche i campi di revisione inizializzati: confrontare i
fotogrammi normalizzati, non l'identità byte per byte dei due file JSON.
Tempi richieste: circa 5,491 s / 0,159 s; inferenza conservata circa 5,271 s,
inclusi avvio Cargo e caricamento. Non sono una misura di prestazioni release.

Artefatti locali esclusi da Git: `/tmp/rallylab-cpu-01-276bf9ja/`, con `run-1/`,
`run-2/`, `cache/`, log chiamate Cargo e `verification.json`. Nessun training,
risorsa cloud o trasferimento di video avviato. Restano aperti riferimenti completi,
confronti di modelli e misura release; non sono oggetto di questa verifica.

## Correzione del test Windows — 21 dicembre 2026

Verificati su GitHub i workflow del commit `956c8dd`: Pages, controlli training,
web, desktop Linux e smoke test del motore riusciti. Il job Windows fallisce in
`npm test` con 31 test passati e 1 fallito, prima di compilare Rust o l'installer:
https://github.com/napo/rallylab/actions/runs/50760332691/job/156637902616 .
Lo stesso passaggio falliva sul precedente commit `ca215ea`.

Causa: `tests/dataset.test.mjs` usava `URL.pathname` come percorso locale,
producendo su Windows `D:\D:\a\...\dataset.json` e l'errore `ENOENT`.
Il test usa ora `fileURLToPath()` di Node per ottenere il percorso nativo.
La correzione riguarda solo il test; motore, modello e dati restano invariati.

Verifiche locali della correzione: 32 test Node passati, build web riuscita,
controllo Pages riuscito (35 risorse, 16 moduli, 7 video, 3 JSON) e verifica
dataset riuscita (3 riferimenti evaluation, 0 completi). Il push della correzione
attiva nuovamente la matrice desktop: l'esito Windows completo richiede il
nuovo job remoto, non è dimostrato dai test Linux locali.

## Stato corrente e pubblicazione — 21 dicembre 2026

Verifica iniziale: working tree pulito, nessuna modifica locale non pubblicata e
nessun commit in anticipo o in ritardo rispetto a `origin/main`, dopo `git fetch
origin`. HEAD e origin/main coincidevano con
`ca215ea66267cf119a4f641855ca699568cdf85f`
(interfaccia guidata e documentazione già pubblicate).
Questo aggiornamento dell'handoff è l'unica modifica della sessione da pubblicare
su `main`; il suo hash sarà quello del commit che contiene questa sezione.

Cache e artefatti locali (`node_modules/`, `dist/`, target Rust, cache Python e
`src-tauri/gen/`) restano ignorati ed esclusi dal commit. Non vengono aggiunte
credenziali, configurazioni locali o video personali. I sette MP4 già tracciati
sono esclusivamente i segmenti demo e la clip di esempio documentati; nessun
nuovo video viene pubblicato.

Controlli rieseguiti con esito positivo:

- `npm test`: 32 test passati, compreso il percorso DOM di revisione/export/reimport.
- `npm run build`: build statica riuscita.
- `npm run check:pages`: 35 risorse, 16 moduli, 7 video e 3 JSON sotto `/rallylab/`,
  con risposte Range 206 per i video; non verifica playback o WebGL.
- `npm run dataset:check -- web/examples/reference/dataset.json`: hash validi,
  3 riferimenti evaluation, 0 completi, nessun dato train/validation.
- `cargo test --locked --offline --manifest-path engine/Cargo.toml`: 7 test passati.
- `cargo test --locked --offline --manifest-path src-tauri/Cargo.toml`: 1 test passato.
- `python3 -m unittest discover -s training -p 'test_*.py'`: 3 test passati.

Il primo test HTTP nella sandbox ha restituito `listen EPERM`; suite Node e
controllo Pages sono poi passati con autorizzazione alla porta HTTP locale.
Le restrizioni della sandbox hanno richiesto anche l'autorizzazione al fetch Git.

Problemi e limiti ancora aperti: prova visiva delle tre viste, playback/WebGL e
dialoghi desktop non verificati in questa sessione; riferimenti incompleti e
accuratezza del tracking non validata; pipeline GPU e nuovi modelli non validati.
Deploy e workflow remoti del nuovo commit non sono attestati dai controlli locali.
Le sezioni successive conservano dettagli e risultati storici del 20 dicembre.

**Vincolo per la prossima sessione:** nessun nuovo sviluppo sul motore, sul
modello o sui dati in questa sessione. Non sono stati avviati training, benchmark,
nuove inferenze o annotazioni. Il prossimo esperimento viene preparato nella
sessione ChatGPT; la sequenza tecnica storica in fondo non è un'autorizzazione
a eseguirlo autonomamente.

## Obiettivo e vincoli concordati

App autonoma e riproducibile, utilizzabile e sviluppabile senza questa chat.
Desktop Tauri + Rust, inferenza ONNX in Rust CPU, interfaccia web condivisa per
preparazione, revisione e correzione; Three.js soltanto per il replay separato.
L’app distribuita non richiede Python o addestramento locale.

Training separato in Python, su eventuale GPU remota già disponibile, con codice,
configurazione, dati e modelli allineati tramite commit, snapshot e checksum.
GitHub conserva codice, configurazioni, test e workflow. Nuovi modelli distribuiti
separatamente con versione, provenienza, licenza, checksum e contratto tensoriale.
Ogni nuova analisi registra versione/hash sorgente del motore, modello e parametri.

Non acquistare servizi cloud, non avviare risorse a pagamento e non trasferire
video fuori dal computer senza autorizzazione esplicita per dati e destinazione.
Non presumere disponibile una GPU remota. È stato autorizzato preparare la demo
web pubblicabile su https://napo.github.io/rallylab/ con i contenuti demo inclusi.
L’ultima richiesta autorizza verifica, aggiornamento dell'handoff, commit e push
delle sole modifiche del progetto, escludendo credenziali, cache e video personali.

Priorità: rilevare e mantenere le dodici identità, con correzione umana e perdite
esplicite. Non creare dodici rilevamenti artificiali. Non iniziare nuove funzioni
3D prima di completare e validare questo percorso.

## Stato storico controllato il 20 dicembre

Repository locale `main`, origin `git@github.com:napo/rallylab.git`. All’avvio erano
presenti un HANDOFF non tracciato, `.openai/` e cache Python: non rimossi. Durante il lavoro sono comparsi i commit `e0aee10` e `24f18da` su main,
comprendenti implementazione e workflow Pages. Il deploy Pages di `24f18da` è stato
verificato riuscito tramite GitHub API. README/HANDOFF hanno ulteriori aggiornamenti
locali: controllare Git prima di committare per non includere cambiamenti altrui.

Struttura presente: `engine/` Rust tract-onnx 0.23.12, `src-tauri/` Tauri 2,
`web/` statico, `models/` modello generico incluso, test Node, vecchio package
Python 0.3.0 e replay manuale. Package desktop/engine rimangono 0.5.0; l’hash del
sorgente Rust distingue questo incremento locale. Non è presente rust-toolchain.toml:
README e CI sono corretti; CI seleziona esplicitamente Rust 1.98.1.

Ambiente osservato: Node 24.19.0, npm 11.16.0, Rust/Cargo 1.98.1, FFmpeg 8.1.2,
GLib 2.90.0, WebKitGTK 2.52.6. Contrariamente alla vecchia sessione remota, le
librerie grafiche Linux locali sono presenti e la shell Tauri ha compilato.

## Implementazione aggiunta e verifiche già eseguite

- `web/athletes.mjs`: registro di dodici identità distinto dalle tracce correnti;
  formazione iniziale, libero già in campo, riferimenti manuali con visibilità;
  associazioni umane e proposte conservative IoU, posizione sconosciuta dopo perdita;
  calibrazione opzionale per respingere salti incompatibili col campo.
- `web/athletes-ui.mjs` e Tracking: campione parziale, campo 4–3–2 / 5–6–1 per lato,
  modifica dei riferimenti separati dai rilevamenti, aggiunta persone mancate,
  associazioni/correzioni e salvataggio nel JSON esistente con raw_frames e storico.
- Metriche su riferimenti completi: mancate, falsi positivi, precisione/richiamo e
  cambi dell’ID traccia abbinato all’atleta. Abbinamento IoU≥0.5 a cardinalità
  massima. Non è COCO AP, IDF1 o MOTA. Nessun riferimento completo → metriche null.
- `scripts/dataset.mjs`: verifica hash e separazione per registrazione/sessione;
  export YOLO della classe atleta solo da train/validation completamente annotati.
  Gli esempi evaluation non entrano nel training export, salvo metadati/hash.
- CLI `evaluate`, `benchmark`, `reference:prepare`, `dataset:check/export`.
  Benchmark conserva risultati effettivi sulla clip e offset esplicito rispetto
  ai riferimenti, senza rinominarli come analisi dell’originale.
- Rust: caricamento del contratto da manifest.json adiacente all’ONNX, checksum,
  dimensioni statiche e mapping 1–80 classi, provenienza delle nuove analisi;
  binario `verify-model` per confrontare tensori di riferimento nel vero tract.
- Desktop: opzione modello ONNX esterno; richiede manifest nella stessa cartella.
- Diagnostica browser obsoleta corretta: il browser non esegue inferenza nativa,
  ma il motore Rust è realmente implementato e usabile via CLI/desktop.

Sono passati: 32 test Node, inclusi quelli esistenti e i nuovi per identità/metriche/dataset/Pages; test DOM
apertura campione→associazione→tracking→visibilità→aggiunta→export/reimport;
7 test Rust del motore; compilazione Tauri Linux e 1 test diagnostico nativo;
3 test Python della configurazione e degli helper remoti. La build web statica è
riuscita. Il controllo HTTP sotto /rallylab/ ha verificato le tre viste e le risorse.
L’ultima sequenza `npm ci`, `npm test`, `npm run build`, `npm run check:pages`
è passata. Verificati 35 URL sotto prefisso, 16 moduli, 7 MP4 e 3 JSON.
FFprobe legge tutti i sette MP4 come H.264 960×540. Non confondere questi
controlli con riproduzione effettiva nella WebView/browser.

Inferenza locale realmente eseguita sulla clip inclusa 960×540, 0–2 s, 3 fps:
**9,9,9,7,5,7** rilevamenti persona. Risultato storico sul video originale1280×720,
132–134 s: **9,10,10,7,5,6**. Input diversi (clip ridimensionata/ricodificata), non
una prova di miglioramento o una misura dell’accuratezza. Originale non incluso.

Confronto numerico reale del modello incluso: tract Rust contro ONNX Runtime
1.26.0, input deterministico [1,3,480,640], output [1,84,6300], tolleranza
atol=rtol=0.001 superata; massimo errore assoluto circa 0.00125122 (la soglia
include il termine relativo). Non è accuratezza, né parità di un nuovo export
PyTorch. Script opzionale `scripts/check-bundled-parity.py`, seguito dal comando
Rust stampato, ricrea la prova senza cambiare il modello distribuito.

## Campione e dati: limite importante

`web/examples/reference/`: PNG esatti ai tempi originali 132,133,133.666667,
`sample.json`, `dataset.json`, README. Solo **una atleta** ha tre riquadri manuali
in bozza. `near-1` è temporaneo, non una rotazione o maglia riconosciuta; le altre
undici sono **non revisionate**, non supposte nascoste. Zero riferimenti completi.
Non pubblicare precisione/richiamo o classifiche dei modelli su questa bozza.

Tutta la registrazione è evaluation. Non sono inclusi train/validation reali.
`capture_session` deve riunire anche clip ricodificate o quasi uguali della stessa
ripresa; gli hash da soli non rilevano quasi duplicati rinominati. La revisione
umana deve garantire questo raggruppamento e la coerenza delle identità.

## Training remoto: preparato, non eseguito

`training/`: Dockerfile, requirements diretti e lock transitivo con checksum per
Python3.11 Linuxx86_64, config, trainer, exporter ONNX, helper e test standardlib.
Il lock è stato risolto, non è stata installata qui l’intera toolchain di training.
Il container base/apt non è bloccato a digest: conservare l’immagine costruita e
registrarne l’ID per ripetere l’ambiente. `.dockerignore` esclude video e altri
contenuti dal contesto della build dell’immagine.

Il trainer verifica dataset/checkpoint, registra commit/config/snapshot/ambiente,
richiede CUDA e conserva best.pt/last.pt/metriche. L’export crea ONNX/manifest/fixture,
controlla ONNX e parità PyTorch/ONNX, poi richiede verifica Rust e valutazione video.
Il nuovo workflow training-checks esegue solo controlli standardlib, senza GPU.

**Non verificati:** build dell’immagine, training GPU, ripresa, esportazione di
un nuovo checkpoint, sua parità in Rust, utilità di un modello addestrato per volley.
Nessuna GPU remota disponibile/confermata, nessun training o upload avviato.
I nuovi script completi esistono ma non costituiscono una pipeline GPU validata.
I riferimenti API Ultralytics sono in training/README.md; conservare le versioni
fissate, non sostituirle implicitamente con quelle delle pagine documentali correnti.

## GitHub Pages

Nuovo `.github/workflows/pages.yml`: push main e workflow_dispatch, Node24,
`npm ci`, `npm test`, `npm run build`, `npm run check:pages`, configure-pages@v5,
upload-pages-artifact@v4 `path: dist`, deploy-pages@v4 nel job separato con
`needs: build` ed environment github-pages. Permessi contents:read/pages:write/
id-token:write. Non dipende da desktop o dal workflow build.yml.

GitHub API ha confermato `build_type: workflow` e l’URL
https://napo.github.io/rallylab/ . Il workflow di `24f18da1914d35021afa00ea7971ebf813ebfa1d` è terminato con
**build success / deploy success**: https://github.com/napo/rallylab/actions/runs/50555287291 .
Il primo run di e0aee10 era fallito per un falso positivo nel controllo degli import;
il controllo è stato corretto e l’intera pipeline successiva è passata.
Controllo HTTP del sito pubblico completato: 39 file accessibili, hash di
testi/JSON/immagini uguali alla build locale, sette video con Range 206 e
dimensione dichiarata corrispondente. Non è una verifica visuale di playback/WebGL.

`scripts/check-pages.mjs` monta web/dist sotto /rallylab/ con HTTP reale e verifica
pagine, import JavaScript, fetch JSON, immagini e sette MP4 con Range 206.
`scripts/serve.mjs` supporta WEB_ROOT e BASE_PATH e serve i video in streaming.
`index.html`, `tracking.html`, `replay.html` rimangono accessibili con URL relativi.

## Ancora da verificare o implementare

- Controllo nel browser reale di UI, decodifica/video e WebGL; il controllo CUA
  non era disponibile. Il test DOM e i test HTTP non sostituiscono questo controllo.
- Avvio desktop e dialoghi nativi (anche modello esterno), installer e codec WebView;
  build Windows/macOS ed esito remoto del workflow desktop non verificati.
  Il workflow Pages remoto è invece verificato riuscito.
- Annotazione completa e revisione indipendente dei riferimenti; soltanto dopo,
  confronto attuale/alternative/risoluzioni e misurazione degli errori.
- Tracking robusto: niente appearance/re-identification, recupero di occlusioni
  lunghe o vincolo tattico della formazione. Le posizioni di rotazione sono ordine,
  non coordinate fisse. Le proposte automatiche restano da confermare.
- Sostituzioni ordinarie e scambi successivi del libero come eventi distinti.
- Nessun riconoscimento verificato di maglie, azioni, palla specifica o contatti audio;
  l’audio viene controllato solo come presenza della traccia.
- Nessuna ricostruzione 3D automatica. Replay precedente: 8,5 secondi manuali.
  DVW rimane legato alle evidenze revisionate, non ai riquadri del rilevatore.

## Interfaccia guidata — incremento successivo del 20 dicembre

Su richiesta dell’utente, preparazione e revisione sono state organizzate in
quattro passaggi con linguaggio generalista: “Prepara il video” e “Rivedi le
atlete”. Esempio come ingresso principale, istruzioni contestuali, operazioni
facoltative e dettagli tecnici in sezioni espandibili. Modalità web/desktop
esplicita: analisi disattivata nel browser, revisione abilitata quando ci sono dati.
Etichette delle atlete e visibilità tradotte, riepilogo delle metriche leggibile;
JSON tecnico e dati interoperabili conservati. La selezione dei quattro angoli e
il disegno dei riquadri riportano al video. Nessuna nuova inferenza o annotazione.
Il test DOM è stato aggiornato per coprire disponibilità dei comandi e messaggi,
modalità web/desktop e ritorno alle immagini analizzate dopo la riproduzione,
oltre al percorso di correzione/export/reimport. Checklist e README usano i nuovi
nomi. Accesso browser ritentato, ancora indisponibile: prova visiva non eseguita.

## Sequenza tecnica storica proposta il 20 dicembre — da rivalutare in ChatGPT

Tentativo successivo del 20 dicembre: accesso CUA al browser non disponibile
(`The browser access host is unavailable`, inventario browser vuoto). Prova visiva
ancora bloccata. Rieseguiti con successo 32 test Node, build web, check Pages
(35 risorse/16 moduli/7 video/3 JSON) e verifica dataset (3 riferimenti, 0 completi).
Il test HTTP ha richiesto il permesso di aprire una porta locale dopo EPERM nella
sandbox. Procedura manuale ed esiti separati in `docs/BROWSER-VALIDATION.md`.

1. Completare la prova visuale nel browser delle tre viste Pages; build e deploy
   automatici sono verificati riusciti.
2. Aprire il campione, correggere l’associazione provvisoria di near-1 alla formazione
   e annotare tutte le dodici identità nei tre riferimenti, senza inventare visibilità.
3. Far revisionare i riferimenti indipendentemente; esportare il JSON e usarne una
   copia nel proprio manifest evaluation. Misurare il modello incluso con benchmark.
4. Procurare separatamente checkpoint generici fidati per confrontare YOLOv8n alle
   risoluzioni 640²/960² e YOLOv8s a parità di protocollo. Confronto **non eseguito**;
   non decidere un training in assenza dei risultati.
5. Se gli errori lo giustificano, preparare registrazioni train/validation distinte
   e soltanto su GPU autorizzata eseguire il percorso training/README.md.

Criterio dell’incremento originale: aprire scambio, inizializzare le identità,
proporre tracking, mostrare perdite, correggere, salvare e riaprire. Il percorso è
coperto nel modello dati e nei test DOM, ma resta da validare visivamente e su
annotazioni complete. Non presentarlo come tracking affidabile delle dodici atlete.

Comandi e procedura autonoma: README.md, docs/EVALUATION.md, training/README.md.
