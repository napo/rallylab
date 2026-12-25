from prepare import *
import zipfile
target=base.parent/'2026-12-24-eval-mini/selezione'
target.mkdir(exist_ok=True)
paths=[base/n for n in ('selection.js','ui.js','inputs.js','index.html','config.json','results.json','audit.json','Rapporto.pdf','README.md') if (base/n).exists()]+list(sorted((base/'frames').glob('*.png')))
for p in paths:
 dst=target/p.relative_to(base);dst.parent.mkdir(exist_ok=True)
 if not dst.exists() or sha(dst)!=sha(p):shutil.copyfile(p,dst)
if (base/'Rapporto.pdf').exists():
 paths+=[base/n for n in ('tests.cjs','run.cjs','package.json','inputs.json','policy.json','prepare.py','check.py','panels.py','report.py','publish.py')]
 sums=''.join(sha(p)+'  '+p.relative_to(base).as_posix()+'\n' for p in paths)
 (base/'SHA256SUMS').write_text(sums)
 dest=target.parent/'RallyLab-selezione.zip'
 with zipfile.ZipFile(dest,'w',zipfile.ZIP_DEFLATED) as z:
  for p in paths+[base/'SHA256SUMS']:z.write(p,p.relative_to(base).as_posix())
 with zipfile.ZipFile(dest) as z:
  assert z.testzip() is None
  for line in sums.splitlines():
   digest,name=line.split('  ');assert hashlib.sha256(z.read(name)).hexdigest()==digest
 print(sha(dest),sha(base/'Rapporto.pdf'))
