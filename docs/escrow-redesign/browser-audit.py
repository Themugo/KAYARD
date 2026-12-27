"""Local-only browser presentation/navigation checks. Never contacts hosted APIs.

Run with Python Playwright + Chromium and a local built SPA preview on port 4178.
The /api responses are explicitly test fixtures, not production records.
"""
import argparse
import json
from pathlib import Path
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser()
parser.add_argument('--url', default='http://127.0.0.1:4178')
parser.add_argument('--out', default='escrow-evidence')
parser.add_argument('--chromium', default='/usr/bin/chromium')
args = parser.parse_args()
base = args.url.rstrip('/')
assert urlparse(base).hostname in ['127.0.0.1', 'localhost'], 'Local preview only'
out = Path(args.out); out.mkdir(parents=True, exist_ok=True)
headline = 'A more considered way to complete a vehicle transaction.'
paused = {'enabled': False, 'fundingMethods': ['bank_transfer'], 'releaseDays': 1, 'minimumAmount': 0, 'maximumAmount': None, 'currency': 'KES'}
summary = {'scope': 'participant', 'currency': 'KES', 'totalDeals': 0, 'heldAmount': 0, 'heldCount': 0, 'pendingFundingCount': 0, 'activeCount': 0, 'settledCount': 0, 'needsActionCount': 0}
errors = []
results = []

def setup(browser, width, height, theme='light', role=None, programme='paused'):
    ctx = browser.new_context(viewport={'width':width,'height':height}, color_scheme=theme, reduced_motion='reduce', service_workers='block')
    page = ctx.new_page()
    ctx.add_init_script(f"localStorage.setItem('kayard_theme_preference', {json.dumps(theme)});")
    visits=[]; page_errors=[]; console_errors=[]; external=[]
    count = 0
    def route_handler(route):
        nonlocal count
        u=urlparse(route.request.url); p=u.path
        if '/api/' in p:
            visits.append((route.request.method,p))
            if route.request.method not in ['GET','OPTIONS']:
                # No test performed in this script should make a transaction write.
                if 'csrf' in p or 'preferences/theme' in p:
                    return route.fulfill(json={'success':True,'csrfToken':'fixture'})
                return route.fulfill(status=405,json={'success':False,'message':'Read-only browser fixture'})
            if '/auth/me' in p or '/auth/session' in p or '/auth/refresh' in p:
                if not role: return route.fulfill(status=401,json={'success':False,'message':'Not authenticated'})
                return route.fulfill(json={'success':True,'user':{'id':'00000000-0000-4000-8000-000000000001','name':'Test account','email':'fixture@example.test','role':role,'emailVerified':True,'approved':True,'status':'active'}})
            if p.endswith('/escrow/program'):
                count += 1
                if programme == 'retry' and count == 1: return route.fulfill(status=503,json={'success':False,'message':'Fixture unavailable'})
                value={**paused}
                if programme == 'enabled': value.update(enabled=True, minimumAmount=150000, maximumAmount=5000000)
                return route.fulfill(json={'success':True,'data':value})
            if p.endswith('/escrow/my'):
                return route.fulfill(json={'success':True,'data':[],'summary':summary})
            if 'admin/public/config' in p:
                config={'heroFeaturedMode':'all','heroCarIds':[],'heroPresentation':{'tickerEnabled':False}}
                return route.fulfill(json={'success':True,'config':config,'data':config})
            if p.endswith('/cars'): return route.fulfill(json={'success':True,'data':[],'pagination':{'page':1,'limit':24,'total':0,'pages':0}})
            if p.endswith('/auctions'): return route.fulfill(json={'success':True,'auctions':[],'pagination':{'page':1,'limit':24,'total':0,'pages':0}})
            if 'csrf' in p: return route.fulfill(json={'success':True,'csrfToken':'fixture'})
            if 'operations/dashboard' in p: return route.fulfill(json={'success':True,'data':{'queues':{},'totals':{'scope':'platform','currency':'KES','heldAmount':0,'heldCount':0},'operator':{'can':{'view':True},'role':'admin'}}})
            return route.fulfill(json={'success':True,'data':[]})
        if u.hostname not in ['127.0.0.1','localhost'] and u.scheme in ['http','https']:
            external.append(u.hostname); return route.abort()
        if p.startswith('/socket.io/'):
            return route.fulfill(status=404,body='Socket fixture intentionally not connected')
        return route.continue_()
    page.route('**/*', route_handler)
    page.on('pageerror', lambda e: page_errors.append(str(e)))
    page.on('console', lambda m: console_errors.append(m.text) if m.type == 'error' else None)
    page.on('response', lambda response: console_errors.append(f'HTTP {response.status}: {urlparse(response.url).path}') if response.status >= 400 else None)
    return ctx,page,visits,page_errors,console_errors,external

def assert_public(page, visits):
    expect(page.get_by_role('heading',name=headline,exact=True)).to_be_visible(timeout=20000)
    assert page.locator('.escrow-step').count()==6
    assert page.locator('.escrow-panel').count()==3
    assert page.locator('footer[data-testid="public-footer"]').count()==1
    assert not [p for method,p in visits if '/escrow/my' in p or '/escrow/operations' in p], visits
    assert not [(method,p) for method,p in visits if '/escrow/' in p and method != 'GET'], visits

def record(label, page, page_errors, console_errors, external, **data):
    assert not page_errors, page_errors
    unexpected=[e for e in console_errors if e.startswith('HTTP ') and not (e.startswith('HTTP 401: /api/v1/auth/me') or e.startswith('HTTP 404: /socket.io/socket.io.js') or (label=='retry' and e.startswith('HTTP 503: /api/escrow/program')))]
    assert not unexpected, unexpected
    result={'case':label,'page_errors':page_errors,'console_errors':console_errors,'blocked_external_hosts':sorted(set(external)),**data}
    results.append(result); print('PASS',label,json.dumps(result),flush=True)

def check(label, browser, fn, *setup_args):
    ctx,page,visits,page_errors,console_errors,external=setup(browser,*setup_args)
    try: fn(page,visits,page_errors,console_errors,external)
    except Exception as e:
        errors.append({'case':label,'error':str(e),'page_errors':page_errors,'console_errors':console_errors})
        print('FAIL',label,str(e),page_errors,flush=True)
        try: page.screenshot(path=str(out/f'fail-{label}.png'),full_page=True)
        except Exception: pass
    finally:ctx.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=args.chromium,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--no-proxy-server'])
    for width,height,theme in [(1536,1024,'light'),(1280,900,'light'),(768,1024,'light'),(390,844,'light'),(320,720,'light'),(1536,1024,'dark'),(390,844,'dark')]:
        name=f'{width}-{theme}'
        def layout(page, visits, page_errors, console_errors, external):
            page.goto(base+'/?nav=escrow',wait_until='domcontentloaded')
            expect(page.get_by_role('heading',name='Escrow is currently paused.',exact=True)).to_be_visible(timeout=20000)
            assert_public(page,visits)
            expect(page.get_by_role('button',name='Sign in to follow your deals')).to_be_visible()
            expect(page.get_by_role('button',name='My Escrow Deals')).to_have_count(0)
            page.wait_for_function("document.querySelector('.escrow-hero img').complete && document.querySelector('.escrow-hero img').naturalWidth > 0")
            page.evaluate("document.fonts.ready")
            dims=page.evaluate("""() => ({ viewport: innerWidth, scroll: document.documentElement.scrollWidth, theme: document.documentElement.dataset.theme, card: getComputedStyle(document.querySelector('.escrow-step')).backgroundColor, columns: getComputedStyle(document.querySelector('.escrow-steps')).gridTemplateColumns, height: document.documentElement.scrollHeight, image: document.querySelector('.escrow-hero img').naturalWidth, shell: getComputedStyle(document.querySelector('main[data-kayard-surface=escrow]')).backgroundColor })""")
            assert dims['scroll'] <= width+1, dims
            assert dims['theme']==theme, dims
            assert dims['image']>0, dims
            if theme=='dark':
                assert dims['card'] != 'rgb(255, 255, 255)',dims
                assert dims['shell'] == 'rgb(20, 39, 46)',dims
            page.screenshot(path=str(out/f'escrow-{name}.png'),full_page=True,animations='disabled')
            if width==390:
                page.screenshot(path=str(out/f'escrow-{name}-viewport.png'),animations='disabled')
                page.locator('.escrow-journey').scroll_into_view_if_needed()
                page.screenshot(path=str(out/f'escrow-{name}-journey.png'),animations='disabled')
            if width==1536 and theme=='light':
                for action,destination in [('Browse vehicles','marketplace'),('See auctions','auctions'),('Contact Support','support')]:
                    page.get_by_role('button',name=action,exact=True).click()
                    page.wait_for_function(f"(new URLSearchParams(location.search).get('nav') || 'marketplace') === '{destination}'")
                    page.goto(base+'/?nav=escrow')
                    expect(page.get_by_role('heading',name=headline,exact=True)).to_be_visible()
                page.get_by_role('button',name='Sign in to follow your deals').click()
                page.wait_for_url('**/login?**')
                assert 'nav=escrow' in parse_qs(urlparse(page.url).query).get('next',[''])[0],page.url
                page.goto(base+'/escrow')
                page.wait_for_url('**/?nav=escrow')
                expect(page.get_by_role('heading',name=headline,exact=True)).to_be_visible()
            record(name,page,page_errors,console_errors,external,dimensions=dims)
        check(name,browser,layout,width,height,theme)

    for role,action,destination in [('user','My Escrow Deals','dashboard'),('dealer','Open dealer workspace','dealer-dashboard'),('admin','Open staff workspace','escrow-operations'),('mechanic',None,None)]:
        def account_audit(page,visits,page_errors,console_errors,external):
            page.goto(base+'/?nav=escrow',wait_until='domcontentloaded')
            assert_public(page,visits)
            expect(page.get_by_role('heading',name='Escrow is currently paused.',exact=True)).to_be_visible()
            if action:
                expect(page.get_by_role('button',name=action,exact=True)).to_be_visible(timeout=15000)
            else:
                # Wait for the auth bootstrap to complete before checking visibility.
                page.wait_for_timeout(700)
            if role!='user':
                expect(page.locator('.escrow-public').get_by_role('button',name='My Escrow Deals')).to_have_count(0)
                expect(page.get_by_role('heading',name='Access Your Escrow Deals')).to_have_count(0)
            page.get_by_role('button',name='Escrow menu',exact=True).hover()
            expect(page.locator('#kayard-menu-escrow')).to_be_visible()
            expect(page.locator('#kayard-menu-escrow').get_by_text('My escrow deals',exact=True)).to_have_count(1 if role=='user' else 0)
            page.locator('.escrow-public').hover(position={'x':10,'y':10})
            expect(page.locator('#kayard-menu-escrow')).to_have_count(0)
            if role=='user':
                expect(page.get_by_role('heading',name='Access Your Escrow Deals')).to_be_visible()
                page.screenshot(path=str(out/'escrow-personal-1536-light.png'), full_page=True,animations='disabled')
            if action:
                page.locator('.escrow-public').get_by_role('button',name=action,exact=True).click()
                page.wait_for_function(f"new URLSearchParams(location.search).get('nav') === '{destination}'")
                if role=='user':
                    assert parse_qs(urlparse(page.url).query).get('section')==['deals'],page.url
                    page.wait_for_function("document.querySelector('[data-testid=escrow-empty]') !== null",timeout=15000)
                    assert any(p.endswith('/escrow/my') for _,p in visits),visits
            record(role,page,page_errors,console_errors,external,destination=page.url)
        check(role,browser,account_audit,1536,1024,'light',role)

    for role in [None,'user','dealer','admin','mechanic']:
        mobile_label=f'mobile-menu-{role or "visitor"}'
        def mobile_menu_audit(page,visits,page_errors,console_errors,external):
            page.goto(base+'/?nav=escrow',wait_until='domcontentloaded')
            assert_public(page,visits)
            expect(page.get_by_role('heading',name='Escrow is currently paused.',exact=True)).to_be_visible()
            if role=='user': expect(page.locator('.escrow-public').get_by_role('button',name='My Escrow Deals')).to_be_visible()
            elif role=='dealer': expect(page.get_by_role('button',name='Open dealer workspace')).to_be_visible()
            elif role=='admin': expect(page.get_by_role('button',name='Open staff workspace')).to_be_visible()
            else: page.wait_for_timeout(400)
            page.get_by_role('button',name='Toggle navigation menu').click()
            drawer=page.get_by_role('dialog')
            expect(drawer).to_be_visible()
            toggle=drawer.get_by_role('button',name='Escrow',exact=True)
            if toggle.get_attribute('aria-expanded') != 'true': toggle.click()
            expect(toggle).to_have_attribute('aria-expanded','true')
            expect(drawer.locator('#kayard-drawer-links-escrow')).to_be_visible()
            expect(drawer.locator('#kayard-drawer-links-escrow').get_by_role('link',name='My escrow deals',exact=True)).to_have_count(1 if role=='user' else 0)
            if role=='user':
                drawer.get_by_role('link',name='My escrow deals',exact=True).click()
                page.wait_for_url('**/?nav=dashboard&section=deals')
                expect(page.get_by_test_id('escrow-empty')).to_be_visible(timeout=15000)
            record(mobile_label,page,page_errors,console_errors,external,destination=page.url)
        check(mobile_label,browser,mobile_menu_audit,390,844,'light',role)

    for status in ['enabled','retry']:
        def status_audit(page,visits,page_errors,console_errors,external):
            page.goto(base+'/?nav=escrow',wait_until='domcontentloaded')
            assert_public(page,visits)
            if status=='enabled':
                expect(page.get_by_role('heading',name='Escrow is switched on.',exact=True)).to_be_visible()
                expect(page.get_by_text('KES 150,000',exact=True)).to_be_visible()
                expect(page.get_by_text('KES 5,000,000',exact=True)).to_be_visible()
                expect(page.get_by_text('Escrow is currently paused.',exact=True)).to_have_count(0)
            else:
                expect(page.get_by_role('heading',name='Programme status unavailable')).to_be_visible()
                expect(page.get_by_text('Escrow is currently paused.',exact=True)).to_have_count(0)
                page.get_by_role('button',name='Try again').click()
                expect(page.get_by_role('heading',name='Escrow is currently paused.',exact=True)).to_be_visible()
            record(status,page,page_errors,console_errors,external)
        check(status,browser,status_audit,1280,900,'light',None,status)
    browser.close()
(out/'browser-results.json').write_text(json.dumps({'passed':len(results),'failures':errors,'checks':results},indent=2))
print(f'Browser checks: {len(results)} passed; {len(errors)} failed',flush=True)
if errors: raise SystemExit(1)
