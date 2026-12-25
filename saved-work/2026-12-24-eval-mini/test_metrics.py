import json
from evaluate import HERE,score,evaluate,match
data=json.loads((HERE/'dataset.json').read_text())
review=dict(schema='rallylab-mini-review/1',dataset=data['id'],frames=[dict(source_frame=f['source_frame'],complete=False,items=[]) for f in data['frames']])
assert 'results' not in evaluate(review)
f=review['frames'][0]
f.update(complete=True,items=[dict(state='draft',box=x['box'],id='') for x in data['frames'][0]['candidates']])
try: evaluate(review)
except ValueError: pass
else: raise AssertionError('Bozza accettata')
for x in f['items']: x.update(state='unknown',source='human_review')
assert evaluate(review)['results']['baseline']['counts']['complete_frames']==1
a=dict(id='A',box=[0,0,128,72])
b=dict(id='B',box=[128,0,256,72])
def det(x,tid):return dict(bbox=[v/s for v,s in zip(x['box'],[1280,720]*2)],track_id=tid)
pairs,ambiguous=match([a,b],[det(a,1),det(a,2)])
assert len(pairs)==1 and ambiguous=={0}
frames=[dict(i=i,t=i,pts=i+.15) for i in range(6)]
pred=[dict(t=i,detections=d) for i,d in enumerate([[det(a,1),det(b,2)],[det(a,2),det(b,1)], [det(b,1),det(b,3)],[],[det(b,7)],[det(b,8)]])]
refs=[[a,b],[a,b],[a,b],None,[b],[dict(b,id='')]]
c=score(frames,refs,pred)['counts']
assert c==dict(complete_frames=5,visible=8,misses=1,false_positives=1,ambiguous_matches=1,matched_transitions=2,id_switches=2,track_transfers=2,loss_onsets=1),c
print('Metriche sintetiche OK')
