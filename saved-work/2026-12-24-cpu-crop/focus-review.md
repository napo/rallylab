# Controllo mirato sui sei istanti

Controllo visivo dell'assistente sui PNG generati, da far rivedere all'utente.
Non sono annotazioni complete o indipendenti e non producono metriche di
accuratezza. Numeri = riquadri locali alla figura, non track ID o maglie.

## Libero confermato dall'utente

È la giocatrice in bianco nella metà destra, indicata dall'utente come persa
intorno a 1,333 s. [Tutti i dettagli del libero](figures/libero-sei-istanti.png).

| Clip | Baseline | 960 | Ritaglio | Osservazione locale |
|---|---|---|---|---|
| 0,000 s | riquadro 6 | riquadro 9 | riquadro 9 | Estensione diversa: nel ritaglio il riquadro parte più in basso e copre soprattutto la parte inferiore. La presenza di un riquadro non equivale a un contorno corretto. |
| 0,333 s | riquadro 6 | assente | riquadro 7 | Il ritaglio mantiene un riquadro su questa persona, come la baseline. Non è un recupero rispetto alla baseline. |
| 0,667 s | riquadro 5, più basso/parziale | riquadro 6 | riquadro 6 | 960 e ritaglio includono una porzione superiore maggiore; resta da controllare il contorno esatto. |
| 1,000 s | riquadro 5 | riquadro 5 | riquadro 6 | Presente in tutte. Il riquadro 10 della 960 riguarda la persona dietro: non è un secondo rilevamento del libero da contare come recupero. |
| **1,333 s** | **assente** | **assente** | **assente** | **Il problema principale persiste anche con il ritaglio.** Il libero è ben dentro la regione analizzata: non è escluso dal bordo. |
| 1,667 s | riquadro 6 | assente | riquadro 5 | Il ritaglio mantiene il riquadro come la baseline; 960 non lo propone. |

## Atlete vicine alla rete

[Tutti i dettagli della rete](figures/rete-sei-istanti.png). La persona in nero
in primo piano occlude parte del gruppo; nessuna delle tre configurazioni
separa stabilmente tutte le persone visibili o parzialmente occluse.

| Clip | Riscontro da controllare nelle tre colonne |
|---|---|
| 0,000 s | Due piccoli riquadri sul gruppo centrale compaiono in tutte e tre, ma le persone dietro al soggetto in nero non sono tutte separate. Il ritaglio aggiunge il riquadro 7 sulla persona lontana a sinistra del palo. |
| 0,333 s | Baseline e ritaglio hanno due riquadri piccoli sul gruppo centrale, la 960 ne perde uno. Il riquadro 7 della baseline sul lato del palo è molto alto e comprende anche la struttura: non va considerato automaticamente un buon contorno. |
| 0,667 s | Il gruppo centrale continua a essere parzialmente occluso in tutte le configurazioni; non emerge una risoluzione stabile dell'occlusione con il ritaglio. |
| 1,000 s | Nel ritaglio i riquadri 3 e 8 si sovrappongono alla zona della persona in nero e delle persone dietro. Il riquadro 8 è stretto/parziale: richiede verifica come frammento/duplicato o persona realmente distinta, non si conta come atleta recuperata. |
| **1,333 s** | La 960 ha il riquadro 7 sul gruppo che si sposta verso sinistra, mentre baseline e ritaglio non lo propongono. Il ritaglio propone invece il riquadro 7 molto stretto nella zona palo/antenna: controllare persona parzialmente coperta versus struttura, senza assumerlo corretto. |
| 1,667 s | 960 e ritaglio propongono un piccolo riquadro aggiuntivo a sinistra del gruppo centrale (8 in entrambe); la persona in movimento più vicina al palo sul fondo resta senza un riquadro dedicato in tutte e tre. |

Sono differenze locali, con mancate, contorni parziali e casi ambigui. Il
ritaglio non risolve il libero perso a 1,333 s né le occlusioni presso la rete.
La baseline resta il riferimento; nessun miglioramento generale o vincitore è
dedotto da queste osservazioni o dal totale dei riquadri.
