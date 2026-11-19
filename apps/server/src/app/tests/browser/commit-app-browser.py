import json,re,time
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
fixture=json.loads(Path('/downloads/recovery-browser-fixture.json').read_text())
base='http://127.0.0.1:4279'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,args=['--no-sandbox'])
 context=b.new_context(extra_http_headers={'x-proposal-request':'1'},viewport={'width':390,'height':844});page=context.new_page();errors=[];outside=[];commits=[];created=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else (outside.append(r.request.url),r.abort()))
 page.on('request',lambda r:commits.append(r.url) if '/commit' in r.url and r.method=='POST' else None)
 page.goto(base+'/tests/commit-local/index.html?app=1')
 page.get_by_role('button',name='כניסה',exact=True).click()
 def open_launcher():
  page.get_by_role('button',name='פתח את העוזר').click()
  page.get_by_role('button',name='הצעת הזמנה מדומה',exact=True).wait_for()
 def create(label):
  open_launcher()
  with page.expect_response(lambda r:r.url.endswith('/api/assistant/proposals') and r.request.method=='POST') as response:
   page.get_by_role('button',name='הצעת הזמנה מדומה',exact=True).click()
  ident=response.value.json()['id'];created.append(ident)
  page.get_by_role('heading',name='הצעה להזמנה',exact=True).wait_for()
  for text in ['עונה עונת דמה 2026','לקוח לקוח דמה',f'הוסף 2 קרטונים של ענב דמה {label}']:
   page.get_by_label('מה להוסיף או לתקן?').fill(text)
   with page.expect_response(lambda r:r.url.endswith(f'/api/assistant/proposals/{ident}/messages')) as r:
    page.get_by_role('button',name='שלח לתצוגה',exact=True).click()
   assert r.value.ok
   expect(page.get_by_label('מה להוסיף או לתקן?')).to_have_value('')
  return ident
 draft=create('draft')
 page.get_by_label('מה להוסיף או לתקן?').scroll_into_view_if_needed()
 page.screenshot(path='/downloads/app-mobile-chat.png',full_page=True)
 page.get_by_role('button',name=re.compile('בדיקה לשמירה כטיוטה')).click()
 page.get_by_role('button',name='מאשר שמירת טיוטה ללא תפיסת מלאי').wait_for()
 page.get_by_role('button',name='מאשר שמירת טיוטה ללא תפיסת מלאי').scroll_into_view_if_needed()
 page.screenshot(path='/downloads/app-mobile-review.png',full_page=True)
 def drop(route):
  response=route.fetch();assert response.ok
  Path('/downloads/app-lost-response.json').write_text(response.text());route.abort('connectionfailed')
 page.route('**/api/assistant/proposal-save/*/commit',drop,times=1)
 page.get_by_role('button',name='מאשר שמירת טיוטה ללא תפיסת מלאי').click()
 page.get_by_role('button',name='בדיקת תוצאת אותה בקשה').wait_for()
 page.get_by_role('button',name='בדיקת תוצאת אותה בקשה').scroll_into_view_if_needed()
 page.screenshot(path='/downloads/app-mobile-uncertain.png',full_page=True)
 page.reload();open_launcher()
 page.locator('.assistant-conv').first.click()
 page.get_by_role('button',name='פתיחת ההזמנה לעריכה').wait_for()
 lost=json.loads(Path('/downloads/app-lost-response.json').read_text())
 recovered=context.request.post(f'{base}/api/assistant/proposal-save/{draft}/recover',data={}).json()['receipt']
 assert lost==recovered and lost['id'] in page.locator('body').inner_text() and len(commits)==1
 assert page.get_by_label('מה להוסיף או לתקן?').count()==0
 page.screenshot(path='/downloads/app-mobile-receipt.png',full_page=True)
 page.set_viewport_size({'width':320,'height':844})
 assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 page.screenshot(path='/downloads/app-mobile-receipt-320.png',full_page=True)
 page.set_viewport_size({'width':390,'height':844})
 saved=context.request.get(f'{base}/api/assistant/proposal-save/{draft}/saved-order').json()
 page.get_by_role('button',name='פתיחת ההזמנה לעריכה').click()
 page.get_by_role('button',name='שמור טיוטה',exact=True).wait_for()
 page.screenshot(path='/downloads/app-mobile-editor.png',full_page=True)
 for label in ['active','zero']:
  page.goto(base+'/tests/commit-local/index.html?app=1');ident=create(label)
  page.get_by_role('button',name=re.compile('בדיקה לאישור הזמנה' if label=='active' else 'בדיקה לשמירה כטיוטה')).click()
  page.get_by_role('button',name='מאשר הזמנה ותפיסת מלאי' if label=='active' else 'מאשר שמירת טיוטה ללא תפיסת מלאי').click()
  page.get_by_role('button',name='פתיחת ההזמנה לעריכה').wait_for()
  page.reload();open_launcher();page.locator('.assistant-conv').first.click()
  page.get_by_role('button',name='פתיחת ההזמנה לעריכה').wait_for()
  if label=='zero':assert '0.00' in page.locator('body').inner_text()
 # Version1 seeded legacy fixture must never acquire a review under version2 binding.
 legacy=fixture['proposals'][0]['id']
 assert context.request.post(f'{base}/api/assistant/proposal-save/{legacy}/review',data={'action':'draft','revision':2}).status==404
 assert context.request.get(f'{base}/api/assistant/proposals/{legacy}').status==409
 for label in ['stale','expiry']:
  page.goto(base+'/tests/commit-local/index.html?app=1');ident=create(label)
  page.get_by_role('button',name=re.compile('בדיקה לאישור הזמנה')).click()
  page.get_by_role('button',name='מאשר הזמנה ותפיסת מלאי').wait_for()
  if label=='stale':
   # conversation edit after review forces a fresh confirmation.
   page.get_by_label('מה להוסיף או לתקן?').fill('עדכן 1 קרטונים של ענב דמה stale')
   page.get_by_role('button',name='שלח לתצוגה',exact=True).click()
   expect(page.get_by_label('מה להוסיף או לתקן?')).to_have_value('')
   expect(page.get_by_role('button',name='מאשר הזמנה ותפיסת מלאי')).to_have_count(0)
   page.get_by_role('button',name=re.compile('בדיקה לאישור הזמנה')).click()
  page.get_by_role('button',name='מאשר הזמנה ותפיסת מלאי').wait_for()
  Path('/tmp/recovery-control-done').unlink(missing_ok=True)
  Path('/tmp/recovery-control.json').write_text(json.dumps({'kind':'price' if label=='stale' else 'expiry','conversationId':ident}))
  for _ in range(200):
   if Path('/tmp/recovery-control-done').exists():break
   time.sleep(.02)
  assert Path('/tmp/recovery-control-done').read_text()=='done'
  page.get_by_role('button',name='מאשר הזמנה ותפיסת מלאי').click();page.get_by_role('alert').wait_for()
  assert context.request.get(f'{base}/api/assistant/proposal-save/{ident}/saved-order').status==404
 foreign=b.new_context(extra_http_headers={'x-proposal-request':'1'});foreign.request.post(f'{base}/api/auth/login',data={'email':'recovery-foreign@example.test','password':'local-recovery-fixture-only'})
 assert foreign.request.post(f'{base}/api/assistant/proposal-save/{draft}/recover',data={}).status==404
 assert foreign.request.get(f'{base}/api/sales/{saved["saleId"]}/edit').status==404
 assert not errors and not outside,(errors,outside)
 Path('/downloads/app-browser-evidence.json').write_text(json.dumps({'pageErrors':errors,'externalRequests':outside,'commitRequests':commits,'createdFromLauncher':created,'sameReceipt':lost,'draftEditorAnchor':saved['saleId'],'legacyFixtureRejected':True},indent=2))
 b.close()
