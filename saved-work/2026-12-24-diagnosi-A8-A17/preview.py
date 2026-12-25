from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.utils import ImageReader
from io import BytesIO
from diagnosi import *
def panel(c,r,x,y,w,h,show=True):
 l,t,u,b=r['box']
 scale=h/186
 cx=(l+u)/2;cy=(t+b)/2
 X=x+w/2-cx*scale;Y=y+h/2-(720-cy)*scale
 c.saveState()
 path=c.beginPath();path.rect(x,y,w,h);c.clipPath(path,stroke=0)
 c.drawImage(ImageReader(BytesIO(z.read(r['image']))),X,Y,1280*scale,720*scale)
 if show:
  for col,box in [('#ffdf00',r['box']),('#00feff',(r['aligned'] or r['best_geometry'])['box'])]:
   l,t,u,b=box;c.setStrokeColor(col);c.setLineWidth(1.3)
   if col=='#00feff':c.setDash(4,2)
   c.rect(X+l*scale,Y+(720-b)*scale,(u-l)*scale,(b-t)*scale)
 c.restoreState()
if __name__=='__main__':
 c=Canvas('/tmp/diag-view.pdf',pagesize=(1050,1430))
 for i,r in enumerate(records):
  x=263*(i%4);y=1430-235*(1+i//4);panel(c,r,x,y,260,212)
  c.drawString(x,y+216,str(i)+' '+r['player']+' '+str(round(r['t'],3)))
 c.save()
