"""Mobile catalogue fixed-frame audit (real app + headless Chrome, fixture API only).

No production network, writes or secrets: every /api call is answered locally and the
only images are local fixture files served under a stubbed Cloudinary host.

  BASE_URL=http://127.0.0.1:5178 PHASE=after OUT=evidence python3 e2e/design-polish/catalogue_fixed_frame_audit.py

Captures the catalogue section at 360/375/390/430/480 px in light and dark and measures
every listing card. In PHASE=after it asserts the fixed-frame contract; in PHASE=before
it only records the same measurements so the two runs can be compared.
"""
import json, os, pathlib, sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get('BASE_URL', 'http://127.0.0.1:5178')
PHASE = os.environ.get('PHASE', 'after')
OUT = pathlib.Path(os.environ.get('OUT', 'catalogue-evidence'))
ROOT = pathlib.Path(os.environ.get('FIXTURE_ROOT', '.')).resolve()
CHROME = os.environ.get('CHROME', '/usr/bin/google-chrome')
WIDTHS = [320, 360, 375, 390, 430, 480, 767]
SRC = 'https://res.cloudinary.com/kayard/image/upload/phase1-fixture/'
PHOTOS = {
    'landscape.png': 'public/hero/kayard-land-cruiser.png',
    'four-three.svg': 'scripts/fixtures/hero/hatchback-4x3.svg',
    'portrait.svg': 'scripts/fixtures/hero/portrait-plain.svg',
    'square.svg': 'scripts/fixtures/hero/square-plain.svg',
    'panorama.svg': 'scripts/fixtures/hero/sedan-21x9.svg',
    'dealer-wide.svg': 'scripts/fixtures/hero/dealer-wide-1400x646.svg',
}
ID = lambda i: '00000000-0000-4000-8000-%012d' % (i + 1)


def car(i, photo, **kw):
    base = dict(id=ID(i), title='Fixture vehicle %d' % (i + 1), brand='Toyota', model='Prado', year=2020,
                price=2450000, mileage=50000, fuel='Petrol', transmission='Automatic', body_type='SUV',
                condition='Used', location_city='Nairobi', status='available', is_promoted=False, featured=False,
                images=[{'url': SRC + photo}] if photo else [],
                dealer={'id': ID(90), 'name': 'Fixture seller', 'businessName': 'Fixture Motors', 'role': 'dealer'},
                description='Test fixture listing - not live inventory')
    base.update(kw)
    return base


CARS = [
    car(0, 'landscape.png', brand='Volkswagen', model='Golf TSI', year=2017, price=1250000, mileage=65000, featured=True, is_promoted=True),
    car(1, 'portrait.svg', brand='Ford', model='Ranger Wildtrak Double Cab 2.2 TDCi Automatic', year=2018, price=1900000, mileage=85000, fuel='Diesel', transmission='Manual', location_city='Northern Bypass Near Marurui Estate Nairobi'),
    car(2, 'square.svg', brand='Toyota', model='Mark X', year=2012, price=1200000, mileage=112000),
    car(3, 'four-three.svg', brand='Mercedes-Benz', model='G-Class G63 AMG', year=2024, price=125000000, mileage=1200, fuel='Petrol', transmission='Automatic', location_city='Westlands'),
    car(4, 'panorama.svg', brand='Subaru', model='Forester', year=2016, price=1850000, mileage=0, fuel='', transmission='', location_city=''),
    car(5, 'dealer-wide.svg', brand='Mazda', model='CX-5', year=2019, price=2850000, mileage=47000),
    car(6, None, brand='Nissan', model='Note', year=2015, price=650000, mileage=98000, location_city='Mombasa'),
    car(7, 'missing-file.png', brand='Honda', model='Fit', year=2014, price=720000, mileage=101000, location_city='Kisumu'),
]


def route(context):
    def handler(r):
        from urllib.parse import urlparse, parse_qs
        u = urlparse(r.request.url); q = parse_qs(u.query)
        ok = lambda b, s=200: r.fulfill(status=s, content_type='application/json', body=json.dumps(b))
        if u.hostname == 'res.cloudinary.com' and '/phase1-fixture/' in u.path:
            name = u.path.rsplit('/', 1)[-1]
            if name in PHOTOS:
                f = ROOT / PHOTOS[name]
                return r.fulfill(path=str(f), content_type='image/svg+xml' if f.suffix == '.svg' else 'image/png')
            return r.fulfill(status=404, body='')
        if u.path.rstrip('/').endswith('/api/cars') or u.path.rstrip('/').endswith('/api/v1/cars'):
            rows = list(CARS)
            if q.get('featured') == ['true']: rows = [c for c in rows if c['featured']]
            if 'keyword' in q: rows = [c for c in rows if q['keyword'][0].lower() in (c['brand'] + ' ' + c['model']).lower()]
            if q.get('sort') == ['price_asc']: rows.sort(key=lambda c: c['price'])
            p = int(q.get('page', ['1'])[0]); lim = int(q.get('limit', ['100'])[0])
            return ok({'success': True, 'data': rows[(p - 1) * lim:p * lim], 'pagination': {'page': p, 'limit': lim, 'total': len(rows), 'pages': max(1, -(-len(rows) // lim))}})
        if u.path.endswith('/featured-campaigns/current'): return ok({'success': True, 'carIds': []})
        if u.path.endswith('/admin/public/config'): return ok({'success': True, 'config': {}})
        if u.path.rstrip('/').endswith('/auctions'): return ok({'success': True, 'auctions': [], 'pagination': {'page': 1, 'limit': 100, 'total': 0, 'pages': 1}})
        if u.path.startswith('/api/'):
            if u.path.endswith('/auth/me'): return ok({'success': False}, 401)
            if '/csrf' in u.path: return ok({'success': True, 'csrfToken': 'x' * 40})
            return ok({'success': True, 'data': [], 'favorites': [], 'pagination': {'page': 1, 'limit': 100, 'total': 0, 'pages': 1}})
        if u.netloc == BASE.split('//')[1]: return r.continue_()
        return r.abort('blockedbyclient')
    context.route('**/*', handler)


MEASURE = """() => {
  const R = e => { if (!e) return null; const b = e.getBoundingClientRect(); return {x:b.x,y:b.y,w:b.width,h:b.height}; };
  return [...document.querySelectorAll('[data-catalogue-vehicle][data-layout="list"]')].map(card => {
    const media = card.querySelector('.kayard-vc-media'), img = media.querySelector('img[data-testid="vehicle-image"]');
    const fallback = media.querySelector('[data-testid="vehicle-image-fallback"]');
    const mr = R(media), ir = img ? R(img) : null;
    let painted = null;
    if (img && img.naturalWidth) {
      const s = getComputedStyle(img).objectFit === 'cover' ? Math.max(ir.w / img.naturalWidth, ir.h / img.naturalHeight) : Math.min(ir.w / img.naturalWidth, ir.h / img.naturalHeight);
      painted = {w: img.naturalWidth * s, h: img.naturalHeight * s, cover: Math.max(ir.w / img.naturalWidth, ir.h / img.naturalHeight) * 0 + s};
    }
    const cs = img ? getComputedStyle(img) : null;
    const txt = el => el ? el.textContent.trim() : '';
    return {id: card.dataset.catalogueVehicle, title: txt(card.querySelector('h3')), price: txt(card.querySelector('.kayard-vc-price')),
      card: R(card), media: mr, img: ir, natural: img ? [img.naturalWidth, img.naturalHeight] : null, painted,
      fit: cs && cs.objectFit, fallback: !!fallback, fallbackBox: fallback ? R(fallback) : null,
      overlays: [...media.querySelectorAll('[data-testid="card-photo-counter"]')].length + [...media.querySelectorAll('span')].filter(s => /verified|photos?\\b|\\d+\\/\\d+/i.test(s.textContent) && !s.closest('button') && !s.closest('[data-testid="vehicle-image-fallback"]')).length,
      favourite: media.querySelectorAll('button[aria-pressed]').length, mediaButtons: media.querySelectorAll('button').length,
      actions: [...card.querySelectorAll('.kayard-vc-actions button,[data-testid=phone-contact-seller],[data-testid=phone-open-photo]')].map(R),
      main: R(card.querySelector('.kayard-vc-main')),
      textOverflow: [...card.querySelectorAll('h3,.kayard-vc-price,.kayard-vc-specs,.kayard-vc-specs > span')].some(el => el.scrollWidth > el.clientWidth + 2),
      specs: [...card.querySelectorAll('.kayard-vc-specs > span')].map(s => s.textContent.trim())};
  });
}"""


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    report = []; failures = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        for theme in ['light', 'dark']:
            for w in WIDTHS:
                if theme == 'dark' and w not in (360, 390, 480): continue
                ctx = browser.new_context(viewport={'width': w, 'height': 800}, device_scale_factor=2, color_scheme=theme,
                                          reduced_motion='reduce', service_workers='block', is_mobile=True, has_touch=True)
                ctx.add_init_script("localStorage.setItem('kayard_theme_preference','%s')" % theme)
                route(ctx)
                page = ctx.new_page(); errs = []
                page.on('pageerror', lambda e: errs.append(str(e)))
                page.goto(BASE)
                page.wait_for_selector('[data-catalogue-vehicle]', timeout=20000)
                page.wait_for_timeout(600)
                if theme == 'dark':
                    page.wait_for_function("document.documentElement.dataset.theme==='dark'", timeout=8000)
                # decode every image so measurements are final
                page.evaluate("async()=>{for(const i of document.querySelectorAll('[data-catalogue-vehicle] img')){i.loading='eager';try{await i.decode()}catch(e){}}}")
                page.wait_for_timeout(400)
                cards = page.evaluate(MEASURE)
                tag = '%s-%d' % (theme, w)
                page.locator('#market-results').screenshot(path=str(OUT / (tag + '-catalogue.png')), animations='disabled')
                page.evaluate("document.querySelector('#market-results').scrollIntoView()")
                page.wait_for_timeout(200)
                page.screenshot(path=str(OUT / (tag + '-viewport.png')))
                sw = page.evaluate('document.documentElement.scrollWidth')
                report.append({'tag': tag, 'viewport': w, 'scrollWidth': sw, 'errors': errs, 'cards': cards})
                if PHASE == 'after':
                    def chk(cond, msg):
                        if not cond: failures.append('%s: %s' % (tag, msg))
                    chk(sw <= w, 'horizontal overflow %s>%s' % (sw, w))
                    chk(not errs, 'page errors %s' % errs)
                    chk(len(cards) == len(CARS), 'card count %d' % len(cards))
                    if cards:
                        ref = cards[0]['media']
                        for c in cards:
                            m = c['media']
                            chk(abs(m['w'] - ref['w']) <= 1 and abs(m['h'] - ref['h']) <= 1, 'frame differs for %s: %.0fx%.0f vs %.0fx%.0f' % (c['title'], m['w'], m['h'], ref['w'], ref['h']))
                            chk(c['overlays'] == 0, 'photo count / verified overlay on %s' % c['title'])
                            chk(c['favourite'] == 1 and c['mediaButtons'] == 2, 'one favourite and one photo-details button on %s' % c['title'])
                            chk(not c['textOverflow'], 'text overflow on %s' % c['title'])
                            for a in c['actions']:
                                chk(a['x'] >= c['card']['x'] - 1 and a['x'] + a['w'] <= c['card']['x'] + c['card']['w'] + 1, 'action outside card on %s' % c['title'])
                                chk(a['h'] >= 40, 'action too short on %s' % c['title'])
                            if c['img'] and c['natural'] and c['natural'][0]:
                                chk(c['fit'] == 'cover', 'object-fit %s on %s' % (c['fit'], c['title']))
                                ratio_box = c['img']['w'] / c['img']['h']
                                chk(c['painted']['w'] >= c['img']['w'] - 1 and c['painted']['h'] >= c['img']['h'] - 1, 'preview does not fill box on %s' % c['title'])
                                chk(abs(c['img']['w'] - c['img']['h']) <= 1, 'preview is not square on %s' % c['title'])
                            elif not c['fallback']:
                                failures.append('%s: neither photo nor fallback on %s' % (tag, c['title']))
                            if c['fallback']:
                                fb = c['fallbackBox']
                                chk(abs(fb['w'] - ref['w']) <= 1 and abs(fb['h'] - ref['h']) <= 1, 'fallback frame differs on %s' % c['title'])
                ctx.close()
        browser.close()
    (OUT / ('report-%s.json' % PHASE)).write_text(json.dumps(report, indent=1))
    print('widths', WIDTHS, 'cards', len(CARS))
    for r in report:
        if r['cards']:
            m = r['cards'][0]['media']
            print(r['tag'], 'frame %.0fx%.0f' % (m['w'], m['h']), 'scrollW', r['scrollWidth'], 'errors', len(r['errors']))
    if PHASE == 'after':
        print('FAILURES', len(failures))
        for f in failures[:60]: print(' -', f)
        sys.exit(1 if failures else 0)


main()
