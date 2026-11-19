import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
base='http://127.0.0.1:4290'
ctx=json.loads(Path('/tmp/customer-save-browser-context.json').read_text())
with sync_playwright() as pw:
 b=pw.chromium.launch(headless=True,args=['--no-sandbox'])
 c=b.new_context(viewport={'width':390,'height':844})
 c.add_cookies([{'name':'sid','value':ctx['cookie'],'url':base,'httpOnly':True,'sameSite':'Lax'}])
 page=c.new_page();errors=[];outside=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 def guard(route):
  if not route.request.url.startswith(base+'/'):
   outside.append(route.request.url);route.abort()
  else:route.continue_()
 page.route('**/*',guard)
 page.goto(base+'/')
 page.get_by_label('פתח את העוזר').click()
 conversations=page.request.get(base+'/api/assistant/conversations').json()
 target=next(i for i,c in enumerate(conversations) if c['id']==ctx['id'])
 page.locator('.assistant-conv').nth(target).click()
 expect(page.get_by_test_id('customer-name')).to_have_text(ctx.get('name','לקוח דמה בדפדפן'))
 page.get_by_role('button',name='בדוק פרטים לפני יצירה',exact=True).click()
 expect(page.get_by_role('heading',name='ליצור את הלקוח הבא?')).to_be_visible()
 def snap(name,width):
  page.set_viewport_size({'width':width,'height':900 if width>720 else 844})
  page.wait_for_timeout(100)
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  page.locator('.customer-save-panel').scroll_into_view_if_needed()
  page.screenshot(path='/downloads/customer-save-'+('managed-' if ctx.get('managed') else '')+name+'.png',full_page=True)
 snap('review-phone',390);snap('review-desktop',1280);snap('review-small',320)
 if ctx.get('managed'):
  assert 'באתר הבדיקות' in page.locator('.customer-save-panel').inner_text()
  assert 'בדיקה מקומית בלבד' not in page.locator('.customer-save-panel').inner_text()
 if ctx.get('reviewOnly'):
  b.close();raise SystemExit(0)
 # Rapid double-click still submits only one proof and cannot create a second customer.
 page.get_by_role('button',name='מאשר יצירת הלקוח',exact=True).dblclick()
 expect(page.get_by_role('heading',name='הלקוח נוצר',exact=True)).to_be_visible()
 snap('saved-phone',390)
 page.reload();page.get_by_label('פתח את העוזר').click()
 conversations=page.request.get(base+'/api/assistant/conversations').json()
 target=next(i for i,c in enumerate(conversations) if c['id']==ctx['id'])
 page.locator('.assistant-conv').nth(target).click()
 expect(page.get_by_role('heading',name='הלקוח נוצר',exact=True)).to_be_visible()
 expect(page.get_by_label('מה להוסיף או לתקן בדמו?')).to_be_disabled()
 snap('recovered-desktop',1280)
 assert not errors and not outside,(errors,outside)
 Path('/downloads/customer-save-browser.json').write_text(json.dumps({'mobileReview':True,'desktopReview':True,'smallScreen320':True,'doubleClick':True,'reopenedReceipt':True,'editingDisabledAfterSave':True,'pageErrors':errors,'externalRequests':outside},indent=2))
 b.close()
