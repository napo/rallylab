from panels import *
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
for name,suffix in [('R',''),('B','-Bold')]:
 pdfmetrics.registerFont(TTFont(name,'/usr/share/fonts/truetype/dejavu/DejaVuSans'+suffix+'.ttf'))
doc=load(base/'results.json')
assert doc['auditSHA256']==sha(base/'audit.json')
a=load(base/'audit.json')
assert a['config']==load(base/'config.json')
c=Canvas(str(base/'Rapporto.pdf'),pagesize=(612,842))
c.setTitle('RallyLab | Selezione delle candidate')
ink='#152F46';green='#00675B'
def txt(x,y,s,size=10,font='R',col=ink):
 assert x+pdfmetrics.stringWidth(s,font,size)<604,s
 c.setFont(font,size);c.setFillColor(col);c.drawString(x,842-y,s)
def band(x,y,w,h,col):
 c.setFillColor(col);c.rect(x,842-y-h,w,h,fill=1,stroke=0)
def lines(y,l):
 for i,s in enumerate(l):txt(30,y+14*i,s,9.5)
txt(30,34,'RALLYLAB    /    BANCO DI PROVA     •     DIAGNOSI SU IMMAGINI GIÀ STUDIATE',9,'B',green)
txt(30,68,'Selezione delle candidate dopo il rilevamento',20,'B')
lines(94,['Su Evaluation v1 il passaggio sulla rete mantiene 95 abbinamenti. Nelle bozze aggiuntive si hanno','132 abbinamenti certi e un caso da verificare. Nessun frammento aumenta il conteggio automatico.'])
for n,(group,title) in enumerate([('evaluation','Evaluation v1  /  18 foto verificate, 178 presenze'),('additional','Bozze aggiuntive  /  18 foto già studiate, 201 presenze provvisorie')]):
 y=138+132*n
 txt(30,y,title,11,'B')
 rows=[['Modalità','Certe','Framm. incerti','Escluse','Abbinate','FP']]
 for k,label in [('full','Baseline'),('full+net','Baseline + rete'),('full+wide','Baseline + ampio')]:
  s=doc['groups'][group][k]
  rows.append([label,str(s['candidates']),str(s['uncertain_fragments']),str(s['exclusions']),str(s['tp']),str(s['fp'])])
 for i,row in enumerate(rows):
  y0=y+10+21*i;band(30,y0,552,21,ink if not i else '#DBF0EA' if i==2 else '#EFF4F6')
  for x,s in zip([36,167,248,339,431,533],row):txt(x,y0+14,s,9,'B' if not i else 'R',ink if i else '#FFFFFF')
lines(384,['Certe = candidate ammesse, non identità confermate. Abbinate e falsi positivi (FP) si riferiscono','solo a queste. Fra i 13 frammenti rete, 10 in v1 e 6 nelle bozze sono sovrapposti in fusione.','Le 38 presenze senza ID in v1 restano nel rilevamento. I conteggi sono per foto, non per persona.'])
txt(30,447,'Verifica visiva delle decisioni',12,'B')
items=[next(r for r in doc['review'] if not r['blocker'] and r['status']==s and r['group']=='evaluation') for s in ('excluded','uncertain_fragment')]
items.append(next(r for r in doc['review'] if r['pending']))
for i,(r,title) in enumerate(zip(items,['Esclusa · postazione','Incerto · bordo del ritaglio','Incerto · net/6'])):
 x=30+i*186;panel(c,r['image'],r['box'],x,842-458-128,179,128,175)
 txt(x,601,title,9,'B')
 txt(x,615,f"{int(r['t']//60):02d}:{r['t']%60:06.3f}  ·  IoU max {r['maxIoU']:.3f}".replace('.',','),8.5,'R',green)
lines(638,['A 24:01,333 net/6 resta tra le evidenze (IoU 0,729 con una bozza). Il collegamento a full/7 indica','solo sovrapposizione. Il caso resta da verificare, senza attribuzione di identità né conteggio separato.','La stazione arbitrale da sola non elimina abbinamenti in nessuno dei due gruppi.'])
txt(30,698,'Regole e limiti',12,'B')
lines(718,['Calibrazione umana a 02:12, riusata assumendo camera fissa. Il centro inferiore proiettato ordina','le candidate. Anche oltre la fascia di 3 m la persona resta eleggibile. Esclusione arbitrale solo con','centro nella regione, copertura ≥ 75% e piedi oltre la fascia. I bordi interni entro 2 px richiedono','revisione. Immagini e predizioni originali conservate. Abbinamento uno a uno a IoU ≥ 0,50.','La regione è una proposta manuale modificabile. Prima di integrare servono immagini nuove e','verifica indipendente, soprattutto presso la postazione, le uscite e le sostituzioni.'])
c.save()
