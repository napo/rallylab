from bench import *
from reportlab.pdfgen.canvas import Canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
import shutil
verify()
z=zipfile.ZipFile(frozen)
out=here.parent/'2026-12-24-eval-mini/rete-v1'
(out/'frames').mkdir(parents=True,exist_ok=True)
rows=[]
panels=['evaluation','additional']
for panel in panels:
 stats=load(here/panel/'metrics.json')
 assert stats['protocol']==sha(protocol)==load(here/panel/'timing.json')['protocol']
 for i,row in enumerate(stats['details']):
  if panel=='evaluation':
   f=json.loads(z.read('dataset.json'))['frames'][i];img=z.read(f['path'])
  else:
   f=load(here/'extra/labels.json')[i];img=(here/'extra'/f['image']).read_bytes()
  row['path']='frames/%02d.png'%len(rows)
  (out/row['path']).write_bytes(img)
  assert sha(out/row['path'])==f['sha256']
  rows.append(row)
(out/'viewer-data.js').write_text('const rows='+json.dumps(rows)+';')
shutil.copyfile(here/'viewer.html',out/'index.html')
for name,suffix in [('R',''),('B','-Bold')]:
 pdfmetrics.registerFont(TTFont(name,'/usr/share/fonts/truetype/dejavu/DejaVuSans'+suffix+'.ttf'))
c=Canvas(str(out/'Rapporto.pdf'),pagesize=(612,842))
c.setTitle('RallyLab | Secondo passaggio sulla rete')
ink='#152F46';green='#00675B';gray='#455F70'
def txt(x,y,s,size=10,font='R',col=ink):
 assert x+pdfmetrics.stringWidth(s,font,size)<605,s
 c.setFont(font,size);c.setFillColor(col);c.drawString(x,842-y,s)
def band(x,y,w,h,col):
 c.setFillColor(col);c.rect(x,842-y-h,w,h,fill=1,stroke=0)
def head(i,title):
 txt(30,34,'RALLYLAB    /    PROVA CPU     •     DUE PASSAGGI',9,'B',green)
 txt(546,34,f'{i} / 2',9,'B',green);txt(30,68,title,20,'B')
def lines(y,l):
 for i,s in enumerate(l):txt(30,y+14*i,s,9.5)
def table(y,panel):
 m=load(here/panel/'metrics.json')['totals'];t=load(here/panel/'timing.json')['median']
 entries=[['Configurazione','TP','FN','FP','Dup.','Rec.','Perse','CPU s','Tempo s']]
 for k,label in zip(['full','wide','full+wide','full+net'],['Baseline','Ampio da solo','Baseline + ampio','Baseline + rete']):
  entries.append([label]+[str(m[k][x]) for x in ('tp','fn','fp','duplicates','gains','losses')]+[f'{s:.2f}'.replace('.',',') for s in t[k]])
 for i,row in enumerate(entries):
  yy=y+20*i;band(30,yy,552,20,ink if not i else '#DBF0EA' if i==4 else '#EFF4F6' if i%2 else '#F6F9FB')
  for x,s in zip([36,172,218,264,310,356,402,454,514],row):txt(x,yy+14,s,9,'B' if i in (0,4) else 'R',ink if i else '#FFFFFF')
head(1,'Più recuperi, ma il costo CPU raddoppia')
lines(94,['Conservare la baseline. Sui 18 fotogrammi verificati, il passaggio sulla rete recupera 16 presenze','e aggiunge 24 falsi positivi. Il richiamo sale dal 44,4% al 53,4%. La precisione scende dal 60,8%','al 55,9%. Il costo CPU passa da 6,33 a 12,54 secondi. Nessun parametro è stato ritoccato.'])
txt(30,155,'Evaluation v1   /   178 presenze, 18 fotogrammi chiusi',12,'B')
table(166,'evaluation')
lines(285,['Fra i 16 recuperi ci sono 6 presenze senza ID. A-8 e A-17 recuperano un caso ciascuna a 27:31,333.','Per entrambe le mancate rilevazioni scendono da 11 a 10. Nel primo spezzone il passaggio sulla','rete non recupera nessuna delle due. Il ritaglio ampio combinato recupera due A-8 e zero A-17.'])
txt(30,345,'Verifica aggiuntiva   /   201 presenze provvisorie, 18 foto',12,'B')
table(356,'additional')
lines(475,['Tre intervalli distinti della stessa partita. Bozze visive dell’assistente fissate prima di esaminare le','nuove uscite, senza ID. 50 riquadri hanno presenza o contorno incerti, inclusi 3 dei 31 recuperi.','Presenze omesse o imprecise possono alterare i conteggi. Questi dati restano separati da v1.'])
txt(30,534,'Come leggere le tabelle',12,'B')
lines(555,['TP = presenze abbinate. FN = mancate. FP = predizioni senza atleta abbinata. Dup. = sottoinsieme','dei FP con IoU ≥ 0,50 su una presenza già abbinata. Rec. e Perse confrontano le stesse annotazioni','con la baseline, prima e dopo la fusione. Il conteggio dei duplicati non include frammenti con IoU bassa.','Prima della fusione, sommare baseline e rete dà 46 duplicati su v1 e 86 sulle bozze. Dopo la fusione','ne restano 0 e 2. Per il ritaglio ampio i valori scendono da 70 a 0 e da 94 a 1.'])
txt(30,645,'Protocollo e tempi',12,'B')
lines(665,['YOLOv8n invariato, Rust/tract su Intel Core i7-1370P. Mediana di tre totali per 18 foto con ordine','ciclico dopo riscaldamento. CPU di processi e figli, tempo reale in ultima colonna. Inclusi avvio,','caricamento, FFmpeg, inferenza, elaborazione del motore e JSON per ogni passaggio, più fusione.','Il totale a due passaggi somma misure appaiate in serie. Non stima la velocità di una futura app.','Confidenza ≥ 0,30. NMS a 0,45. Si conservano tutte le box della baseline e si aggiungono quelle del','ritaglio in ordine di confidenza solo se IoU < 0,45 con tutte le box già tenute. Valutazione uno a uno','a IoU ≥ 0,50, prima massimo numero di coppie e poi massima IoU totale. Le 38 presenze senza ID','di v1 restano nel rilevamento. Nessuna valutazione di identità o modifica al tracker.'])
c.showPage()
head(2,'Dove il secondo passaggio aiuta')
lines(94,['Ciano = abbinamento già presente. Verde = recupero. Rosso = falso positivo sportivo. Giallo','tratteggiato = presenza mancata. Le immagini mostrano la stessa area nelle due configurazioni.'])
def draw(idx,k,x,y,view):
 f=rows[idx];v=f['results'][k];sx,sy,sw,sh=view;scale=270/sw
 c.saveState();cp=c.beginPath();cp.rect(x,842-y-130,270,130);c.clipPath(cp,stroke=0)
 X=x-sx*scale;Y=842-y-(720-sy)*scale
 c.drawImage(str(out/f['path']),X,Y,1280*scale,720*scale)
 def rect(box,col,dash=False):
  l,t,r,b=box;c.setStrokeColor(col);c.setLineWidth(1.45);c.setDash([3,2] if dash else []);c.rect(X+l*scale,Y+(720-b)*scale,(r-l)*scale,(b-t)*scale)
 for j,d in enumerate(v['detections']):
  color='#ff4747' if j in v['fp'] else '#68ff40' if any(v['matches'][str(g)]==j for g in v['gains']) else '#00f6ff'
  rect([a*b for a,b in zip(d['bbox'],[1280,720]*2)],color)
 for j,l in enumerate(f['labels']):
  if str(j) not in v['matches']:rect(l['box'],'#ffe000',True)
 c.restoreState()
for n,(idx,title,view) in enumerate([(16,'27:31,333   /   A-8 e A-17 recuperate nel gruppo, altri due recuperi nella foto.',(450,242,440,212)),(6,'10:10,000   /   Il riquadro rosso in alto sull’arbitro conta come falso positivo.',(563,214,445,214)),(28,'15:01,333   /   Cinque recuperi nella foto aggiuntiva, da verificare a mano.',(350,257,540,260))]):
 y=128+n*183;txt(30,y,title,9.7,'B')
 for x,k,label in [(30,'full','BASELINE'),(312,'full+net','BASELINE + RETE')]:
  txt(x,y+15,label,8,'B',green);draw(idx,k,x,y+21,view)
txt(30,678,'Area scelta dai pali, prima della misura',12,'B')
lines(698,['Video 1280 × 720. La finestra fissa (288, 112), 640 × 480 conserva i pixel nativi, il doppio del','dettaglio lineare del quadro intero ridotto. Il vecchio ritaglio ampio è stato riscalato da 960 × 540','a (213, 213), 1067 × 507 e rieseguito sullo stesso originale. Nessuna coordinata deriva dalle etichette.'])
band(30,742,552,75,'#E1F2EC')
txt(40,759,'Prima della prossima prova',10,'B',green)
for i,s in enumerate(['In ciascun gruppo, 13 nuovi riquadri non abbinati cadono sulla postazione dell’arbitro.','Conviene distinguere lo staff dalle atlete e controllare i tagli ai bordi prima di attivare un','secondo passaggio. Verificare poi i risultati su un’altra ripresa con annotazioni indipendenti.']):
 txt(40,776+i*13,s,9.3)
c.save()
shutil.copyfile(here/'NOTE.md',out/'NOTE.md')
for path in ['protocol.json','protocol.sha256','bench.py','measure.py','package.py','extra/visual.py','extra/labels.json','extra/labels.sha256']+[str(p.relative_to(here)) for panel in panels for p in (here/panel).glob('*.json')]:
 target=out/'dati'/path
 target.parent.mkdir(parents=True,exist_ok=True)
 shutil.copyfile(here/path,target)
(out/'dati/evaluate.py').write_bytes(z.read('evaluate.py'))
(out/'dati/manifest.json').write_bytes(z.read('models/manifest.json'))
for name in ('dataset.json','rallylab-revisione.json'):
 (out/'dati/evaluation'/name).write_bytes(z.read(name))
paths=sorted(p for p in out.rglob('*') if p.is_file() and p.name!='SHA256SUMS')
(out/'SHA256SUMS').write_text(''.join(f'{sha(p)}  {p.relative_to(out)}\n' for p in paths))
archive=out.parent/'RallyLab-rete-v1.zip'
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED) as a:
 for p in paths+[out/'SHA256SUMS']:a.write(p,p.relative_to(out).as_posix())
with zipfile.ZipFile(archive) as a:
 assert a.testzip() is None
 for line in a.read('SHA256SUMS').decode().splitlines():
  digest,name=line.split('  ');assert hashlib.sha256(a.read(name)).hexdigest()==digest
 print(len(a.namelist()),archive.stat().st_size,sha(archive),sha(out/'Rapporto.pdf'))
