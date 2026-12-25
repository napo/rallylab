"""Second untouched-algorithm validation batch; old experiment remains read-only.

Delegates inference, replay, review sheets and video to the frozen first-batch
harness, changing only output directory and the predeclared source intervals.
No changes to the detector, association implementation, or its parameters.
"""
import argparse
import collections
import html
import importlib.util
import json
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'saved-work/2026-12-24-tracker-validation-02'
PREVIOUS=ROOT/'saved-work/2026-12-24-tracker-validation'
spec=importlib.util.spec_from_file_location('frozen_validation',ROOT/'scripts/validate-frozen-tracker.py')
harness=importlib.util.module_from_spec(spec);spec.loader.exec_module(harness)
harness.OUT=OUT


def lineage():
    existing={g['id']:g for g in harness.read(OUT/'lineage-review.json')} if (OUT/'lineage-review.json').exists() else {}
    events={e['id']:e for e in harness.read(OUT/'review.json')}
    groups=collections.defaultdict(list)
    for event in harness.read(OUT/'lineage-differences.json'):
        groups[(event['clip'],tuple(event['baseline_birth']),tuple(event['weak_birth']))].append(event)
    result=[]
    for _,items in groups.items():
        first=items[0]
        matches=[e for e in events.values() if e['clip']==first['clip'] and e['event']['track_id']==first['weak_track'] and e['frame']<first['frame']]
        prior=max(matches,key=lambda e:e['frame']) if matches else None
        result.append({'id':f'L{len(result)+1:02}','clip':first['clip'],'first_frame':first['frame'],'last_frame':items[-1]['frame'],
                       'observations':len(items),'baseline_track':first['baseline_track'],'weak_track':first['weak_track'],
                       'baseline_birth':first['baseline_birth'],'weak_birth':first['weak_birth'],
                       'preceding_weak_event':prior['id'] if prior else None,'local_verdict':prior['verdict'] if prior else 'uncertain',
                       'subject_type':prior.get('subject_type','uncertain') if prior else 'uncertain',
                       'scope':'Local bridge, not a global count of identity switches.'})
    for group in result:
        previous=existing.get(group['id'],{})
        for field in ('reviewed_continuity_verdict','review_note'):
            if field in previous:group[field]=previous[field]
    harness.save(OUT/'lineage-review.json',result)
    print(len(result),'lineage groups')


def report():
    import runpy
    runpy.run_path(str(OUT/'generate-report.py'),run_name='__main__')


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('action',choices=['run','events','frames','sheets','video','lineage','report'])
    a=p.parse_args().action
    ({'lineage':lineage,'report':report}.get(a) or getattr(harness,a))()
