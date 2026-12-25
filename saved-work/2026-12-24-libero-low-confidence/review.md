# Controllo di recuperi, scambi e possibili peggioramenti

Controllo visivo dell'assistente sui sei frame, da rivedere con l'utente. È una
verifica locale e parziale: non è ground truth completo, non misura IDF1/MOTA e
non permette di escludere tutti gli scambi di persona. Gli ID T sono tracce
automatiche provvisorie, non maglie o identità confermate.

## Libero: caso richiesto

[Confronto sui sei istanti](figures/libero-sei-istanti.png).

| Clip | Baseline Rust | Sperimentale Rust |
|---|---|---|
| 0,000 s | T6, score 0,512933 | identico |
| 0,333 s | T6, score 0,505197 | identico |
| 0,667 s | T6, score 0,574804 | identico, riquadro parziale come baseline |
| 1,000 s | T6, score 0,732352 | identico |
| **1,333 s** | **nessun riquadro** | **T6, candidato 5426, score 0,0980086; associazione debole NON confermata** |
| 1,667 s | T13, score 0,453605 | T6 sullo stesso rilevamento forte, score invariato |

Il candidato 5426 racchiude visivamente il libero indicato dall'utente, con
contorno imperfetto ma distinto dalla persona dietro. Il riaggancio del
rilevamento forte successivo conserva la continuità T6. Non sono stati usati
quel fotogramma futuro o interpolazioni per decidere a 1,333 s: verificato
ripetendo il replay senza il sesto fotogramma, con risultati e audit identici
sui primi cinque.

Il candidato 2374 con score 0,170042 non è scelto: a soglia 0,05 è già
soppresso dalla NMS dal candidato 2373. Quest'ultimo sopravvive ma **non** è
compatibile con T6: IoU con l'ultimo riquadro circa 0,107 < 0,25 ed errore
verticale dei piedi previsto circa 0,379 altezze > 0,25. Il candidato 5426 ha
invece IoU circa 0,259 ed errore verticale circa 0,0021 altezze. La scelta non
è il massimo score nella zona. Il contorno rosso nelle figure mostra il 2374
come riferimento diagnostico scartato, non come osservazione assegnata.

**Nessuno scambio osservato fra libero e persona dietro in questo caso locale.**
La persona dietro non viene automaticamente riconosciuta o classificata: non
avendo una corrispondenza univoca con una traccia attiva, il candidato debole
non può avviare un nuovo ID.

## Tutte le altre riassociazioni deboli

[Rete sui sei istanti](figures/rete-sei-istanti.png).

| Clip | Traccia / candidato | Score originale | Riscontro e rischio |
|---|---|---|---|
| 1,000 s | T8 / 2354 | 0,229561 | Piccola persona a sinistra del gruppo presso la rete. Il riquadro è locale e parziale; sembra compatibile con le osservazioni precedenti, ma non segue una riconferma forte di T8 nella clip. Rimane debole, non identità verificata. |
| **1,333 s** | **T7 / 2435** | **0,219476** | **Riquadro largo sul gruppo di atlete sovrapposte. Include parti di più persone: possibile fusione/contorno errato, quindi rischio di peggioramento rispetto alla perdita esplicita della baseline.** Il ritorno forte a 1,667 s mantiene T7, ma non prova da solo l'identità nel frame debole. |
| 1,667 s | T5 / 2683 | 0,084225 | Persona in movimento parzialmente coperta dal soggetto in nero. Riquadro parziale e identità non verificabile con sicurezza nel frame: ulteriore associazione da controllare, non recupero certo. Non c'è un frame successivo forte nella clip. |

Le occlusioni e i riquadri problematici già presenti nella baseline restano.
Le condizioni geometriche limitano la scelta ma non dimostrano che un
candidato univoco sia sempre la persona giusta. Nessuna di queste tre
associazioni è trasformata in conferma umana.

## Rilevamenti forti e cambi di numero ID

Tutti i riquadri forti, classi e score sono invariati; nessun candidato debole
li sostituisce o li rimuove. Cambiano tre assegnazioni di ID soltanto
nell'ultimo frame:

| Anchor forte a 1,667 s | Baseline | Esperimento | Interpretazione |
|---|---|---|---|
| 2534 | T13 | T6 | Continuità del libero attraverso il frame debole. |
| 2434 | T12 | T7 | Continuità del gruppo presso la rete; il frame debole intermedio resta ambiguo. |
| 2654 | T14 | T12 | Nuova traccia forte sulla panchina: semplice rinumerazione, perché due nuove nascite della baseline sono state evitate. Non è, da sola, uno scambio di persona. |

Ogni ID emesso per la prima volta nell'esperimento nasce esclusivamente da un
rilevamento forte ≥0,30. Tutte le quattro associazioni deboli usano tracce nate
al primo frame con evidenza forte. Nessun nuovo ID da candidati deboli, nessuna
assegnazione a formazione o registro delle atlete.

Il recupero locale del libero è riprodotto; la sicurezza delle altre
associazioni **non è dimostrata**. Il caso T7 sul gruppo sovrapposto e quello T5
occluso impediscono di considerare questa prova pronta per l'app. Baseline e
soglia globale rimangono invariate; servono revisione dei casi ambigui e altre
clip prima di qualsiasi promozione.
