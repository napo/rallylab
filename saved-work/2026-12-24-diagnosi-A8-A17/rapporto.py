from preview import *
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.lib.colors import HexColor
for name,suffix in [('R',''),('B','-Bold')]:
 pdfmetrics.registerFont(TTFont(name,'/usr/share/fonts/truetype/dejavu/DejaVuSans'+suffix+'.ttf'))
c=Canvas(str(here/'Diagnosi.pdf'),pagesize=(612,842))
c.setTitle('RallyLab | A-8 e A-17 · diagnosi delle 22 mancate rilevazioni')
ink='#132F40';accent='#00695D';muted='#465C6A'
def text(x,y,s,size=10,font='R',color=ink):
 assert x+pdfmetrics.stringWidth(s,font,size)<608,(x,y,s)
 c.setFont(font,size);c.setFillColor(HexColor(color));c.drawString(x,842-y,s)
def band(x,y,w,h,col):
 c.setFillColor(HexColor(col));c.rect(x,842-y-h,w,h,fill=1,stroke=0)
def head(i,title):
 text(30,34,'RALLYLAB    /    VALUTAZIONE V1     •     BASELINE YOLOv8n',9,'B',accent)
 text(546,34,f'{i} / 2',9,'B',accent)
 text(30,68,title,21,'B')
def stamp(t):return (f'{int(t//60):02d}:{t%60:06.3f}').replace('.',',')
def num(v):return (f'{v:.4f}' if .0495 <= v < .05 else f'{v:.3f}').replace('.',',')
def choice(r):return r['aligned_kept'] or r['aligned'] or r['best_geometry']
def kind(r):return 'Debole' if r['aligned_kept'] else 'Geometria' if not r['aligned'] else 'NMS + soglia' if 'blocker' in r else 'Sotto 0,05'
head(1,'Perché si perdono A-8 e A-17?')
text(30,95,'In 17 casi su 22 il rilevatore propone un riquadro compatibile, ma con confidenza',11,'B')
text(30,111,'inferiore a 0,30. Negli altri 5 nessun candidato persona raggiunge IoU 0,50.',11,'B')
text(30,134,'18/18 fotogrammi chiusi dal revisore. Le 38 presenze senza ID contano solo per il rilevamento.',9.5)
text(30,149,'A-8 manca in 11 presenze su 18, A-17 in 11 su 14. I dati provengono da una sola registrazione.',9.5)
for i,row in enumerate([('Esito dei candidati grezzi','A-8','A-17','Totale'),('IoU sufficiente dopo NMS, confidenza da 0,05 a meno di 0,30','5','6','11'),('IoU sufficiente solo sotto 0,05','3','2','5'),('Unico candidato compatibile da 0,05 in su soppresso dalla NMS','1','0','1'),('IoU insufficiente anche prima dei filtri','2','3','5')]):
 y=163+20*i;band(30,y,552,20,ink if not i else '#E9F3F3' if i%2 else '#F4F7F9')
 for x,s in zip([38,439,483,536],row):text(x,y+14,s,9,'B' if not i or x==536 else 'R',ink if i else '#FFFFFF')
text(30,285,'Esempi dal video locale',13,'B')
text(30,302,'Giallo continuo = revisione umana. Ciano tratteggiato = candidato grezzo. Tempi nominali.',9, 'R',muted)
for n,(i,caption) in enumerate([(6,'Buon contorno, punteggio basso'),(5,'NMS fra due riquadri deboli'),(16,'Incrocio, IoU appena sotto 0,50'),(0,'Contorno corto, piedi da verificare'),(12,'Copertura dello staff in primo piano'),(21,'Corpi sovrapposti nel gruppo')]):
 r=records[i];v=choice(r);x=30+186*(n%3);y=312+175*(n//3)
 panel(c,r,x,842-y-125,179,125)
 text(x,y+138,r['player']+'  ·  '+stamp(r['t']),9,'B')
 text(x,y+150,caption,8.2)
 text(x,y+162,'Conf. '+num(v['score'])+'    IoU '+num(v['iou']),8.3,'B',accent)
text(30,680,'La soppressione non spiega da sola nessuna perdita',12,'B')
text(30,697,'A 02:13,000 il candidato 2363 di A-8 (IoU 0,507) cede al 2443 (IoU 0,459). Si sovrappongono',9.4)
text(30,711,'per 0,686, oltre il limite NMS di 0,45. Entrambi restano sotto 0,30. La sola modifica della NMS',9.4)
text(30,725,'non recupererebbe il caso. Le occlusioni sono indizi visivi e possono coesistere con i filtri.',9.4)
band(30,741,552,78,'#E4F3EE')
text(40,759,'Prossimo intervento consigliato',10,'B',accent)
text(40,776,'Dopo la verifica dei contorni dubbi, testare un secondo passaggio mirato ad alta risoluzione',9.3)
text(40,790,'sui gruppi alla rete, a soglie invariate. Misurare recuperi, falsi positivi e costo CPU su altre',9.3)
text(40,804,'sequenze. Evitare per ora di abbassare la soglia globale o cambiare il tracker.',9.3)
c.showPage()
head(2,'I 22 casi, fotogramma per fotogramma')
text(30,92,'Per foto si esaminano 6.300 uscite e si selezionano quelle con classe prevalente persona. Si mostra',9.5)
text(30,106,'il più sicuro con IoU ≥ 0,50 dopo NMS, altrimenti il più sicuro compatibile prima dei filtri.',9.5)
text(30,120,'Se nessuno è compatibile, si mostra la massima IoU. La confidenza non certifica l’identità.',9.5)
notes=['Riquadro corto, gambe fuori','Palo, libero davanti','Riquadro più stretto','Libero davanti, bordo basso','Palo e libero vicini','Soppressore 2443','Accanto al palo','Braccio in primo piano','Palo e libero vicini','Incrocio in primo piano','Gambe coperte dal libero','Staff sul lato sinistro','Staff sovrapposto','Altro candidato utile rimasto','Corpi ravvicinati','Gruppo alla rete','Riquadro largo, incrocio','Persona davanti','Corpi ravvicinati','Due atlete affiancate','Gruppo alla rete','Parte inferiore da verificare']
def line(i,row):
 y=137+21*i;band(30,y,552,21,ink if not i else '#E9F3F3' if i%2 else '#F4F7F9')
 for x,s in zip([35,99,137,215,259,307,354],row):
  text(x,y+14,s,8.5,'B' if not i or x==99 else 'R',ink if i else '#FFFFFF')
line(0,['Tempo','ID','Esito','Indice','Conf.','IoU','Contesto visivo / verifica'])
for i,r in enumerate(records):
 v=choice(r);line(i+1,[stamp(r['t']),r['player'],kind(r),str(v['anchor']),num(v['score']),num(v['iou']),notes[i]])
text(30,648,'Dubbi da verificare sui fotogrammi adiacenti',12,'B')
for i,s in enumerate(['A 02:12,000 il riquadro di A-8 è alto 49 px e al campione successivo 83 px. Verificare se la','parte inferiore visibile è stata esclusa. Per A-17 a 10:11,333 la sagoma si confonde con lo staff.','A 27:30,667 il candidato di A-8 arriva a IoU 0,494. Piccole variazioni del contorno possono','cambiare l’esito geometrico. La confidenza resta bassa. Nessuna etichetta è stata corretta.']):
 text(30,666+i*14,s,9.5)
text(30,741,'Fonti e limiti',11,'B',accent)
for i,s in enumerate(['Replay Rust/tract già salvati e tensori originali. Modello YOLOv8n, ingresso 640 × 480 con','contenuto 640 × 360. NMS per classe a 0,45. La fascia da 0,05 serve alla sola diagnosi.','Riferimenti in pixel sul video 1280 × 720, abbinamento uno a uno a IoU ≥ 0,50. Tempo effettivo','del fotogramma = tempo nominale + 0,150 s. Nessuna nuova inferenza o assegnazione di ID.']):
 text(30,758+i*14,s,9.3)
c.save()
