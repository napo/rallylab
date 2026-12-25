"""Score only human-closed frames. Usage: python3 evaluate.py review.json"""
from collections import Counter
from functools import lru_cache
import hashlib,json,re,sys
from pathlib import Path

HERE=Path(__file__).resolve().parent

def require(test,reason):
    if not test: raise ValueError(reason)

def references(dataset,review):
    require(review.get('schema')=='rallylab-mini-review/1','Usa il JSON esportato dalla pagina')
    require(review['dataset']==dataset['id'],'Versione del dataset diversa')
    require(len(review['frames'])==len(dataset['frames']),'Numero fotogrammi errato')
    refs=[]
    for f,source in zip(review['frames'],dataset['frames']):
        require(f.get('source_frame')==source['source_frame'],'Ordine fotogrammi errato')
        require(type(f['complete']) is bool,'Stato errato')
        if not f['complete']:
            refs.append(None)
            continue
        require(len(f['items'])>=len(source['candidates']),'Mancano bozze')
        labels=[]
        seen=set()
        for item in f['items']:
            require(item.get('source')=='human_review','Manca la revisione umana')
            kind,code=item['state'],item['id']
            require(kind in ('player','unknown','other','empty','duplicate'),'Decisione aperta')
            x,y,r,b=item['box']
            require(all(type(v) is int for v in item['box']) and 0<=x<=r-3<=1277 and 0<=y<=b-3<=717,'Coordinate errate')
            if kind=='player':
                require(re.fullmatch('[A-Z0-9][A-Z0-9_-]{0,23}',code) and code not in seen,'Codice errato o doppio')
                seen.add(code)
            else: require(code=='','Codice inatteso')
            if kind in ('player','unknown'): labels.append(item)
        refs.append(labels)
    return refs

def iou(a,b):
    x,y,r,s=a
    u,v,w,z=b
    overlap=max(0,min(r,w)-max(x,u))*max(0,min(s,z)-max(y,v))
    return overlap/((r-x)*(s-y)+(w-u)*(z-v)-overlap)

def match(labels,dets):
    boxes=[[v*d for v,d in zip(det['bbox'],[1280,720]*2)] for det in dets]
    scores=[[iou(item['box'],b) for b in boxes] for item in labels]
    # One-to-one, maximizing match count first and summed IoU second.
    @lru_cache(None)
    def best(i,used):
        if i==len(labels): return (0,0,())
        result=best(i+1,used)
        for j,value in enumerate(scores[i]):
            if value<0.5 or used&(1<<j): continue
            n,total,pairs=best(i+1,used|(1<<j))
            if (n+1,total+value)>result[:2]:
                result=(n+1,total+value,((i,j),)+pairs)
        return result
    pairs=dict(best(0,0)[2])
    ambiguous={i for i,j in pairs.items() if sum(v>=.5 for v in scores[i])>1
               or sum(row[j]>=.5 for row in scores)>1}
    return pairs,ambiguous

def score(frames,refs,pred):
    counts=Counter(dict(complete_frames=0,visible=0,misses=0,false_positives=0,
                        matched_transitions=0,id_switches=0,track_transfers=0,loss_onsets=0))
    events=[]
    previous={}
    require(len(pred)==len(frames),'Predizioni mancanti')
    for f,labels,p in zip(frames,refs,pred):
        require(abs(f['t']-p['t'])<1e-6,'Tempi diversi')
        if not f['i'] or labels is None: previous={}
        if labels is None: continue
        dets=p['detections']
        pairs,ambiguous=match(labels,dets)
        now={x['id']:dets[pairs[i]]['track_id'] if i in pairs else None
             for i,x in enumerate(labels) if x['id'] and i not in ambiguous}
        matched=[k for k,v in now.items() if v is not None and previous.get(k) is not None]
        old={v:k for k,v in previous.items() if v is not None}
        detail=dict(ambiguous_matches=[labels[i] for i in sorted(ambiguous)],
                    misses=[x for i,x in enumerate(labels) if i not in pairs],
                    false_positives=[d for j,d in enumerate(dets) if j not in pairs.values()],
                    id_switches=[dict(player=k,before=previous[k],after=now[k]) for k in matched if previous[k]!=now[k]],
                    track_transfers=[dict(track=v,before=old[v],after=k) for k,v in now.items() if v in old and old[v]!=k],
                    loss_onsets=[k for k,v in now.items() if v is None and previous.get(k) is not None])
        counts.update(complete_frames=1,visible=len(labels),matched_transitions=len(matched))
        counts.update({k:len(v) for k,v in detail.items()})
        events.append(dict(t=f['t'],pts=f['pts'],matches=now,**detail))
        previous=now
    return dict(counts=counts,frames=events)

def evaluate(review):
    data=json.loads((HERE/'dataset.json').read_text())
    key=data.pop('id')
    require(hashlib.sha256(json.dumps(data,sort_keys=True).encode()).hexdigest()==key,'Dataset alterato')
    data['id']=key
    raw=(HERE/'predictions.json').read_bytes()
    require(hashlib.sha256(raw).hexdigest()==data['predictions_sha256'],'Predizioni alterate')
    refs=references(data,review)
    if all(r is None for r in refs):return {'status':'Nessun fotogramma chiuso. Metriche sospese.'}
    return dict(dataset=key,coverage=[f['t'] for f,r in zip(data['frames'],refs) if r is not None],
                results={k:score(data['frames'],refs,p) for k,p in json.loads(raw).items()})

if __name__=='__main__':
    print(json.dumps(evaluate(json.loads(Path(sys.argv[1]).read_text())),indent=2,ensure_ascii=False))
