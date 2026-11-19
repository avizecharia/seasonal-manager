import json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
base='http://127.0.0.1:4279'
evidence=json.loads(Path('/downloads/app-browser-evidence.json').read_text());ident=evidence['createdFromLauncher'][2]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,args=['--no-sandbox'])
 c=b.new_context(viewport={'width':390,'height':844});page=c.new_page();page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
 page.goto(base+'/tests/commit-local/index.html?app=1');page.get_by_role('button',name='כניסה',exact=True).click();page.get_by_role('button',name='פתח את העוזר').click()
 listing=c.request.get(base+'/api/assistant/conversations').json();index=next(i for i,v in enumerate(listing) if v['id']==ident)
 page.locator('.assistant-conv').nth(index).click();page.get_by_role('button',name='פתיחת ההזמנה לעריכה').wait_for()
 expect(page.get_by_role('heading',name='נשמרה הזמנה כטיוטה')).to_be_visible();assert page.get_by_label('מה להוסיף או לתקן?').count()==0
 page.screenshot(path='/downloads/app-gate-off-process-restart-receipt.png',full_page=True)
 page.get_by_role('button',name='פתיחת ההזמנה לעריכה').click();page.get_by_role('button',name='שמור טיוטה',exact=True).wait_for()
 page.screenshot(path='/downloads/app-gate-off-process-restart-editor.png',full_page=True)
 b.close()
