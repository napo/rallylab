from pathlib import Path
from playwright.sync_api import sync_playwright
import tempfile,json
with sync_playwright() as p,tempfile.TemporaryDirectory() as tmp:
 b=p.chromium.launch(executable_path=next((Path.home()/'.cache/ms-playwright').glob('chromium_headless_shell-*/**/chrome-headless-shell')))
 pg=b.new_page(viewport={'width':1360,'height':845});errors=[]
 pg.on('pageerror',lambda e: errors.append(str(e)))
 pg.on('response',lambda r: errors.append(r.url) if r.status>=400 else None)
 pg.goto('http://127.0.0.1:8765/selezione/index.html',wait_until='networkidle')
 pg.set_default_timeout(2500)
 print(pg.inner_text('#counts'));pg.screenshot(path='/tmp/selui.png')
 pg.click('#enabled');assert '0 escluse' in pg.inner_text('#counts')
 pg.click('#draw');r=pg.locator('#photo').bounding_box()
 pg.mouse.move(r['x']+60,r['y']+65);pg.mouse.down();pg.mouse.move(r['x']+120,r['y']+135);pg.mouse.up()
 z=pg.inner_text('#zone')
 def get(k):
  with pg.expect_download() as e:pg.click('#'+k)
  dest=Path(tmp)/e.value.suggested_filename;e.value.save_as(dest);return dest
 path=get('save');pg.click('#reset');assert pg.inner_text('#zone')!=z
 pg.set_input_files('#import',path);pg.wait_for_function("s=>document.getElementById('zone').textContent===s",arg=z)
 pg.click('#reset');pg.click('#risk');print(pg.inner_text('#info'))
 assert 'frammento incerto' in pg.inner_text('#info') and 'full/7' in pg.inner_text('#info')
 assert '1 frammento incerto' in pg.inner_text('#counts')
 pg.on('dialog',lambda d:d.accept('Test temporaneo'))
 pg.click('#restore');assert 'confermata manualmente' in pg.inner_text('#info')
 pg.click('#restore')
 data=json.loads(get('audit').read_text());assert len(data['frames'])==36
 assert data['frames']==json.loads(Path(__file__).with_name('audit.json').read_text())['frames']
 for k in ['full','wide','net']:pg.select_option('#pass',k)
 for i in range(36):pg.click('#next')
 pg.wait_for_load_state('networkidle')
 assert not errors,errors
 print('UI OK');b.close()
