from prepare import *
import sys,collections
sys.path.insert(0,str(base.parent/'2026-12-24-eval-mini'))
import evaluate
def run(audit,report):
 assert zipfile.ZipFile(frozen).read('evaluate.py')==Path(evaluate.__file__).read_bytes()
 doc=load(audit);raw=load(base/'inputs.json')
 assert doc['codeSHA256']==sha(base/'selection.js')
 assert len(doc['frames'])==len(raw)==36
 out={'auditSHA256':sha(audit),'groups':{},'review':[]}
 for group in ('evaluation','additional'):
  metrics=src/group/'metrics.json';rows=load(metrics)['details']
  totals=out['groups'][group]={}
  for name,method in [('full','full'),('net','full+net'),('wide','full+wide')]:
   counts=collections.Counter()
   for f,source in zip(doc['frames'],raw):
    if f['group']!=group:continue
    assert sha(metrics)==f['sourceSHA256'] and f['imageSHA256']==sha(base/f['image'])
    row=rows[f['index']];old=row['results'][method];labels=row['labels']
    assert f['t']==source['t']==row['t']
    a=f['variants'][name];items=a['all']
    expected=source['passes']
    assert len(items)==len(expected['full'])+(len(expected[name]) if name!='full' else 0)
    assert len({x['key'] for x in items})==len(items)
    for x in items:
     origin,j=x['key'].split('/')
     assert x['det']==expected[origin][int(j)]
    before=[x for x in items if not x['blocker']]
    assert [x['det'] for x in before]==old['detections']
    after=[x for x in before if x['status']=='candidate']
    assert sorted(x['key'] for x in after)==sorted(a['candidateKeys'])
    matched,amb=evaluate.match(labels,[x['det'] for x in after])
    original=set(map(int,old['matches']))
    pending={int(j):before[k]['key'] for j,k in old['matches'].items()
             if int(j) not in matched and before[k]['key'] in a['fragmentKeys']}
    lost=original-set(matched)-set(pending)
    assert set(a['evidenceKeys'])==set(a['candidateKeys'])|set(a['fragmentKeys'])
    assert not set(a['evidenceKeys']).intersection(a['excludedKeys'])
    counts.update(uncertain_fragments=len(a['fragmentKeys']),overlapping_fragments=a['summary']['overlappingFragments'],
                  pending=len(pending),exclusions=len(a['excludedKeys']))
    counts.update(visible=len(labels),tp_before=len(original),tp=len(matched),fp_before=len(old['fp']),fp=len(after)-len(matched),
      lost=len(lost),gained=len(set(matched)-original),merged=len(items)-len(before),raw=len(items),candidates=len(after),
      outside_kept=sum(x['zone']=='outside' for x in after),margin_kept=sum(x['zone']=='margin' for x in after),
      beyond_lines_matched=sum(after[k]['zone'] in ('margin','outside') for k in matched.values()),
      unknown_matched=sum(not labels[k]['id'] for k in matched),ambiguous=len(amb),
      all_edge=sum(bool(x['edge']) for x in items),station_review=sum('station_review' in x['reasons'] for x in items))
    for x in items:
     if x['status'] not in ('excluded','uncertain_fragment') and not x['edge']:continue
     ov=[evaluate.iou(l['box'],x['box']) for l in labels]
     j=max(range(len(ov)),key=ov.__getitem__)
     if not x['blocker'] and x['status'] in ('excluded','uncertain_fragment'):
      counts['excluded' if x['status']=='excluded' else 'unmerged_fragments']+=1
      counts['overlap_50']+=int(ov[j]>=.5)
      counts['any_overlap']+=int(ov[j]>0)
     out['review'].append(dict(group=group,method=method,image=f['image'],t=f['t'],key=x['key'],status=x['status'],box=x['box'],maxIoU=ov[j],nearestLabelIndex=j if ov[j]>0 else None,lost=sorted(lost),pending=[j for j,key in pending.items() if key==x['key']],blocker=x['blocker'],links=x['links']))
    assert not lost or any(x['status']=='excluded' for x in items)
   totals[method]=dict(counts)
   print(group,method,dict(counts))
 save(report,out)
if __name__=='__main__':
 run(base/(sys.argv[1] if len(sys.argv)>1 else 'audit.json'),base/(sys.argv[2] if len(sys.argv)>2 else 'results.json'))
 if len(sys.argv)==1:
  case=next(x for x in load(base/'results.json')['review'] if x['key']=='net/6' and abs(x['t']-(24*60+4/3))<1e-6)
  assert case['pending']==[0] and not case['lost']
  path=base/'inputs.js'
  path.write_text(path.read_text().split('\nvar focusCase=')[0])
  with path.open('a') as script:
   script.write('\nvar focusCase='+json.dumps({k:case[k] for k in ['image','key']})+';')
