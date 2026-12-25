import numpy as np
from pathlib import Path
import hashlib,json,zipfile,collections
here=Path(__file__).resolve().parent
cache=Path(Path('/tmp/rally-eval-workdir').read_text().strip())
sha=lambda b:hashlib.sha256(b).hexdigest()
original=here.parent/'2026-12-24-eval-mini/RallyLab-valutazione-18-fotogrammi.zip'
snapshot=here/'RallyLab-eval-v1.zip'
if not snapshot.exists():
    with snapshot.open('xb') as f:f.write(original.read_bytes())
assert sha(snapshot.read_bytes())=='ef4a1f42df5db03ea96625dcb46daa59840e235c3c9f93f47c02f096d3116224'
snapshot.chmod(0o444)
z=zipfile.ZipFile(snapshot)
for line in z.read('SHA256SUMS').decode().splitlines():
    digest,name=line.split('  ');assert sha(z.read(name))==digest
data,review,pred,results=[json.loads(z.read(n+'.json')) for n in ('dataset','rallylab-revisione','predictions','risultati')]
assert len(review['frames'])==18 and all(f['complete'] for f in review['frames'])
def iou(boxes,box):
    a,b,c,d=box
    x,y,r,s=boxes.T
    overlap=np.maximum(0,np.minimum(c,r)-np.maximum(a,x))*np.maximum(0,np.minimum(d,s)-np.maximum(b,y))
    return overlap/((c-a)*(d-b)+(r-x)*(s-y)-overlap)
records=[]
hashes={}
for i,f in enumerate(data['frames']):
    start=f['start'];idx=f['i']
    if not idx:
        src=cache/f'{start}-baseline.json'
        hashes[src.name]=sha(src.read_bytes())
        replay=json.loads(src.read_bytes())
        assert replay['analysis']['frames']==pred['baseline'][i:i+6]
        assert replay['analysis']['model_sha256']==data['history']['files']['yolov8n.onnx']
    audit=replay['audit'][idx]
    assert audit['t']==f['t']
    raw=cache/str(start)/f'frame-{idx:02}.f32'
    hashes[str(raw.relative_to(cache))]=sha(raw.read_bytes())
    tensor=np.fromfile(raw,dtype='<f4').reshape(84,6300)
    assert np.isfinite(tensor).all()
    cx,cy,w,h=tensor[:4]
    b=np.clip(np.stack([(cx-w/2)/640,(cy-h/2-60)/360,(cx+w/2)/640,(cy+h/2-60)/360],axis=1),0,1)
    boxes=b*[1280,720,1280,720]
    person=(79-np.argmax(tensor[4:][::-1],axis=0)==0)&(b[:,2]>b[:,0])&(b[:,3]>b[:,1])
    score=tensor[4]
    pre={x['anchor']:x['detection'] for x in audit['all_candidates_before_nms'] if x['detection']['class_id']==0}
    assert set(pre)==set(np.where(person&(score>=.05))[0])
    for n,det in pre.items():
        assert abs(score[n]-det['confidence'])<1e-6 and np.allclose(b[n],det['bbox'],atol=1e-6)
    kept=[x['anchor'] for x in audit['kept_after_nms'] if x['detection']['class_id']==0]
    strong=[n for n in kept if score[n]>=.3]
    assert strong==[x['anchor'] for x in audit['strong_observations']]
    for lab in results['results']['baseline']['frames'][i]['misses']:
        if lab['id'] not in ['A-8','A-17']:continue
        ratios=iou(boxes,lab['box'])
        def detail(n):
            if n is None:return None
            return dict(anchor=int(n),score=float(score[n]),iou=float(ratios[n]),box=boxes[n].tolist(),kept=n in kept)
        def best(ids,metric):
            return detail(max(ids,key=lambda n:metric[n],default=None))
        aligned=np.where(person&(ratios>=.5))[0]
        top=best(aligned,score)
        r=dict(frame=i,t=f['t'],pts=f['pts'],image=f['path'],player=lab['id'],box=lab['box'],aligned=top,
            aligned_kept=best([n for n in kept if ratios[n]>=.5],score),
            best_geometry=best(np.where(person)[0],ratios),best_pre=best(pre,ratios),best_final=best(strong,ratios))
        if top and top['score']>=.05 and not top['kept']:
            r['blocker']=detail(next(n for n in kept if score[n]>=top['score'] and iou(boxes[[n]],boxes[top['anchor']])[0]>=.45))
        records.append(r)
assert len(records)==22
out=dict(frozen_sha256=sha(snapshot.read_bytes()),raw_sha256=hashes,misses=records)
(here/'audit.json').write_text(json.dumps(out,indent=2))
if __name__=='__main__':
    for i,r in enumerate(records):
        print(i,r['player'],round(r['t'],3),*[f"{v['score']:.4f}/{v['iou']:.3f}{'k' if v['kept'] else '-'}" if v else '—' for v in [r.get(k) for k in ('aligned','aligned_kept','best_geometry','best_pre','best_final','blocker')]])
