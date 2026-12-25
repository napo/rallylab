import json,os,math
os.environ['MPLCONFIGDIR']='/tmp/rallylab-cpu-matplotlib'
from pathlib import Path
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Rectangle
from PIL import Image
p=Path(__file__).resolve().parent;out=p/'lineage-sheets';out.mkdir(exist_ok=True)
m=json.load(open(p/'machine-summary.json'));data={c['clip']['id']:{mode:json.load(open(p/c['performance'][mode]['path']))['analysis']['frames'] for mode in ['baseline','weak']} for c in m['clips']};events={e['id']:e for e in json.load(open(p/'review.json'))};groups=json.load(open(p/'lineage-review.json'))
for page in range(math.ceil(len(groups)/6)):
 sub=groups[page*6:page*6+6];fig,axs=plt.subplots(len(sub),4,figsize=(15,2.4*len(sub)),squeeze=False)
 for row,g in enumerate(sub):
  ev=events.get(g['preceding_weak_event']);k=g['clip'];track=g['weak_track'];indices=[ev['before'] if ev else max(0,g['first_frame']-2),ev['frame'] if ev else max(0,g['first_frame']-1),g['first_frame'],g['last_frame']]
  boxes=[x['bbox'] for i in indices for x in data[k]['weak'][i]['detections'] if x['track_id']==track]
  x1=max(0,min(b[0] for b in boxes)*1280-45);x2=min(1280,max(b[2] for b in boxes)*1280+45);y1=max(0,min(b[1] for b in boxes)*720-35);y2=min(720,max(b[3] for b in boxes)*720+35)
  for col,i in enumerate(indices):
   ax=axs[row,col];ax.imshow(Image.open(p/'frames'/k/f'{i+1:03}.jpg'))
   for d in data[k]['weak'][i]['detections']:
    if d['class_id']!=0:continue
    x,y,a,b=[v*s for v,s in zip(d['bbox'],[1280,720,1280,720])];target=d['track_id']==track
    ax.add_patch(Rectangle((x,y),a-x,b-y,fill=False,color='red' if target else 'cyan',linewidth=1.5 if target else .6));ax.text(x,y,f"T{d['track_id']}",fontsize=6,color='red' if target else 'blue',clip_on=True)
   ax.set_xlim(x1,x2);ax.set_ylim(y2,y1);ax.axis('off');ax.set_title(f"{['Prima','Debole','Primo ritorno forte','Ultimo forte'][col]} {data[k]['weak'][i]['t']:.3f}s",fontsize=9)
  axs[row,0].text(-.04,.5,f"{g['id']} {k} T{track} {g['reviewed_continuity_verdict']}",rotation=90,transform=axs[row,0].transAxes,ha='right',va='center',fontsize=8)
 fig.tight_layout();fig.savefig(out/f'page-{page+1:02}.jpg',dpi=105);plt.close(fig)
