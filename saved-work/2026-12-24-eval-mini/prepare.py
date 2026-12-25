"""Rebuild local review inputs from the video, archived sources and frozen CLI."""
import hashlib, json, subprocess, tempfile
from pathlib import Path
from PIL import Image

out = Path(__file__).resolve().parent
root = out.parents[1]
saved = out.parent
source = Path.home()/'Desktop/compresso.mp4'
binary = root/'engine/target/release/rallylab-tracker-validation'
model = root/'models/yolov8n.onnx'
old = Path.home()/'Downloads/rallylab-detections-reviewed.json'
current = saved/'2026-12-23-formazioni/rallylab-tracking-formazioni-recuperate.json'
focus = saved/'2026-12-24-cpu-crop/focus-review.md'
def sha(p):
    with p.open('rb') as f: return hashlib.file_digest(f,'sha256').hexdigest()
def read(p): return json.loads(p.read_text())
def save(name, value):
    (out/name).write_text(json.dumps(value, ensure_ascii=False, indent=2)+'\n')

# Visual drafts on raw RGB strips (origin 320,284). Each tuple is cx,top,width,bottom.
# Order within a row has no identity meaning. Partial bodies only where distinguishable.
rows = [
'742 24 33 155,614 45 45 132,405 51 98 180,518 68 48 148,383 31 22 80,523 29 24 77,39 42 17 94,233 46 23 98,264 30 28 120,297 36 20 74,333 29 20 72',
'742 24 33 155,614 45 45 132,411 51 97 180,518 68 48 148,381 31 30 114,532 24 29 108,45 42 14 95,233 46 23 98,264 30 28 120,299 36 20 74,334 29 20 72',
'742 24 33 155,614 45 45 132,419 51 85 180,517 63 48 148,375 31 30 114,538 24 29 108,233 46 23 98,264 30 28 120,301 36 20 73,338 29 20 72',
'743 29 43 155,609 41 45 132,409 53 89 177,509 65 43 144,370 31 31 114,543 24 27 108,74 32 17 87,233 44 24 98,262 35 33 119,302 36 21 73,340 29 24 75',
'748 32 50 155,602 40 41 131,387 51 72 165,526 59 39 144,367 30 32 115,552 24 29 108,86 33 21 90,233 31 24 96,254 42 39 121,299 31 23 76,342 30 24 81',
'765 30 36 148,606 40 41 131,378 65 62 165,552 62 48 147,374 31 47 115,565 24 28 106,110 38 43 98,214 33 26 104,232 39 25 124,297 30 24 75,341 31 25 81',
'942 38 36 129,575 18 27 105,517 38 44 155,429 41 55 180,341 44 38 149,246 44 47 154,106 36 29 100,263 31 19 77,280 34 19 106,296 33 21 111,317 30 22 107',
'919 27 40 128,575 18 27 105,518 38 44 155,409 41 55 180,322 44 51 149,244 44 62 154,90 36 23 100,265 31 20 90,279 34 22 112,299 33 23 111,319 30 20 72',
'896 32 27 128,578 18 29 105,526 38 42 155,405 41 37 180,300 44 57 149,236 37 23 154,78 36 28 100,274 31 27 112,316 33 25 111,332 30 20 108',
'870 36 47 130,583 18 29 105,542 32 43 150,400 41 37 180,290 44 45 151,222 30 18 55,69 39 14 97,274 31 27 112,316 33 25 111,332 30 20 108',
'840 36 43 130,584 18 27 105,565 32 62 147,394 41 38 179,282 44 45 151,207 44 24 155,46 35 17 97,274 31 24 112,316 33 25 111,332 30 20 108',
'811 34 27 130,580 18 25 105,592 27 36 147,392 41 38 179,290 39 45 151,203 44 24 155,39 35 25 97,274 31 24 112,316 33 25 111,332 30 20 108',
'527 29 44 140,404 48 41 135,329 35 57 148,358 31 24 123,375 30 25 115,404 23 22 57,223 25 20 107,237 14 20 106,251 21 20 99',
'527 29 44 140,414 45 40 135,351 35 33 148,381 31 27 114,404 23 24 102,223 25 20 107,237 14 20 106,251 21 20 62',
'527 29 44 140,432 45 44 135,378 35 55 148,385 31 28 114,409 23 24 114,219 25 20 107,235 19 20 94,255 21 20 58',
'527 29 44 140,446 41 38 133,400 33 35 148,385 31 28 114,425 23 32 114,216 30 18 107,230 31 18 65,255 31 21 58',
'523 29 48 140,462 41 37 136,420 33 46 151,394 31 25 114,411 31 21 112,441 23 30 114,211 30 18 107,229 31 18 82,257 31 21 58',
'523 29 48 140,476 41 47 136,439 33 33 151,397 31 25 114,421 31 21 112,457 23 30 114,211 30 18 107,229 31 18 105,257 31 21 58'
]
def build(work):
    files = {p.name:sha(p) for p in (source,binary,model,old,current,focus)}
    assert files[source.name] == read(saved/'2026-12-24-tracker-validation/protocol.json')['source']['sha256']
    assert files[binary.name] == read(saved/'2026-12-24-tracker-validation/environment.json')['binary_sha256']
    workflow = read(current)['review_wizard']['workflow']
    assert files[old.name] == read(current)['lineup_recoveries'][0]['source']['sha256']
    a = read(old)['athletes']
    people = [p for p in workflow['frames'][0]['people'] if p.get('identity') or p.get('non_player')]
    history = dict(files=files, players=a['players'], human=[o for o in a['observations'] if o['source']=='human'],
                   discarded_iou=sum(o['source']=='iou_proposal' for o in a['observations']),
                   workflow_people=people, identities=workflow['identities'], conflicts=workflow['conflicts'],
                   references=a['references'], libero_note=focus.read_text().split('## Libero confermato dall')[1].split('\n\n')[1],
                   libero_scope='Segnalazione utente riportata in focus-review.md, clip ricodificata. Nessuna maglia o geometria verificata.')
    frames=[]
    predictions={}
    (out/'frames').mkdir(exist_ok=True)
    for start in [132,610,1650]:
        cache=work/str(start)
        if not cache.exists():
            subprocess.run([binary,'infer',source,model,str(start),str(start+2),'3',cache],check=True)
            for mode in ('baseline','weak'):
                subprocess.run([binary,'replay',cache,mode,work/f'{start}-{mode}.json'],check=True)
        for mode in ('baseline','weak'):
            data=read(work/f'{start}-{mode}.json')['analysis']
            assert len(data['frames'])==6 and data['model_sha256']==files[model.name]
            predictions.setdefault(mode,[]).extend(data['frames'])
        # Verify the exact decoded source frames independently of the fps filter.
        cmd=['ffmpeg','-loglevel','error','-ss',str(start),'-i',str(source)]
        subprocess.run(cmd+['-vf','fps=3:start_time=0','-frames:v','6','-pix_fmt','rgb24','-y',str(out/f'frames/{start}-%d.png')],check=True)
        rgb=subprocess.check_output(cmd+['-vf',r'select=eq(mod(n\,20)\,9)','-fps_mode','passthrough','-frames:v','6','-pix_fmt','rgb24','-f','rawvideo','-'])
        for i in range(6):
            path=f'frames/{start}-{i+1}.png'
            n=1280*720*3
            assert Image.open(out/path).tobytes()==rgb[n*i:n*(i+1)]
            candidates=[]
            for item in rows[len(frames)].split(','):
                x,y,w,b=map(int,item.split())
                box=[int(320+x-w/2),284+y,min(1280,int(320+x+w/2)),284+b]
                candidates.append(dict(box=box,origin='assistant_visual_draft',notes=[]))
            if start==132:
                candidates[0]['notes'].extend(['Bozza near-1 provvisoria, senza maglia confermata.'] if i in (0,3,5) else [])
                candidates[3]['notes'].append('Libero in bianco segnalato dall’utente nella clip. Verificare posizione e contorno sull’originale.')
                if i==0:
                    for idx,obs in zip([1,0,2],history['human']):
                        jersey=next(p['jersey'] for p in a['players'] if p['id']==obs['athlete_id'])
                        candidates[idx]['notes'].append(f"Export umano precedente · {obs['athlete_id']} / A #{jersey}")
                    candidates[0]['notes'].append('Workflow umano · A #22. Conflitto con #24 aperto. Controlla prima di scegliere.')
                    for p in people:
                        if p.get('non_player'):
                            candidates.append(dict(box=[round(v*s) for v,s in zip(p['bbox'],[1280,720]*2)],
                              origin='historical_detection',notes=['Esclusione storica · '+p['id']+' · non in gioco']))
            frames.append(dict(start=start,i=i,t=start+i/3,pts=start+i/3+.15,source_frame=start*60+20*i+9,
                               path=path,sha256=sha(out/path),candidates=candidates))
    for mode,seq in predictions.items():
        assert all(abs(p['t']-f['t'])<1e-6 for p,f in zip(seq,frames))
    save('predictions.json',predictions)
    dataset=dict(schema='rallylab-mini/1',split='evaluation',history=history,frames=frames,
                 predictions_sha256=sha(out/'predictions.json'))
    dataset['id']=hashlib.sha256(json.dumps(dataset,sort_keys=True).encode()).hexdigest()
    save('dataset.json',dataset)
    (out/'data.js').write_text('const data = '+json.dumps(dataset,ensure_ascii=False)+';\n')
    print(len(frames),sum(len(f['candidates']) for f in frames),dataset['id'])

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:
        build(Path(tmp))
