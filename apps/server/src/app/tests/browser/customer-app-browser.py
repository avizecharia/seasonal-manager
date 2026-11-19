import sys,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
measurements=[]
phase=sys.argv[1];base='http://127.0.0.1:4286' if phase=='before' else 'http://127.0.0.1:3001'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True,args=['--no-sandbox'])
 c=b.new_context(viewport={'width':390,'height':844});page=c.new_page();errors=[];outside=[];provider=[];business=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 def guard(route):
  url=route.request.url
  if not url.startswith(base+'/'):outside.append(url);route.abort();return
  if '/api/customers' in url and route.request.method!='GET':business.append(url)
  if '/chat/completions' in url:provider.append(url)
  route.continue_()
 page.route('**/*',guard)
 page.goto(base+'/')
 page.get_by_label('אימייל',exact=True).fill('customer-owner@example.invalid')
 page.get_by_label('סיסמה',exact=True).fill('local-only-fixture')
 page.get_by_role('button',name='כניסה',exact=True).click()
 page.get_by_label('פתח את העוזר').click()
 page.get_by_role('button',name='הצעת לקוח מדומה',exact=True).wait_for()
 def send(text):
  page.get_by_label('מה להוסיף או לתקן בדמו?').fill(text)
  with page.expect_response(lambda r:'/api/assistant/customer-proposals/' in r.url and r.url.endswith('/messages')) as response:
   page.get_by_role('button',name='שלח לתצוגת דמה',exact=True).click()
  assert response.value.ok,response.value.text()
  expect(page.get_by_label('מה להוסיף או לתקן בדמו?')).to_have_value('')
  return response.value.json()
 def snap(name,width=390,composer=False):
  page.set_viewport_size({'width':width,'height':900 if width>720 else 844})
  if composer:page.get_by_label('מה להוסיף או לתקן בדמו?').scroll_into_view_if_needed()
  else:page.locator('.assistant-body').evaluate('(e)=>e.scrollTop=0')
  page.wait_for_timeout(100)
  metrics=page.locator('.customer-local').evaluate("""e=>[e,...e.querySelectorAll('header,header p,.customer-demo-note,.proposal-grid,.proposal-preview,.proposal-conversation,dd,li')].map(n=>({tag:n.tagName,cls:n.className,sw:n.scrollWidth,cw:n.clientWidth,box:{left:n.getBoundingClientRect().left,right:n.getBoundingClientRect().right},display:getComputedStyle(n).display,whiteSpace:getComputedStyle(n).whiteSpace,minWidth:getComputedStyle(n).minWidth}))""")
  measurements.append({'name':name,'width':width,'metrics':metrics})
  Path('/downloads/customer-layout-'+phase+'.json').write_text(json.dumps(measurements,indent=2))
  assert all(m['sw']<=m['cw']+1 for m in metrics),metrics
  fragments=page.locator('.customer-local').evaluate("""e=>{const host=e.getBoundingClientRect(),walker=document.createTreeWalker(e,NodeFilter.SHOW_TEXT),bad=[];let n;while(n=walker.nextNode()){if(!n.textContent.trim()||n.parentElement.closest('.sr-only,details:not([open]) > :not(summary)'))continue;const r=document.createRange();r.selectNodeContents(n);for(const box of r.getClientRects()){if(box.width&& (box.left<host.left-1||box.right>host.right+1))bad.push({text:n.textContent.slice(0,40),left:box.left,right:box.right});}}return bad;}""")
  assert not fragments,fragments
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.screenshot(path='/downloads/customer-app-'+name+'.png',full_page=True)
 if phase=='before':
  with page.expect_response(lambda r:r.url.endswith('/api/assistant/customer-proposals') and r.request.method=='POST') as response:
   page.get_by_role('button',name='הצעת לקוח מדומה',exact=True).click()
  ident=response.value.json()['id']
  page.get_by_role('heading',name='הצעה ללקוח חדש').wait_for()
  page.get_by_text('דוגמאות לבדיקה',exact=True).click()
  page.get_by_role('button',name='איסוף פרטי דמה',exact=True).click()
  with page.expect_response(lambda r:r.url.endswith(f'/customer-proposals/{ident}/messages')):
   page.get_by_role('button',name='שלח לתצוגת דמה',exact=True).click()
  expect(page.get_by_test_id('customer-name')).to_have_text('לקוח דמה חדש')
  expect(page.get_by_test_id('customer-email')).to_have_text('fake@example.invalid')
  page.get_by_text('דוגמאות לבדיקה',exact=True).click()
  snap('collected-phone');snap('collected-desktop',1280)
  r=send('שם: לקוח דמה קיים');assert r['preview']['issues']==['duplicate_name']
  snap('duplicate-phone');snap('duplicate-desktop',1280)
  def lose_response(route):
   response=route.fetch();assert response.ok
   Path('/downloads/customer-app-lost-response.json').write_text(response.text())
   route.abort('connectionfailed')
  page.route('**/api/assistant/customer-proposals/*/messages',lose_response,times=1)
  page.get_by_label('מה להוסיף או לתקן בדמו?').fill('שם: לקוח דמה מתוקן')
  page.get_by_role('button',name='שלח לתצוגת דמה',exact=True).click()
  page.get_by_role('alert').filter(has_text='התיקון לא הושלם').wait_for()
  # Real durable adapter must retain the same key, not create a second turn.
  recovered=send('שם: לקוח דמה מתוקן')
  assert recovered==json.loads(Path('/downloads/customer-app-lost-response.json').read_text())
  send('מחק את המייל')
  expect(page.get_by_test_id('customer-email')).to_have_text('לא נמסר')
  expect(page.get_by_test_id('customer-phone')).to_have_text('050-0000000')
  snap('corrected-phone');snap('corrected-320',320);snap('composer-phone',390,True)
  before=c.request.get(base+f'/api/assistant/customer-proposals/{ident}').json()
  r=send('שמור');assert r['preview']==before['preview']
  page.get_by_label('סגור את העוזר').click();page.get_by_label('פתח את העוזר').click()
  expect(page.get_by_test_id('customer-name')).to_have_text('לקוח דמה מתוקן')
  page.get_by_role('button',name='כל השיחות',exact=True).click()
  # Actual server metadata dispatch, no test-created UI rows.
  page.locator('.assistant-conv').filter(has_text='הצעת לקוח מדומה').first.click()
  expect(page.get_by_test_id('customer-name')).to_have_text('לקוח דמה מתוקן')
  assert page.get_by_label('מה להוסיף או לתקן?').count()==0
  page.reload();page.get_by_label('פתח את העוזר').click();page.locator('.assistant-conv').filter(has_text='הצעת לקוח מדומה').first.click()
  expect(page.get_by_test_id('customer-phone')).to_have_text('050-0000000')
  Path('/downloads/customer-app-browser.json').write_text(json.dumps({'id':ident,'collected':True,'duplicateBlocked':True,'corrected':True,'emailClearedPhonePreserved':True,'closeReopen':True,'reloadReopen':True,'saveTextNoOp':True,'lostResponseRetrySameSnapshot':True,'pageErrors':errors,'externalRequests':outside},ensure_ascii=False,indent=2))
 else:
  ident=json.loads(Path('/downloads/customer-app-browser.json').read_text())['id']
  listing=c.request.get(base+'/api/assistant/conversations').json();entry=next(x for x in listing if x['id']==ident);assert entry['kind']=='customer_proposal'
  page.locator('.assistant-conv').filter(has_text='הצעת לקוח מדומה').first.click()
  expect(page.get_by_test_id('customer-name')).to_have_text('לקוח דמה מתוקן');expect(page.get_by_test_id('customer-email')).to_have_text('לא נמסר')
  snap('new-process-reopened-phone');snap('new-process-reopened-desktop',1280)
  # Layout-only stress, not a business or persisted proposal mutation.
  originals=page.locator('.customer-local header p,.customer-local .customer-demo-note,.customer-local dd').all_text_contents()
  page.locator('.customer-local header p,.customer-local .customer-demo-note,.customer-local dd').evaluate_all("els=>els.forEach(e=>e.textContent='FAKELAYOUTTOKEN'.repeat(18))")
  snap('long-token-desktop',1280);snap('long-token-phone',390);snap('long-token-320',320)
  page.locator('.customer-local header p,.customer-local .customer-demo-note,.customer-local dd').evaluate_all('(els,texts)=>els.forEach((e,i)=>e.textContent=texts[i])',originals)

  send('טלפון: 050-2222222');expect(page.get_by_test_id('customer-phone')).to_have_text('050-2222222')
  page.get_by_role('button',name='כל השיחות',exact=True).click()
  page.on('dialog',lambda dialog:dialog.accept())
  row=page.locator('.assistant-list li').filter(has_text='הצעת לקוח מדומה').first
  row.get_by_role('button',name='מחק את השיחה הצעת לקוח מדומה').click()
  expect(page.locator('.assistant-conv').filter(has_text='הצעת לקוח מדומה')).to_have_count(0)
  assert c.request.get(base+f'/api/assistant/customer-proposals/{ident}').status==404
  Path('/downloads/customer-app-browser-after.json').write_text(json.dumps({'id':ident,'newServerProcessReopened':True,'newTurnAfterRestart':True,'deletedFromActualLauncher':True,'pageErrors':errors,'externalRequests':outside,'businessCustomerMutationRequests':business,'providerRequests':provider},ensure_ascii=False,indent=2))
 assert not errors and not outside and not provider and not business,(errors,outside,provider,business)
 b.close()
