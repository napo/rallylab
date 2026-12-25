from bench import *
from collections import Counter
import struct
sys.path.insert(0,str(here.parent/'2026-12-24-eval-mini'))
import evaluate
z=zipfile.ZipFile(frozen)
assert z.read('evaluate.py')==Path(evaluate.__file__).read_bytes()
def readz(name):return json.loads(z.read(name+'.json'))
def normalized(det):
 return (det['class_id'],det['track_id'],struct.pack('<5f',*det['bbox'],det['confidence']))
def classify(labels,ds):
 matches,amb=evaluate.match(labels,ds)
 fp=[i for i in range(len(ds)) if i not in matches.values()]
 dupl=[i for i in fp if any(overlap(labels[j]['box'],[a*b for a,b in zip(ds[i]['bbox'],[1280,720]*2)])>=cfg['match'] for j in matches)]
 return dict(matches=matches,fp=fp,duplicates=dupl,ambiguous=sorted(amb))
def measure(panel):
 folder=here/panel
 if panel=='evaluation':
  review=readz('rallylab-revisione');dataset=readz('dataset')
  labels=evaluate.references(dataset,review);assert all(labels)
  original=readz('predictions')['baseline']
 else:
  drafts=load(here/'extra/labels.json')
  assert sha(here/'extra/labels.json')==(here/'extra/labels.sha256').read_text().split()[0]
  labels=[f['items'] for f in drafts]
 totals={};seqs={};details=[]
 for j,t in enumerate(cfg[panel]):
  sets={k:load(folder/f'{t}-{k}.json') for k in cfg['xywh']}
  seqs[t]={}
  for i in range(6):
   idx=j*6+i
   refs=labels[idx]
   for s in sets.values():assert abs(s[i]['t']-t-i/3)<1e-6
   if panel=='evaluation':
    assert list(map(normalized,sets['full'][i]['detections']))==list(map(normalized,original[idx]['detections']))
    sets['full'][i]=original[idx]
   else:assert abs(drafts[idx]['t']-t-i/3)<1e-6
   one={k:[dict(d,origin=k) for d in v[i]['detections'] if d['class_id']==0] for k,v in sets.items()}
   full=one['full']
   configs={'full':full,'wide':one['wide']}
   for k in ('wide','net'):
    configs['raw+'+k]=full+one[k]
    configs['full+'+k]=fuse(full,one[k])
   row=dict(t=t+i/3,labels=refs,results={})
   for k,ds in configs.items():
    c=classify(refs,ds);pairs=c['matches']
    if k=='full':before=set(pairs)
    gains=sorted(set(pairs)-before);losses=sorted(before-set(pairs))
    stats=dict(visible=len(refs),tp=len(pairs),fn=len(refs)-len(pairs),fp=len(c['fp']),duplicates=len(c['duplicates']),gains=len(gains),losses=len(losses),rejected=(len(configs[k.replace('full+','raw+')])-len(ds)) if k.startswith('full+') else 0,ambiguous=len(c['ambiguous']),uncertain_gains=sum(refs[h].get('uncertain',False) for h in gains))
    assert len(pairs)==len(before)+len(gains)-len(losses)
    row['results'][k]=dict(**c,gains=gains,losses=losses,detections=ds)
    for store in [totals,seqs[t]]:store.setdefault(k,Counter()).update(stats)
   details.append(row)
 if panel=='evaluation':
  ref=readz('risultati')['results']['baseline']['counts']
  assert totals['full']['fp']==ref['false_positives'] and totals['full']['fn']==ref['misses']
 save(folder/'metrics.json',dict(protocol=sha(protocol),finished=now(),totals=totals,sequences=seqs,details=details))
 for k,v in totals.items():print(k,dict(v))
if __name__=='__main__':measure(sys.argv[1])
