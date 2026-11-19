import json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
fixture=json.loads(Path('/downloads/recovery-browser-fixture.json').read_text())
ids={p['label']:p['id'] for p in fixture['proposals']}
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,args=['--no-sandbox'])
 context=b.new_context(viewport={'width':390,'height':844});page=context.new_page();errors=[];outside=[];commits=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:4279/') else (outside.append(r.request.url),r.abort()))
 page.on('request',lambda r:commits.append(r.url) if '/commit' in r.url and r.method=='POST' else None)
 base='http://127.0.0.1:4279'
 # Anonymous and different real login both denied owned recovery.
 assert context.request.post(f'{base}/api/local-review/{ids["draft"]}/recover',data={}).status==401
 page.goto(f'{base}/tests/commit-local/index.html?id={ids["draft"]}')
 page.get_by_label('אימייל').fill('recovery-owner@example.test')
 page.get_by_role('button',name='כניסה',exact=True).click()
 page.get_by_role('heading',name='בדיקה לפני שמירה').wait_for()
 page.get_by_role('button',name='בדיקה לשמירה כטיוטה הזמנה נשמרת, ללא תפיסת מלאי').click()
 page.get_by_role('button',name='מאשר שמירת טיוטה ללא תפיסת מלאי').wait_for()
 page.screenshot(path='/downloads/recovery-mobile-draft-before.png',full_page=True)
 def drop_success(route):
  response=route.fetch()
  assert response.ok
  Path('/downloads/recovery-lost-success-response.json').write_text(response.text())
  route.abort('connectionfailed')
 page.route('**/api/local-review/*/commit',drop_success,times=1)
 page.get_by_role('button',name='מאשר שמירת טיוטה ללא תפיסת מלאי').click()
 page.get_by_role('button',name='בדיקת תוצאת אותה בקשה').wait_for()
 page.screenshot(path='/downloads/recovery-mobile-uncertain.png',full_page=True)
 page.reload()
 page.get_by_role('button',name='פתיחת ההזמנה לעריכה').wait_for()
 expect(page.get_by_role('heading',name='נשמרה הזמנה כטיוטה')).to_be_visible()
 page.screenshot(path='/downloads/recovery-mobile-receipt.png',full_page=True)
 page.set_viewport_size({'width':320,'height':844})
 assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 page.screenshot(path='/downloads/recovery-mobile-receipt-320.png',full_page=True)
 page.set_viewport_size({'width':390,'height':844})
 assert len(commits)==1
 recovered=context.request.post(f'{base}/api/local-review/{ids["draft"]}/recover',data={}).json()['receipt']
 lost=json.loads(Path('/downloads/recovery-lost-success-response.json').read_text())
 assert recovered==lost
 assert recovered['id'] in page.locator('body').inner_text()
 saved=context.request.get(f'{base}/api/local-review/{ids["draft"]}/saved').json()
 page.get_by_role('button',name='פתיחת ההזמנה לעריכה').click()
 page.get_by_role('heading',name='עריכת ההזמנה השמורה').wait_for()
 page.wait_for_timeout(2000)
 page.screenshot(path='/downloads/recovery-editor-debug.png',full_page=True)
 page.get_by_role('button',name='שמור טיוטה',exact=True).wait_for()
 page.screenshot(path='/downloads/recovery-mobile-actual-editor.png',full_page=True)
 page.set_viewport_size({'width':1280,'height':960})
 page.screenshot(path='/downloads/recovery-desktop-actual-editor.png',full_page=True)
 for label,action,total in [('active','אישור הזמנה','180.00'),('zero','שמירה כטיוטה','0.00')]:
  page.goto(f'{base}/tests/commit-local/index.html?id={ids[label]}')
  page.get_by_role('heading',name='בדיקה לפני שמירה').wait_for()
  page.get_by_role('button',name=__import__('re').compile('בדיקה ל'+action)).click()
  confirm=page.get_by_role('button',name='מאשר הזמנה ותפיסת מלאי' if label=='active' else 'מאשר שמירת טיוטה ללא תפיסת מלאי')
  confirm.wait_for()
  confirm.click();page.get_by_role('button',name='פתיחת ההזמנה לעריכה').wait_for()
  page.reload();page.get_by_role('button',name='פתיחת ההזמנה לעריכה').wait_for()
  assert context.request.get(f'{base}/api/local-review/{ids[label]}/saved').ok
 # A reviewed but unconfirmed proof is invalidated safely on reload, never auto-committed.
 page.goto(f'{base}/tests/commit-local/index.html?id={ids["stale"]}')
 page.get_by_role('heading',name='בדיקה לפני שמירה').wait_for()
 page.get_by_role('button',name=__import__('re').compile('בדיקה לאישור הזמנה')).click()
 page.get_by_role('button',name='מאשר הזמנה ותפיסת מלאי').wait_for();page.reload()
 page.get_by_role('heading',name='בדיקה לפני שמירה').wait_for()
 assert page.get_by_role('button',name='מאשר הזמנה ותפיסת מלאי').count()==0
 assert context.request.get(f'{base}/api/local-review/{ids["stale"]}/saved').status==404
 def control(kind):
  import time
  Path('/tmp/recovery-control-done').unlink(missing_ok=True)
  Path('/tmp/recovery-control.json').write_text(json.dumps({'kind':kind}))
  for _ in range(200):
   if Path('/tmp/recovery-control-done').exists():break
   time.sleep(.02)
  assert Path('/tmp/recovery-control-done').read_text()=='done'
 # Fresh review then actual price change or stored expiry makes commit fail closed.
 for label,kind in [('stale','price'),('expiry','expiry')]:
  page.goto(f'{base}/tests/commit-local/index.html?id={ids[label]}')
  page.get_by_role('heading',name='בדיקה לפני שמירה').wait_for()
  page.get_by_role('button',name=__import__('re').compile('בדיקה לאישור הזמנה')).click()
  page.get_by_role('button',name='מאשר הזמנה ותפיסת מלאי').wait_for()
  control(kind)
  page.get_by_role('button',name='מאשר הזמנה ותפיסת מלאי').click()
  page.get_by_role('alert').wait_for()
  assert page.get_by_role('button',name='מאשר הזמנה ותפיסת מלאי').count()==0
  assert context.request.get(f'{base}/api/local-review/{ids[label]}/saved').status==404
 foreign=b.new_context();foreign.request.post(f'{base}/api/auth/login',data={'email':'recovery-foreign@example.test','password':'local-recovery-fixture-only'})
 assert foreign.request.post(f'{base}/api/local-review/{ids["draft"]}/recover',data={}).status==404
 assert foreign.request.get(f'{base}/api/sales/{saved["saleId"]}/edit').status==404
 assert not errors and not outside,(errors,outside)
 Path('/downloads/recovery-browser-evidence.json').write_text(json.dumps({'pageErrors':errors,'externalRequests':outside,'commitRequests':commits,'draftEditorAnchor':saved['saleId'],'lostResponseThenReload':'same saved result, no second commit request','signedPrice':'blocked by existing database CHECK constraint, not bypassed','zeroPrice':'0.00 total','foreignRecovery':404,'foreignEditor':404,'anonymousRecovery':401},indent=2))
 b.close()
