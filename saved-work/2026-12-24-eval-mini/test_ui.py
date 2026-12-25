from pathlib import Path
import json,tempfile
from playwright.sync_api import sync_playwright
with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
    shell=next((Path.home()/'.cache/ms-playwright').glob('chromium_headless_shell-*/**/chrome-headless-shell'),None)
    b=p.chromium.launch(executable_path=shell)
    page=b.new_page(viewport={'width':1360,'height':940})
    errors=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('dialog',lambda d:d.accept())
    page.goto(Path(__file__).with_name('index.html').resolve().as_uri())
    page.set_default_timeout(2500)
    page.screenshot(path='/tmp/mini-review-screen.png')
    assert '#22' in page.inner_text('#notes')
    page.fill('#identity','A-22');page.click('#confirm')
    page.click('#todo');page.fill('#identity','A-22');page.click('#confirm')
    assert 'univoco' in page.inner_text('#status')
    page.click('#libero');assert 'Libero' in page.inner_text('#notes')
    page.click('#unknown');page.click('#add')
    rect=page.locator('#scene').bounding_box()
    page.mouse.move(rect['x']+40,rect['y']+100);page.mouse.down()
    page.mouse.move(rect['x']+85,rect['y']+170,steps=6);page.mouse.up()
    page.click('#other')
    with page.expect_download() as download:page.click('#export')
    path=Path(tmp)/'test.json';download.value.save_as(path)
    s=json.loads(path.read_text())
    assert s['frames'][4]['items'][-1]['state']=='other'
    assert s['frames'][4]['items'][3]['state']=='unknown'
    assert len(s['frames'][4]['items'])==12
    page.reload();assert 'A-22' in page.inner_text('#label')
    page.click('#reset');page.set_input_files('#file',path)
    page.wait_for_function("document.querySelector('#label').textContent.includes('A-22')")
    for _ in range(13):
        page.click('#todo');page.click('#empty')
    page.select_option('#clip','0');page.click('#complete')
    assert '1/18' in page.inner_text('#progress')
    page.click('#reset');assert '0/18' in page.inner_text('#progress')
    page.click('#undo');assert '1/18' in page.inner_text('#progress')
    with page.expect_download() as download:page.click('#export')
    download.value.save_as(path)
    from evaluate import evaluate
    assert evaluate(json.loads(path.read_text()))['coverage']==[132]
    page.click('#libero');page.locator('#strip button').last.click()
    assert 'Libero' in page.inner_text('#notes')
    assert not errors,errors
    b.close()
    print('UI OK')
