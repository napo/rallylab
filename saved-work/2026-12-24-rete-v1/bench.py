from pathlib import Path
import hashlib, json, time, resource, sys, subprocess, tempfile, statistics, zipfile, platform
from datetime import datetime,timezone
here=Path(__file__).resolve().parent
root=here.parents[1]
def sha(p):
 with p.open('rb') as s:return hashlib.file_digest(s,'sha256').hexdigest()
def load(p):return json.loads(p.read_bytes())
def save(p,x):p.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n')
def now():return datetime.now(timezone.utc).isoformat()
def tick():
 r=resource.getrusage(resource.RUSAGE_CHILDREN)
 return time.process_time()+r.ru_utime+r.ru_stime,time.monotonic()
def elapsed(t):
 a,b=tick();return [a-t[0],b-t[1]]
protocol=here/'protocol.json'
assert sha(protocol)=='c4dab2b4cb39d7dd27610b024dda503baf49235aba86d7d228c30c99ac7cb53c'
cfg=load(protocol)
video=Path.home()/'Desktop'/cfg['source']
model=root/'models/yolov8n.onnx'
exe=root/'engine/target/release/rallylab-cpu-crop-probe'
frozen=here.parent/'2026-12-24-diagnosi-A8-A17/RallyLab-eval-v1.zip'
def verify():
 for p,k in [(exe,'binary'),(model,'model'),(video,'sha256'),(frozen,'frozen_zip')]:assert sha(p)==cfg[k]
def overlap(u,v):
 a,b,c,d=u;e,f,g,h=v;area=max(0,min(c,g)-max(a,e))*max(0,min(d,h)-max(b,f))
 return area/((c-a)*(d-b)+(g-e)*(h-f)-area)
def fuse(full,crop):
 out=list(full)
 for det in sorted(crop,key=lambda d:-d['confidence']):
  if all(overlap(d['bbox'],det['bbox'])<cfg['nms'] for d in out):out.append(det)
 return out
def run(panel):
 verify()
 folder=here/panel;folder.mkdir(exist_ok=True)
 if panel=='additional':
  assert (here/'evaluation/metrics.json').exists()
  assert sha(here/'extra/labels.json')==(here/'extra/labels.sha256').read_text().split()[0]
 runs=[];names=list(cfg['xywh'])
 with tempfile.TemporaryDirectory() as td:
  def single(t,k):
   dst=Path(td)/'out.json'
   start=tick()
   subprocess.run([exe,video,model,str(t),str(t+cfg['duration']),str(cfg['fps']),dst,*map(str,cfg['xywh'][k])],check=True,stderr=subprocess.PIPE)
   frames=load(dst)['frames']
   people=[[x for x in f['detections'] if x['class_id']==0] for f in frames]
   timing=elapsed(start);dst.unlink()
   assert len(frames)==6 and all(abs(f['t']-t-i/3)<1e-6 for i,f in enumerate(frames))
   return frames,people,timing
  for k in names:single(cfg[panel][0],k)
  for rep in range(3):
   for j,t in enumerate(cfg[panel]):
    shift=(rep+j)%3
    order=names[shift:]+names[:shift];parts={};cost={}
    for k in order:
     frames,parts[k],cost[k]=single(t,k)
     path=folder/f'{t}-{k}.json'
     if path.exists():assert load(path)==frames
     else:save(path,frames)
    for k in ['wide','net']:
     start=tick()
     merged=[fuse(a,b) for a,b in zip(parts['full'],parts[k])]
     cost['fusion_'+k]=elapsed(start)
     cost['full+'+k]=[sum(x) for x in zip(cost['full'],cost[k],cost['fusion_'+k])]
    runs.append(dict(rep=rep,start=t,order=order,cost=cost))
    print(panel,rep,t,flush=True)
 totals={k:[[sum(r['cost'][k][col] for r in runs if r['rep']==i) for col in (0,1)] for i in range(3)] for k in cost}
 save(folder/'timing.json',dict(units=['CPU seconds','wall seconds'],protocol=sha(protocol),script=sha(Path(__file__)),finished=now(),cpu=next(l.strip() for l in Path('/proc/cpuinfo').read_text().splitlines() if l.startswith('model name')),runs=runs,totals=totals,median={k:list(map(statistics.median,zip(*v))) for k,v in totals.items()}))
if __name__=='__main__':run(sys.argv[1])
