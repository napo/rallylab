import json,os
os.environ['MPLCONFIGDIR']='/tmp/rallylab-cpu-matplotlib'
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Rectangle
from PIL import Image
p=Path(__file__).resolve().parent;out=p/'context';out.mkdir(exist_ok=True)
m=json.load(open(p/'machine-summary.json'));c=m['clips'][2];d=json.load(open(p/c['performance']['weak']['path']))['analysis']['frames']
for track,indices,roi in [(39,range(16,24),(770,240,970,470)),(85,range(34,44),(900,280,1090,480))]:
 fig,axs=plt.subplots(2,5,figsize=(17,9))
 for ax,i in zip(axs.flat,indices):
  ax.imshow(Image.open(p/'frames'/'F'/f'{i+1:03}.jpg'))
  for det in d[i]['detections']:
   if det['class_id']!=0:continue
   x,y,x2,y2=[a*b for a,b in zip(det['bbox'],[1280,720,1280,720])];target=det['track_id']==track
   ax.add_patch(Rectangle((x,y),x2-x,y2-y,fill=False,color='red' if target else 'cyan',linewidth=2 if target else .6))
   ax.text(x,y,f"T{det['track_id']} {det['confidence']:.2f}",fontsize=6,color='red' if target else 'blue',clip_on=True)
   if target:print(track,i,d[i]['t'],det)
  ax.set_xlim(roi[0],roi[2]);ax.set_ylim(roi[3],roi[1]);ax.set_title(f"F {i} · {d[i]['t']:.3f}s");ax.axis('off')
 for ax in axs.flat[len(list(indices)):]:ax.axis('off')
 fig.tight_layout();fig.savefig(out/f'F-T{track}.jpg',dpi=120);plt.close(fig)
