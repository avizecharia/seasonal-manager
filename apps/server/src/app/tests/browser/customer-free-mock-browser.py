import json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
base='http://127.0.0.1:4286'
L='מה להוסיף או לתקן בדמו?'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,args=['--no-sandbox'])
 c=b.new_context(viewport={'width':390,'height':844});page=c.new_page();errors=[];outside=[];provider=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 def guard(route):
  u=route.request.url
  if not u.startswith(base+'/'):outside.append(u);route.abort();return
  if '/chat/completions' in u:provider.append(u)
  route.continue_()
 page.route('**/*',guard)
 page.goto(base+'/')
 page.get_by_label('אימייל',exact=True).fill('customer-owner@example.invalid')
 page.get_by_label('סיסמה',exact=True).fill('local-only-fixture')
 page.get_by_role('button',name='כניסה',exact=True).click()
 page.get_by_label('פתח את העוזר').click()
 page.get_by_role('button',name='הצעת לקוח מדומה',exact=True).click()
 page.get_by_role('heading',name='הצעה ללקוח חדש').wait_for()
 body=page.locator('.customer-local').inner_text()
 assert 'מוק מקומי' in body and 'Groq' not in body and 'נשלחים למודל חיצוני' not in body and 'ללא מודל' not in body,body
 assert 'במוק מקומי' in page.locator('.proposal-eyebrow').inner_text()
 def send(t):
  page.get_by_label(L).fill(t)
  with page.expect_response(lambda r:r.url.endswith('/messages') and 'customer-proposals' in r.url) as r:
   page.get_by_role('button',name='שלח לתצוגת דמה',exact=True).click()
  assert r.value.ok,r.value.text()
  return r.value.json()
 def snap(n,w=390,top=False):
  page.set_viewport_size({'width':w,'height':900 if w>720 else 844});page.wait_for_timeout(150)
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.locator('.proposal-messages').evaluate('(e,t)=>{e.scrollTop=t?0:e.scrollHeight}',top)
  page.wait_for_timeout(100)
  msgs=page.locator('.proposal-messages').inner_text()
  assert 'חיצוני' not in msgs and 'Groq' not in msgs,msgs
  page.screenshot(path='/downloads/customer-free-mock-'+n+'.png',full_page=True)
 send('תוסיף לקוח חדש בשם לקוח דמה חדש, הטלפון שלו 050-0000000 והמייל fake@example.invalid')
 expect(page.get_by_test_id('customer-name')).to_have_text('לקוח דמה חדש')
 expect(page.get_by_test_id('customer-phone')).to_have_text('050-0000000')
 expect(page.get_by_test_id('customer-email')).to_have_text('fake@example.invalid')
 snap('multi-phone');snap('multi-desktop',1280);snap('multi-desktop-top',1280,True);snap('multi-320-top',320,True)
 send('בעצם השם הוא לקוח דמה מתוקן')
 expect(page.get_by_test_id('customer-name')).to_have_text('לקוח דמה מתוקן')
 expect(page.get_by_test_id('customer-phone')).to_have_text('050-0000000')
 snap('corrected-phone');snap('corrected-320',320);snap('corrected-320-top',320,True)
 r=send('תוסיף לקוח בשם לקוח דמה קיים');assert r['preview']['issues']==['duplicate_name'],r['preview']
 snap('duplicate-phone')
 page.get_by_label('סגור את העוזר').click();page.reload();page.get_by_label('פתח את העוזר').click();page.wait_for_timeout(500)
 if page.get_by_role('button',name='כל השיחות',exact=True).count():page.get_by_role('button',name='כל השיחות',exact=True).click()
 page.locator('.assistant-conv').filter(has_text='הצעת לקוח מדומה').first.click()
 expect(page.get_by_test_id('customer-phone')).to_have_text('050-0000000');snap('reopened-320-top',320,True);snap('reopened-desktop-top',1280,True)
 assert 'במוק מקומי' in page.locator('.proposal-eyebrow').inner_text()
 r=send('בטל את ההצעה');assert r['preview'].get('cancelled') or r['preview'].get('issues') is not None
 snap('after-cancel-phone')
 Path('/downloads/customer-free-mock-browser.json').write_text(json.dumps({'mockLabelShown':True,'groqTextAbsent':True,'multiField':True,'corrected':True,'duplicateBlocked':True,'cancelExplicit':True,'pageErrors':errors,'externalRequests':outside,'providerRequests':provider},indent=2))
 assert not errors and not outside and not provider,(errors,outside,provider)
 b.close()
