from prepare import *
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.units import mm
def panel(c,path,box,x,y,w,h,span):
 l,t,u,b=box;W,H=load(base/'config.json')['size']
 s=h/span;cx=(l+u)/2;cy=(t+b)/2
 X=x+w/2-cx*s;Y=y+h/2-(H-cy)*s
 c.saveState()
 pathclip=c.beginPath();pathclip.rect(x,y,w,h);c.clipPath(pathclip,stroke=0)
 c.drawImage(str(base/path),X,Y,W*s,H*s)
 c.setStrokeColor('#ffdc3d');c.setLineWidth(1.3);c.rect(X+l*s,Y+(H-b)*s,(u-l)*s,(b-t)*s)
 c.restoreState()
if __name__=='__main__':
 c=Canvas('/tmp/sel.pdf',pagesize=(990,1050))
 for i,r in enumerate(x for x in load(base/'results.json')['review'] if x['status']!='merged'):
  x=i%7*141;y=1050-(1+i//7)*148
  panel(c,r['image'],r['box'],x,y,139,130,165)
  c.setFont('Helvetica',9);c.drawString(x,y+132,f"{i} {r['method']} {r['t']:.3f}")
 c.save()
