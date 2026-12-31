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
CHROME = os.environ.get('CHROME')
WIDTHS = [int(x) for x in os.environ.get('WIDTHS', '320,360,375,390,414,430,540,767').split(',')]
DARK_WIDTHS = (320, 360, 390, 430, 767)
PENDING = []
SRC = 'https://res.cloudinary.com/kayard/image/upload/phase1-fixture/'
PHOTOS = {
    'landscape.png': 'public/hero/kayard-land-cruiser.png',
    'four-three.svg': 'scripts/fixtures/hero/hatchback-4x3.svg',
    'portrait.svg': 'scripts/fixtures/hero/portrait-plain.svg',
    'square.svg': 'scripts/fixtures/hero/square-plain.svg',
    'panorama.svg': 'scripts/fixtures/hero/sedan-21x9.svg',
    'dealer-wide.svg': 'scripts/fixtures/hero/dealer-wide-1400x646.svg',
    'tall.svg': 'scripts/fixtures/hero/phone-portrait-416x900.svg',
    'slow.svg': 'scripts/fixtures/hero/hatchback-4x3.svg',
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
    car(8, 'tall.svg', brand='Toyota', model='Hilux Double Cab', year=2021, price=4150000, mileage=32000, fuel='Diesel'),
    car(9, 'lowres.png', brand='Suzuki', model='Alto', year=2013, price=520000, mileage=120000, location_city='Nakuru'),
    car(10, 'slow.svg', brand='Isuzu', model='D-Max', year=2020, price=3300000, mileage=41000, fuel='Diesel', location_city='Eldoret'),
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
            if name == 'slow.svg' and not os.environ.get('RELEASED'):
                PENDING.append(r); return
            if name == 'lowres.png':
                return r.fulfill(path=str(OUT / 'fixture-lowres.png'), content_type='image/png')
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
      ambient: !!media.querySelector(".vehicle-photo-ambient"), fit: cs && cs.objectFit, position: cs && cs.objectPosition, transform: cs && cs.transform, filter: cs && cs.filter, padding: cs && [cs.paddingTop,cs.paddingRight,cs.paddingBottom,cs.paddingLeft].map(parseFloat), fallback: !!fallback, fallbackBox: fallback ? R(fallback) : null,
      overlays: [...media.querySelectorAll('[data-testid="card-photo-counter"]')].length + [...media.querySelectorAll('span')].filter(s => /verified|photos?\\b|\\d+\\/\\d+/i.test(s.textContent) && !s.closest('button') && !s.closest('[data-testid="vehicle-image-fallback"]')).length,
      favourite: media.querySelectorAll('button[aria-pressed]').length, mediaButtons: media.querySelectorAll('button').length,
      actions: [...card.querySelectorAll('.kayard-vc-actions button,[data-testid=phone-contact-seller],[data-testid=phone-open-photo]')].map(R),
      main: R(card.querySelector('.kayard-vc-main')), contact: R(card.querySelector('[data-testid=phone-contact-seller]')), seller: R(card.querySelector('.kayard-vc-phone-seller')), fav: R(media.querySelector('button[aria-pressed]')),
      textOverflow: [...card.querySelectorAll('h3,.kayard-vc-price,.kayard-vc-specs,.kayard-vc-specs > span')].some(el => el.scrollWidth > el.clientWidth + 2),
      specs: [...card.querySelectorAll('.kayard-vc-specs > span')].map(s => s.textContent.trim())};
  });
}"""


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    from PIL import Image as _I, ImageDraw as _D
    _im = _I.new('RGB', (160, 90), '#c9d3d8'); _d = _D.Draw(_im); _d.rectangle((22, 38, 138, 72), fill='#335'); _d.rectangle((0, 0, 8, 8), fill='#e5334b'); _d.rectangle((151, 81, 159, 89), fill='#e5334b'); _im.save(OUT / 'fixture-lowres.png')
    report = []; failures = []
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, args=['--no-sandbox'])
        for theme in ['light', 'dark']:
            for w in WIDTHS:
                if theme == 'dark' and w not in DARK_WIDTHS: continue
                ctx = browser.new_context(viewport={'width': w, 'height': 800}, device_scale_factor=2, color_scheme=theme,
                                          reduced_motion='reduce', service_workers='block', is_mobile=True, has_touch=True)
                ctx.add_init_script("localStorage.setItem('kayard_theme_preference','%s')" % theme)
                os.environ.pop('RELEASED', None); route(ctx)
                page = ctx.new_page(); errs = []
                page.on('pageerror', lambda e: errs.append(str(e)))
                page.goto(BASE, wait_until='domcontentloaded')
                page.wait_for_selector('[data-catalogue-vehicle]', timeout=20000)
                early = page.evaluate("() => [...document.querySelectorAll('[data-catalogue-vehicle][data-layout=list]')].map(c => { const b = c.getBoundingClientRect(); const m = c.querySelector('.kayard-vc-media').getBoundingClientRect(); return {id: c.dataset.catalogueVehicle, y: b.y + scrollY, h: b.height, mw: m.width, mh: m.height}; })")
                for r_ in PENDING: r_.fulfill(path=str(ROOT / PHOTOS['slow.svg']), content_type='image/svg+xml')
                PENDING.clear(); os.environ['RELEASED'] = '1'
                page.wait_for_timeout(600)
                if theme == 'dark':
                    page.wait_for_function("document.documentElement.dataset.theme==='dark'", timeout=8000)
                # decode every image so measurements are final
                page.evaluate("async()=>{for(const i of document.querySelectorAll('[data-catalogue-vehicle] img')){i.loading='eager';try{await i.decode()}catch(e){}}}")
                page.wait_for_timeout(400)
                cards = page.evaluate(MEASURE)
                late = page.evaluate("() => [...document.querySelectorAll('[data-catalogue-vehicle][data-layout=list]')].map(c => { const b = c.getBoundingClientRect(); const m = c.querySelector('.kayard-vc-media').getBoundingClientRect(); return {id: c.dataset.catalogueVehicle, y: b.y + scrollY, h: b.height, mw: m.width, mh: m.height}; })")
                tag = '%s-%d' % (theme, w)
                page.locator('#market-results').screenshot(path=str(OUT / (tag + '-catalogue.png')), animations='disabled')
                page.evaluate("document.querySelector('#market-results').scrollIntoView()")
                page.wait_for_timeout(200)
                page.screenshot(path=str(OUT / (tag + '-viewport.png')))
                page.evaluate("() => { const first = document.querySelector('[data-catalogue-vehicle][data-layout=list]'); if(first) window.scrollBy(0, first.getBoundingClientRect().top - 108); }")
                page.wait_for_timeout(150)
                page.screenshot(path=str(OUT / (tag + '-density.png')))
                span = round(cards[3]['card']['y'] + cards[3]['card']['h'] - cards[0]['card']['y'], 1) if len(cards) >= 4 else None
                sw = page.evaluate('document.documentElement.scrollWidth')
                report.append({'tag': tag, 'viewport': w, 'scrollWidth': sw, 'firstFourSpan': span, 'errors': errs, 'cards': cards, 'early': early, 'late': late})
                if PHASE == 'after':
                    def chk(cond, msg):
                        if not cond: failures.append('%s: %s' % (tag, msg))
                    chk(sw <= w, 'horizontal overflow %s>%s' % (sw, w))
                    chk(not errs, 'page errors %s' % errs)
                    chk(len(cards) == len(CARS), 'card count %d' % len(cards))
                    if w in (390, 414) and span is not None:
                        chk(span <= 560, 'four rows including section break need %.1fpx (budget 560px)' % span)
                    # Photo loading must not change any window or card size. (Vertical order can
                    # legitimately change when the featured feed resolves, so y is not compared.)
                    em = {e['id']: e for e in early}
                    for l_ in late:
                        e_ = em.get(l_['id'])
                        if e_: chk(abs(e_['mw'] - l_['mw']) <= 1 and abs(e_['mh'] - l_['mh']) <= 1 and abs(e_['h'] - l_['h']) <= 1 , 'layout shift on load for %s: %s -> %s' % (l_['id'][-3:], e_, l_))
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
                                chk(c['fit'] == 'cover', 'object-fit %s (must cover the square) on %s' % (c['fit'], c['title']))
                                chk(c['transform'] == 'none' and c['filter'] == 'none' and c['position'] == '50% 50%' and c['padding'] == [0,0,0,0], 'extra zoom, filter, position or padding on %s' % c['title'])
                                chk(abs(c['img']['w'] - c['img']['h']) <= 1, 'photo window is not square on %s' % c['title'])
                                chk(c['painted']['w'] >= c['img']['w'] - 1 and c['painted']['h'] >= c['img']['h'] - 1 and abs(min(c['painted']['w'], c['painted']['h']) - min(c['img']['w'], c['img']['h'])) <= 1, 'image does not fill square at minimum cover scale on %s' % c['title'])
                                nat = c['natural'][0] / c['natural'][1]
                                chk(not c['ambient'], 'unwanted blurred backdrop on %s' % c['title'])
                                pt = c['painted']['w'] / c['painted']['h']
                                chk(abs(nat / pt - 1) < 0.01, 'photo stretched on %s' % c['title'])
                                chk(max(c['painted']['w'], c['painted']['h']) >= min(c['img']['w'], c['img']['h']) * 0.98 or c['natural'][0] < 300, 'photo not maximised in window on %s' % c['title'])
                            if c['media']:
                                expected = max(92 if w < 360 else 96, min(116 if w <= 425 else 136, (c['card']['w'] - 10) * .32))
                                chk(abs(c['media']['w'] - expected) <= 3, 'window %.0fpx, expected %.0fpx on %s' % (c['media']['w'], expected, c['title']))
                            if c['contact'] and c['seller']:
                                chk(c['contact']['w'] >= 44 and c['contact']['h'] >= 44, 'contact touch target %.0fx%.0f on %s' % (c['contact']['w'], c['contact']['h'], c['title']))
                                chk(c['seller']['x'] + c['seller']['w'] <= c['contact']['x'] + 1, 'seller text overlaps contact on %s' % c['title'])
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
            print(r['tag'], 'frame %.0fx%.0f' % (m['w'], m['h']), 'scrollW', r['scrollWidth'], 'errors', len(r['errors']), 'first four span', r['firstFourSpan'])
    if PHASE == 'after':
        print('FAILURES', len(failures))
        for f in failures[:60]: print(' -', f)
        sys.exit(1 if failures else 0)


if __name__ == "__main__":
    main()
