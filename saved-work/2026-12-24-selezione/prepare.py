from pathlib import Path
import json, hashlib, shutil, zipfile
base=Path(__file__).resolve().parent
src=base.parent/'2026-12-24-rete-v1'
frozen=base.parent/'2026-12-24-diagnosi-A8-A17/RallyLab-eval-v1.zip'
cal=base.parent/'2026-12-23-formazioni/rallylab-tracking-formazioni-recuperate.json'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def load(p):return json.loads(p.read_bytes())
def save(p,v):p.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
def prepare():
 protocol=load(src/'protocol.json')
 assert sha(src/'protocol.json')==(src/'protocol.sha256').read_text().split()[0]
 assert sha(frozen)==protocol['frozen_zip']
 z=zipfile.ZipFile(frozen)
 data=json.loads(z.read('dataset.json'))
 assert sha(cal)==data['history']['files'][cal.name]
 assert data['history']['files'][protocol['source']]==protocol['sha256']
 a=load(cal);assert a['video_name']==protocol['source']
 config=dict(**load(base/'policy.json'),size=[a['width'],a['height']],calibration=a['review_wizard']['workflow']['frames'][0]['calibration'],calibrationFile=cal.name,calibrationSHA256=sha(cal),videoSHA256=protocol['sha256'],regions=protocol['xywh'],fusionIoU=protocol['nms'],modelSHA256=protocol['model'])
 rows=[];images=base/'frames';images.mkdir(exist_ok=True)
 extra=load(src/'extra/labels.json')
 assert sha(src/'extra/labels.json')==(src/'extra/labels.sha256').read_text().split()[0]
 for group in ('evaluation','additional'):
  metrics=src/group/'metrics.json';m=load(metrics)
  assert m['protocol']==sha(src/'protocol.json')
  for i,f in enumerate(m['details']):
   if group=='evaluation':
    ref=data['frames'][i];img=z.read(ref['path'])
   else:
    ref=extra[i];img=(src/'extra'/ref['image']).read_bytes()
   assert abs(ref['t']-f['t'])<1e-6 and hashlib.sha256(img).hexdigest()==ref['sha256']
   dest=images/f'{len(rows):02d}.png';dest.write_bytes(img)
   sets=f['results'];full=sets['full']['detections']
   passes={'full':full}
   for k in ('net','wide'):
    raw=sets['raw+'+k]['detections']
    assert raw[:len(full)]==full
    passes[k]=raw[len(full):]
   rows.append(dict(group=group,index=i,t=f['t'],image='frames/'+dest.name,imageSHA256=ref['sha256'],source=group+'/metrics.json',sourceSHA256=sha(metrics),passes=passes))
 save(base/'config.json',config)
 save(base/'inputs.json',rows)
 (base/'inputs.js').write_text('const initial='+json.dumps(config,ensure_ascii=False)+', framesData='+json.dumps(rows)+';')
if __name__=='__main__':prepare()
