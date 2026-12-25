from pathlib import Path
exec(Path(__file__).with_name('render-lineages.py').read_text().split('for page in range')[0])
for k,track,baseids,indices,roi in [('F',85,[87,99],[36,37,38,39,40],(915,290,1070,465)),('F',39,[40,48],[17,18,19,20,21],(780,250,930,450)),('D',61,[76],[48,49,51,52,53],(225,270,360,485))]:
 fig,axs=plt.subplots(2,5,figsize=(15,8))
 for row,mode in enumerate(['baseline','weak']):
  for ax,i in zip(axs[row],indices):
   ax.imshow(Image.open(p/'frames'/k/f'{i+1:03}.jpg'))
   for d in data[k][mode][i]['detections']:
    if d['class_id']!=0:continue
    x,y,a,b=[v*s for v,s in zip(d['bbox'],[1280,720,1280,720])];target=d['track_id'] in (baseids if mode=='baseline' else [track])
    ax.add_patch(Rectangle((x,y),a-x,b-y,fill=False,color='red' if target else 'cyan',linewidth=1.6 if target else .6));ax.text(x,y,f"T{d['track_id']} {d['confidence']:.2f}",fontsize=7,color='red' if target else 'blue',clip_on=True)
   ax.set_xlim(roi[0],roi[2]);ax.set_ylim(roi[3],roi[1]);ax.axis('off');ax.set_title(f"{mode} · {data[k][mode][i]['t']:.3f}s",fontsize=9)
 fig.tight_layout();fig.savefig(p/'context'/f'{k}-T{track}-comparison.jpg',dpi=120);plt.close(fig)
fig,axs=plt.subplots(3,3,figsize=(15,9))
for ax,i in zip(axs.flat,[0,9,18,27,36,45,54,63,72]):
 ax.imshow(Image.open(p/'frames'/'D'/f'{i+1:03}.jpg'));ax.axis('off');ax.set_title(f'D · {3600+i/3:.3f}s')
fig.tight_layout();fig.savefig(p/'context'/'D-boundary.jpg',dpi=105);plt.close(fig)
