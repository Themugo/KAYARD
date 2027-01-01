"""Real-browser check of the contact sheet: visible number, copy action, explicit signed-in enquiry telemetry.
All APIs are fixtures; telephone and WhatsApp links are blocked from navigating; nothing reaches production.

  BASE_URL=http://127.0.0.1:5180 OUT=evidence FIXTURE_ROOT=. CHROME=/usr/bin/google-chrome python3 e2e/design-polish/contact_enquiry_audit.py
"""
import json, os
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect
import catalogue_fixed_frame_audit as fixture

OUT = fixture.OUT; OUT.mkdir(parents=True, exist_ok=True)
os.environ['RELEASED'] = '1'
failures = []
def check(ok, label):
    if not ok: failures.append(label)
car = fixture.CARS[0]
for c in fixture.CARS: c['dealer_id'] = c['dealer']['id']
BLOCK = "document.addEventListener('click',e=>{if(e.target.closest('a[href^=\"tel:\"],a[href^=\"https://wa.me\"]'))e.preventDefault()},true);"
DNT = "Object.defineProperty(navigator,'doNotTrack',{value:'1'});"

def make(browser, width, theme, signed_in, events, clip=None):
    ctx = browser.new_context(viewport={'width': width, 'height': 860}, color_scheme=theme, service_workers='block', is_mobile=width < 768, has_touch=width < 768, permissions=['clipboard-read', 'clipboard-write'])
    ctx.add_init_script("localStorage.setItem('kayard_theme_preference','%s');" % theme + DNT + BLOCK)
    fixture.route(ctx)
    buyer = fixture.ID(200)
    def handle(r):
        path = urlparse(r.request.url).path.rstrip('/')
        if path.endswith('/cars/' + car['id'] + '/contact-options'):
            return r.fulfill(json={'success': True, 'data': {'sellerId': car['dealer_id'], 'phone': '254712345678', 'whatsapp': '254712345678'}})
        if path.endswith('/cars/' + car['id'] + '/interest'):
            events.append(r.request.post_data_json); return r.fulfill(json={'success': True, 'leadRecorded': signed_in})
        if path.endswith('/cars/' + car['id']): return r.fulfill(json={'success': True, 'data': car})
        if signed_in and path.endswith('/auth/me'):
            return r.fulfill(json={'success': True, 'user': {'id': buyer, 'name': 'Fixture Buyer', 'role': 'user', 'status': 'approved', 'email': 'b@example.test', 'emailVerified': True}})
        if signed_in and path.endswith('/favorites'):
            return r.fulfill(json={'success': True, 'favorites': [], 'total': 0, 'pagination': {'page': 1, 'limit': 100, 'total': 0, 'pages': 1}})
        return r.fallback()
    ctx.route('**/*', handle)
    return ctx

def open_sheet(page, width):
    page.goto(fixture.BASE, wait_until='domcontentloaded')
    page.wait_for_selector('[data-catalogue-vehicle]', timeout=25000)
    card = page.locator('[data-catalogue-vehicle="%s"]' % car['id'])
    if width < 768: card.get_by_test_id('phone-contact-seller').click()
    else: card.locator('.kayard-vc-call').click()
    sheet = page.get_by_role('dialog')
    sheet.get_by_test_id('seller-phone').wait_for()
    return sheet

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=fixture.CHROME, args=['--no-sandbox'])
    for width in (360, 390, 1440):
        for theme in ('light', 'dark'):
            for signed_in in (False, True):
                events = []; ctx = make(browser, width, theme, signed_in, events); page = ctx.new_page()
                errs = []; page.on('pageerror', lambda e: errs.append(str(e)))
                tag = f'{width}-{theme}-{"in" if signed_in else "guest"}'
                try:
                    sheet = open_sheet(page, width)
                    check(sheet.get_by_test_id('seller-phone').inner_text().strip() == '+254 712 345 678', tag + ' number shown')
                    box = sheet.locator('.kayard-contact-panel').bounding_box() or sheet.bounding_box()
                    check(box['x'] >= -1 and box['x'] + box['width'] <= width + 1, tag + ' sheet inside viewport')
                    copy = sheet.get_by_role('button', name='Copy number'); bb = copy.bounding_box()
                    check(bb['height'] >= 43, tag + ' copy target >= 44px')
                    copy.click(); sheet.get_by_text('Number copied.').wait_for()
                    check(page.evaluate('navigator.clipboard.readText()') == '+254712345678', tag + ' clipboard value')
                    sheet.get_by_role('link', name='Call seller').click()
                    page.wait_for_timeout(600)
                    kinds = [e.get('kind') for e in events]
                    if signed_in: check(kinds.count('call_intent') >= 2, tag + ' signed-in call/copy intents sent despite DNT: %s' % kinds)
                    else: check(kinds == [], tag + ' guest honours DNT: %s' % kinds)
                    check(all(set(e) == {'eventId', 'kind'} for e in events), tag + ' no identity in payload')
                    # Mobile opens the combined sheet; desktop opens a channel-only sheet (Call alone), by design.
                    if width < 768:
                        wa = sheet.get_by_role('link', name='WhatsApp seller').get_attribute('href')
                        check(wa.startswith('https://wa.me/254712345678?text='), tag + ' WhatsApp uses registered number')
                        check(sheet.get_by_text('WhatsApp will say so').count() == 1, tag + ' not-on-WhatsApp note')
                    else: check(sheet.get_by_role('link', name='WhatsApp seller').count() == 0, tag + ' desktop call sheet is call-only')
                    check(sheet.get_by_role('button', name='Chat on KAYARD').count() == 1, tag + ' chat alternative present')
                    check(not page.evaluate('document.documentElement.scrollWidth>innerWidth+2'), tag + ' no horizontal overflow')
                    check(not errs, tag + ' page errors %s' % errs)
                    page.screenshot(path=str(OUT / f'contact-{tag}.png'), animations='disabled')
                except Exception as exc:
                    failures.append(tag + ' exception: ' + str(exc)[:300])
                ctx.close()
    browser.close()
(OUT / 'contact-report.json').write_text(json.dumps({'failures': failures}, indent=2))
print('\n'.join(failures) if failures else 'FAILURES 0')
raise SystemExit(1 if failures else 0)
