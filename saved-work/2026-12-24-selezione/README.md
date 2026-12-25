# RallyLab · selezione offline delle candidate

Estrarre tutto e aprire index.html. La pagina usa unicamente le uscite archiviate.
Per indicare la postazione, scegliere **Disegna postazione** e trascinare sulla
foto. La regione proposta è una stima dell’assistente sul video locale. È possibile
disattivarla, ripristinarla o esportare le regole e reimportarle. Il registro
esportato comprende tutte le configurazioni e le rilevazioni originali, comprese
quelle fuse. Il rapporto PDF descrive i parametri iniziali. Le anteprime non
modificano il dataset, i risultati salvati o l'app.

**Caso da verificare** apre il fotogramma a 24:01,333. Il frammento arancio
net/6 è vicino alla persona full/7. La sovrapposizione con la bozza dell’atleta
è 0,729. La bozza è incerta e il collegamento al quadro intero è solo un indizio.
Verificare gli istanti adiacenti. Se si decide di confermare un frammento come
candidata distinta, occorre indicare il motivo. Il registro mantiene l’esito
automatico, la decisione e il motivo. La conferma non assegna alcun ID.

## Dati e regole

- config.json contiene dimensioni, matrice e punti normalizzati confermati,
  provenienza della calibrazione, regioni, margine e soglie. Il campo usa metri.
  La postazione è in pixel xyxy sull’originale. I ritagli sono in pixel xywh
  e provengono dal protocollo del doppio passaggio. La regione arbitrale
  vale solo per questa inquadratura. Nessuna maschera prima dell’inferenza.
- inputs.json conserva ogni predizione persona per passaggio, anche se la
  fusione l’ha già scartata. Non contiene le etichette di riferimento.
  La chiave indica passaggio e indice da zero. Gli ID del tracker sono dati
  originali, privi di valore di identità umana. Le origini sono legate a
  percorso, hash, indice e tempo nel file delle misure precedenti.
- audit.json espone per fotogramma full, net (baseline + rete) e wide
  (baseline + ampio). Ogni voce di all contiene det originale, box in pixel,
  piedi proiettati, zona, copertura della postazione, bordi, eventuali collegamenti,
  motivi ed esito. candidateKeys elenca le candidate automatiche per la selezione, senza
  attestare ruolo o identità. fragmentKeys elenca le evidenze incerte da rivedere.
  evidenceKeys unisce i due elenchi per la consultazione. Solo candidateKeys
  alimenta il conteggio delle persone distinte per foto. excludedKeys elenca
  le esclusioni della postazione arbitrale, con le regole già in uso.
- uncertain_fragment indica il bordo interno del ritaglio. links conserva ogni
  sovrapposizione con rilevazioni intere sopra la soglia configurata, senza
  dedurre alcuna identità. Anche un frammento sovrapposto in fusione resta
  visibile e incerto. blocker documenta la fusione originale e non assegna
  un’identità. Le altre fusioni conservano lo stato merged. I bordi coincidenti
  con il limite fisico della foto non contano come tagli interni.
- In results.json, pending indica un riferimento prima abbinato al frammento
  che attende revisione. Non incrementa gli abbinamenti certi e resta distinto
  dalle perdite definitive. overlapping_fragments è un sottoinsieme dei
  frammenti incerti. I conteggi si riferiscono a osservazioni, non a ID unici.
- results.json confronta la presenza delle stesse annotazioni prima e dopo,
  mantenendo la fusione e l’abbinamento originali. review include anche i
  bordi già assorbiti. nearestLabelIndex è l’indice del riferimento nella
  lista delle presenze del banco precedente, filtrata per le atlete.
  I conteggi per le tre modalità non sono sommabili. Nessun test su immagini
  nuove, nessuna conclusione di efficacia generale.

## Riproduzione

Nel pacchetto estratto, Node consente di ripetere la selezione anche offline.

```sh
node tests.cjs
node run.cjs config.json verifica.json
```

Per una configurazione esportata usare regole.json al posto di config.json.
Nel progetto locale, dalla cartella saved-work/2026-12-24-selezione,
prepare.py estrae gli input immutati e la calibrazione. Dopo node run.cjs,
python3 -B check.py confronta il registro con i precedenti metrics.json
e il valutatore congelato. Per un registro alternativo usare
python3 -B check.py verifica.json confronto.json. Per rigenerare il PDF e la
pagina locale servono ReportLab, DejaVu Sans e i file originali del progetto.
Le immagini contengono persone riconoscibili. Tenere il pacchetto in locale.
