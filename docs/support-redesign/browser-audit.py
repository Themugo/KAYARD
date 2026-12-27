"""Local-only browser audit. All API responses are explicit fixtures; no hosted state is used."""
import argparse, json
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright, expect
p=argparse.ArgumentParser()
p.add_argument('--url', default='http://127.0.0.1:4179')
p.add_argument('--out', default='support-evidence')
p.add_argument('--chromium',default='/usr/bin/chromium')
args=p.parse_args(); base=args.url.rstrip('/')
assert urlparse(base).hostname in ['localhost','127.0.0.1']
out=Path(args.out); out.mkdir(parents=True,exist_ok=True)
USER='00000000-0000-4000-8000-000000000001'; TEAM='00000000-0000-4000-8000-000000000002'; CID='00000000-0000-4000-8000-000000000004'; REF='00000000-0000-4000-8000-000000000009'
DATE='2026-12-27T07:00:00.000Z'; CASE='SUP-2026-000123'
summary=dict(id=CID,ticketNumber=CASE,category='inspection',subject='Inspection appointment question',status='open',createdAt=DATE,updatedAt=DATE,resolvedAt=None,rated=False,messageCount=1,references=[dict(kind='inspection',id=REF)])
customer=dict(summary,description='Please help me check the appointment details for my inspection.',messages=[dict(id='m1',from_='support',content='We are reviewing your request.',createdAt=DATE)],rating=None,ratingComment=None,canReply=True,canRate=False,expectations=dict(firstResponseMinutes=None,resolutionMinutes=None))
customer['messages'][0]['from']=customer['messages'][0].pop('from_')
team=[dict(id=USER,name='Fixture agent',role='technical_support'),dict(id=TEAM,name='Fixture escalation agent',role='technical_support')]
staff=dict(summary,priority='medium',customer=dict(id='fixture-customer',name='Fixture customer',role='user'),assignedTo=None,escalatedTo=None,firstResponseAt=DATE,rowVersion=1,awaitingStaff=True,description=customer['description'],messages=[dict(id='m1',kind='customer',internal=False,senderName='Fixture customer',content=customer['description'],createdAt=DATE),dict(id='m2',kind='staff',internal=True,senderName='Fixture agent',content='Private case note',createdAt=DATE)],resolutionNote=None,rating=None,ratingComment=None,reopenCount=0)
categories=[dict(value='marketplace',label='Buying or listing a vehicle',reference='vehicle'),dict(value='inspection',label='Inspections',reference='inspection'),dict(value='auction',label='Auctions and bidding',reference='auction'),dict(value='escrow',label='Escrow and payment protection',reference='escrow'),dict(value='technical',label='Something is not working',reference=None)]
def setup(browser,w,h,theme='light',role=None):
 ctx=browser.new_context(viewport=dict(width=w,height=h),color_scheme=theme,reduced_motion='reduce',service_workers='block')
 ctx.add_init_script(f"localStorage.setItem('kayard_theme_preference',{json.dumps(theme)});")
 page=ctx.new_page(); errors=[]; visits=[]; external=[]; http=[]; state=dict(customer=json.loads(json.dumps(customer)),staff=json.loads(json.dumps(staff)),created=False)
 def route(r):
  u=urlparse(r.request.url); path=u.path; method=r.request.method
  if '/api/' in path:
   visits.append([method,path])
   def send(**data): return r.fulfill(json=dict(success=True,**data))
   if '/auth/me' in path or '/auth/session' in path or '/auth/refresh' in path:
    if not role: return r.fulfill(status=401,json=dict(success=False,message='Unauthenticated fixture'))
    return send(user=dict(id=USER,name='Fixture account',email='fixture@example.test',role=role,emailVerified=True,approved=True,status='active'))
   if 'csrf' in path: return send(csrfToken='fixture-token-0123456789abcdef0123456789abcdef')
   if path.endswith('/analytics/collect'): return send(accepted=True)
   if path.endswith('/cms/faqs'): return send(data=[])
   if path.endswith('/support/config'): return send(categories=categories,reopenWindowDays=7,attachments=False)
   if path.endswith('/support/my-tickets'): return send(cases=[state['customer']] if state['created'] else [],total=int(state['created']))
   if path.endswith('/support') and method=='POST':
    body=r.request.post_data_json; assert body['idempotencyKey'] and body['category']=='inspection'
    state['created']=True; state['customer'].update(subject=body['subject'],description=body['description'])
    return send(case=state['customer'],referenceLinked=bool(body.get('reference')),deduplicated=False)
   if '/support/staff/' in path:
    s=state['staff']; cap='oversight' if role=='admin' else 'agent'
    if path.endswith('/queue'): return send(cases=[s],total=1,limit=25,offset=0,capability=cap)
    if path.endswith('/metrics'): return send(metrics=dict(total=1,windowDays=30,slaConfigured=False,byStatus={'open':1},byCategory={'inspection':1},openBacklog=1,unassignedOpen=int(not s['assignedTo']),awaitingFirstResponse=1,medianFirstResponseMinutes=None,medianResolutionMinutes=None,firstResponseWithinTarget=None,resolutionWithinTarget=None,averageRating=None,ratedCount=0))
    if path.endswith('/team'): return send(staff=team if cap=='agent' else [])
    if cap=='oversight':
     assert method=='GET' and parse_qs(u.query).get('reason')
     return send(case=dict(s,readOnly=True,messages=[m for m in s['messages'] if not m['internal']],resolutionNote=None),capability=cap)
    if method=='PATCH':
     b=r.request.post_data_json
     assert b['expectedVersion']==s['rowVersion']
     if 'assignedTo' in b: s['assignedTo']=next((a for a in team if a['id']==b['assignedTo']),None)
     if 'escalatedTo' in b: s['escalatedTo']=next(a for a in team if a['id']==b['escalatedTo'])
     s.update({k:v for k,v in b.items() if k in ['status','priority','resolutionNote']}); s['rowVersion']+=1
    elif method=='POST':
     b=r.request.post_data_json; s['messages'].append(dict(id='new',kind='staff',internal=b['isInternal'],senderName='Fixture agent',content=b['content'],createdAt=DATE)); s['rowVersion']+=1
    return send(case=s,capability=cap)
   if '/support/'+CID in path:
    c=state['customer']
    if path.endswith('/messages'):
     c['messages'].append({'id':'m2','from':'you','content':r.request.post_data_json['content'],'createdAt':DATE}); return send(case=c,reopened=False)
    return send(case=c)
   if 'admin/public/config' in path:
    cfg=dict(heroFeaturedMode='all',heroCarIds=[],heroPresentation=dict(tickerEnabled=False)); return send(config=cfg,data=cfg)
   if method not in ['GET','OPTIONS'] and not ('preferences' in path or 'popularity' in path):
    return r.fulfill(status=405,json=dict(success=False,message='Fixture prevents unrecognized write'))
   return send(data=[])
  if u.hostname not in ['localhost','127.0.0.1'] and u.scheme in ['http','https']:
   external.append(u.hostname); return r.abort()
  if path.startswith('/socket.io/'): return r.fulfill(status=404,body='Socket fixture intentionally disconnected')
  return r.continue_()
 page.route('**/*',route); page.on('pageerror',lambda e:errors.append(str(e))); page.on('response',lambda r:http.append([r.status,urlparse(r.url).path]) if r.status>=400 else None)
 return ctx,page,errors,visits,http,external,state
results=[]; failures=[]
def check(browser,label,fn,w,h,theme='light',role=None):
 ctx,page,errors,visits,http,external,state=setup(browser,w,h,theme,role)
 try:
  fn(page,visits,state)
  assert not errors,errors
  dims=page.evaluate("() => ({viewport:innerWidth,scroll:document.documentElement.scrollWidth,theme:document.documentElement.dataset.theme,height:document.documentElement.scrollHeight})")
  assert dims['scroll']<=w+1,dims
  assert dims['theme']==theme,dims
  unexpected=[x for x in http if not (x[0]==401 and ('auth/me' in x[1] or 'auth/session' in x[1] or 'auth/refresh' in x[1])) and not x[1].startswith('/socket.io/')]
  assert not unexpected,unexpected
  result=dict(case=label,dimensions=dims,api_calls=visits,http=http,blocked_external_hosts=sorted(set(external))); results.append(result); print('PASS',label,json.dumps(result),flush=True)
 except Exception as e:
  failures.append(dict(case=label,error=str(e),page_errors=errors,http=http)); print('FAIL',label,str(e),errors,http,flush=True)
  try:page.screenshot(path=str(out/f'fail-{label}.png'),full_page=True)
  except Exception:pass
 finally:ctx.close()
def open_public(page):
 page.goto(base+'/?nav=support',wait_until='domcontentloaded')
 expect(page.get_by_role('heading',name='One case number, the whole transaction.')).to_be_visible(timeout=18000)
 page.wait_for_function("document.querySelector('.resolution-hero img').complete && document.querySelector('.resolution-hero img').naturalWidth > 0")
 page.evaluate('document.fonts.ready')
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=args.chromium,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--no-proxy-server'])
 for w,h,theme in [(1536,1024,'light'),(1280,900,'light'),(768,1024,'light'),(390,844,'light'),(320,720,'light'),(1536,1024,'dark'),(390,844,'dark')]:
  label=f'public-{w}-{theme}'
  def layout(page,visits,state):
   open_public(page)
   assert page.locator('.resolution-category').count()==7
   expect(page.locator('#support-cases')).to_have_count(0)
   assert page.locator('.resolution-hero').count()==1 and page.locator('.resolution-search').count()==1 and page.locator('.resolution-faq').count()==1 and page.locator('.resolution-desk').count()==1
   assert page.locator('.resolution-process').count()==0 and page.locator('nav[aria-label="Page navigation"]').count()==0
   assert page.locator('.resolution-faq-group').count()==6
   assert page.locator('.resolution-question').count()==12
   assert page.locator('footer[data-testid=public-footer]').count()==1
   bounds=page.evaluate("() => [...document.querySelectorAll('.resolution-hero,.resolution-search,.resolution-category,.resolution-faq,.resolution-desk,.resolution-question-toggle')].map(e=>({cls:e.className,l:e.getBoundingClientRect().left,r:e.getBoundingClientRect().right})).filter(r=>r.l < -1 || r.r > innerWidth+1)")
   assert not bounds,bounds
   if theme=='dark':
    assert page.locator('.resolution-faq').evaluate("(e) => getComputedStyle(e).backgroundColor") != 'rgb(255, 255, 255)'
   page.screenshot(path=str(out/f'{label}.png'),full_page=True,animations='disabled')
   if w==390: page.screenshot(path=str(out/f'{label}-viewport.png'),animations='disabled')
   if w==1536 and theme=='light':
    page.get_by_role('button',name='View all FAQs').click()
    assert page.locator('.resolution-question').count()==19
    page.get_by_role('button',name='Show overview').click()
    assert page.locator('.resolution-question').count()==12
    page.get_by_label('Search help category').select_option('technical')
    expect(page.get_by_text('What should I include when reporting a technical problem?')).to_be_visible()
    page.get_by_label('Search help category').select_option('all')
    page.get_by_label('Search KAYARD.KE help').fill('bid commitment')
    expect(page.locator('.resolution-question-toggle').first).to_be_visible()
    assert page.locator('.resolution-question-toggle').count()<6
    page.locator('.resolution-question-toggle').first.click()
    expect(page.locator('.resolution-answer').first).to_be_visible()
    page.get_by_label('Search KAYARD.KE help').fill('no-match-92842')
    expect(page.get_by_text('No matching answer',exact=False)).to_be_visible()
    page.get_by_label('Search KAYARD.KE help').fill('')
    page.locator('.resolution-category').filter(has_text='Inspection').click()
    expect(page.locator('.resolution-category').filter(has_text='Inspection')).to_have_attribute('aria-pressed','true')
    page.locator('.resolution-hero').get_by_role('button',name='Sign in to track cases').click()
    page.wait_for_url('**/login?**')
    assert 'nav=support' in parse_qs(urlparse(page.url).query).get('next',[''])[0],page.url
   assert not [x for x in visits if '/support/my-tickets' in x[1] or '/support/staff/' in x[1]],visits
  check(browser,label,layout,w,h,theme)
 for w,h,theme in [(1536,1024,'light'),(390,844,'dark')]:
  label=f'customer-{w}-{theme}'
  def customer_flow(page,visits,state):
   open_public(page)
   expect(page.locator('#support-cases')).to_be_visible(timeout=15000)
   page.locator('.resolution-category').filter(has_text='Inspection').click()
   expect(page.get_by_label('What is the issue about?')).to_have_value('inspection')
   page.locator('#support-reference').fill(REF)
   page.get_by_label('Short summary').fill('Inspection appointment question')
   page.get_by_label('What happened?').fill('Please help me check the appointment details for my inspection.')
   page.get_by_role('button',name='Review case').click()
   expect(page.get_by_role('heading',name='Review your case')).to_be_visible()
   page.locator('.resolution-review').scroll_into_view_if_needed()
   page.screenshot(path=str(out/f'{label}-review.png'),animations='disabled')
   expect(page.get_by_label('Short summary')).not_to_be_visible()
   page.get_by_role('button',name='Edit details').click()
   expect(page.get_by_label('Short summary')).to_have_value('Inspection appointment question')
   page.get_by_role('button',name='Review case').click()
   page.get_by_role('button',name='Create support case').click()
   expect(page.get_by_text('Case created',exact=True)).to_be_visible()
   page.get_by_role('button',name='View case',exact=True).click()
   expect(page.locator('.resolution-detail').get_by_role('heading',name=CASE)).to_be_visible()
   page.get_by_label('Reply to support case').fill('I have added more details.')
   page.get_by_role('button',name='Send reply').click()
   expect(page.get_by_text('I have added more details.',exact=True)).to_be_visible()
   page.locator('.resolution-detail').scroll_into_view_if_needed()
   page.screenshot(path=str(out/f'{label}-detail.png'),animations='disabled')
   assert len([x for x in visits if x==['POST','/api/support']])==1,visits
  check(browser,label,customer_flow,w,h,theme,'user')
 for role,w,h,theme in [('technical_support',1536,1024,'light'),('technical_support',390,844,'dark'),('admin',1536,1024,'light')]:
  label=f'staff-{role}-{w}-{theme}'
  def staff_flow(page,visits,state):
   page.goto(base+'/admin/support-tickets',wait_until='domcontentloaded')
   expect(page.locator('.resolution-staff-header')).to_be_visible(timeout=18000)
   page.locator('.resolution-staff-queue').get_by_role('button',name=CASE,exact=False).click()
   if role=='admin':
    page.locator('#support-oversight-reason').fill('Review assigned case resolution workflow')
    page.get_by_role('button',name='Open case read-only').click()
    expect(page.get_by_text(customer['description'],exact=True).first).to_be_visible()
    expect(page.get_by_text('Private case note')).to_have_count(0)
    expect(page.get_by_role('button',name='Send reply')).to_have_count(0)
   else:
    expect(page.get_by_text('Private case note',exact=True)).to_be_visible()
    page.get_by_role('button',name='Assign to me').click()
    expect(page.get_by_text('Assigned: Fixture agent',exact=False)).to_be_visible()
    page.get_by_label('Reply',exact=True).fill('The appointment is being reviewed.')
    page.get_by_role('button',name='Send reply').click()
    expect(page.get_by_text('The appointment is being reviewed.',exact=True)).to_be_visible()
    page.get_by_label('Escalate to authorized support agent').select_option(TEAM)
    page.get_by_role('button',name='Escalate case').click()
    expect(page.get_by_text('Escalated to Fixture escalation agent',exact=False)).to_be_visible()
   page.locator('.resolution-staff-header').scroll_into_view_if_needed()
   page.screenshot(path=str(out/f'{label}.png'),full_page=True,animations='disabled')
  check(browser,label,staff_flow,w,h,theme,role)
 browser.close()
(out/'browser-results.json').write_text(json.dumps(dict(results=results,failures=failures),indent=2))
print(f'{len(results)} passed; {len(failures)} failed',flush=True)
raise SystemExit(bool(failures))
