"""Headless offline file:// smoke test. Requires Python playwright and Chromium."""
import json, tempfile, pathlib, os
from playwright.sync_api import sync_playwright
base=pathlib.Path(__file__).resolve().parent
with sync_playwright() as p:
    chromium=os.getenv('CHROMIUM','/usr/bin/chromium')
    browser=p.chromium.launch(**({} if chromium=='managed' else {'executable_path':chromium}),args=['--no-sandbox'])
    page=browser.new_page(viewport={"width":1440,"height":900},accept_downloads=True)
    errors=[]; requests=[]
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.on('request',lambda r: requests.append(r.url))
    page.goto((base/'index.html').as_uri())
    assert page.locator('#counts').inner_text()=='5 Eligible\n3 Missed\n4 Unknown'
    page.get_by_role('button',name='Docs-only PR → main, Build: Missed',exact=True).click()
    assert 'paths: no values passed paths' in page.locator('#explain').inner_text()
    obj=json.loads(page.locator('#config').input_value()); obj['scenarios'][1]['changedPaths']=['src/new.js']
    page.locator('#config').fill(json.dumps(obj));page.click('#run')
    assert page.get_by_role('button',name='Docs-only PR → main, Build: Eligible',exact=True).count()==1
    with page.expect_download() as download:
        page.click('#download')
    assert json.loads(pathlib.Path(download.value.path()).read_text())['results'][1]['checks'][0]['status']=='eligible'
    page.locator('#config').fill('{oops');page.click('#run')
    assert page.locator('#error').inner_text() and page.locator('#download').is_disabled()
    page.click('#reset')
    page.screenshot(path=str(base/'desktop.png'),full_page=True)
    page.set_viewport_size({'width':375,'height':812})
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    assert page.locator('#matrix .missed').count()==3
    page.screenshot(path=str(base/'mobile.png'),full_page=True)
    assert not errors, errors
    assert all(not u.startswith(('http://','https://')) for u in requests),requests
    browser.close()
    print('PASS: file:// browser, default matrix, selected reason, JSON edit, results download, error/reset, mobile layout, no page errors, no HTTP requests.')
