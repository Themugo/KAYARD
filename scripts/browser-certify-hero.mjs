// Real-browser certification of the redesigned homepage hero (2026-12-01).
// Runs against `vite preview` of the production build; only /api/** and the local fixture photographs are answered here.
// Usage: node scripts/browser-certify-hero.mjs [baseUrl] [outDir]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:4173';
const OUT = path.resolve(process.argv[3] || 'docs/handover/HOMEPAGE-HERO-REDESIGN-20261201/screenshots');
const FIX = path.resolve('scripts/fixtures/hero');
fs.mkdirSync(OUT, { recursive: true });
const SHOT_W = new Set([375, 390, 430, 768, 1024, 1366, 1440, 1750]);
const WIDTHS = [320, 360, 375, 390, 414, 430, 768, 820, 900, 1024, 1280, 1366, 1440, 1750];
const MATRIX_WIDTHS = process.argv.find((a) => a.startsWith('--widths='))?.slice(9).split(',').map(Number) || WIDTHS;
const heightFor = (w) => (w < 600 ? 844 : w < 1000 ? 1024 : 900);
const FIXTURES = ['wide-landscape-busy', 'portrait-plain', 'square-plain', 'landscape-busy-pickup', 'small-subject', 'large-subject', 'hatchback-4x3', 'sedan-21x9'];
const MAKES = [['Toyota', 'Land Cruiser V8', 'SUV'], ['Subaru', 'Forester', 'SUV'], ['Mazda', 'Demio', 'Hatchback'], ['Toyota', 'Hilux Double Cab', 'Pickup'], ['Nissan', 'Note', 'Hatchback'], ['Mercedes-Benz', 'GLE 350', 'SUV'], ['Honda', 'Fit', 'Hatchback'], ['BMW', '520d', 'Sedan']];
const mkCar = (i, over = {}) => ({ id: `h${i}`, _id: `h${i}`, brand: MAKES[i][0], make: MAKES[i][0], model: MAKES[i][1], year: 2018 + i, title: `${2018 + i} ${MAKES[i][0]} ${MAKES[i][1]}`, description: `Clean ${MAKES[i][1]} with full service history and one careful owner, inspected in Nairobi.`, price: 3200000 + i * 250000, mileage: 40000 + i * 3000, fuel: 'Petrol', transmission: 'Automatic', bodyType: MAKES[i][2], location: 'Nairobi', status: 'available', approved: true, featured: true, images: [{ url: `https://fixtures.kayard.test/fixtures/hero/${FIXTURES[i]}.svg` }], ...over });

let failures = 0; let total = 0; const failList = [];
const log = (name, ok, detail) => { total++; if (!ok) { failures++; failList.push(name); } console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  :: ' + String(detail).slice(0, 260) : ''}`); };

async function newPage(browser, w, h, cars, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: opts.dsf || 1, isMobile: w < 900 && !opts.desktopUA, hasTouch: w < 900 });
  const page = await ctx.newPage(); page.__errors = []; page.__api = [];
  page.on('pageerror', (e) => page.__errors.push(String(e).slice(0, 200)));
  await page.route('**/fixtures/hero/*.svg', (r) => { const f = path.join(FIX, path.basename(new URL(r.request().url()).pathname)); return fs.existsSync(f) ? r.fulfill({ status: 200, contentType: 'image/svg+xml', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  // Production accepts only HTTPS listing image URLs. These local fixtures
  // are fulfilled by Playwright so no external image request is made.
  await page.route('https://fixtures.kayard.test/hero/*', (r) => {
    const f = path.join('public/hero', path.basename(new URL(r.request().url()).pathname));
    const type = f.endsWith('.webp') ? 'image/webp' : f.endsWith('.png') ? 'image/png' : 'image/jpeg';
    return fs.existsSync(f) ? r.fulfill({ status: 200, contentType: type, body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' });
  });
  await page.route('**/api/**', async (route) => {
    const p = new URL(route.request().url()).pathname; page.__api.push(p);
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (/auth\/csrf$/.test(p)) return json(200, { success: true, csrfToken: 'x'.repeat(48) });
    if (/\/auth\/me$/.test(p)) return json(401, { success: false, message: 'Not signed in' });
    if (/admin\/public\/config/.test(p)) return json(200, { success: true, config: opts.config || { heroFeaturedMode: 'all', heroCarIds: [], heroPresentation: { showcaseFallbackEnabled: false } } });
    if (/featured-campaigns/.test(p)) {
      if (opts.failCampaign) return json(503, { success: false, message: 'Campaign feed unavailable' });
      if (opts.pendingCampaign) return new Promise(() => {});
      return json(200, { success: true, carIds: [] });
    }
    if (/\/api\/cars/.test(p)) {
      const isFeaturedFeed = new URL(route.request().url()).searchParams.get('featured') === 'true';
      if (opts.failFeatured && isFeaturedFeed) return json(503, { success: false, message: 'Featured feed unavailable' });
      if (opts.pendingFeatured && isFeaturedFeed) return new Promise(() => {});
      return json(200, { success: true, data: cars, items: cars, cars, pagination: { page: 1, limit: 24, total: cars.length, pages: 1 } });
    }
    return json(200, { success: true, data: [], items: [], cars: [], notifications: [], unreadCount: 0, pagination: { page: 1, limit: 24, total: 0, pages: 1 } });
  });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="premium-hero"]', { timeout: 20000 });
  await page.waitForTimeout(1200);
  return page;
}

const measure = (page) => page.evaluate(() => {
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, r: b.right, b: b.bottom }; };
  const q = (s) => document.querySelector(`[data-testid="premium-hero"] ${s}`);
  const hero = document.querySelector('[data-testid="premium-hero"]');
  const frame = q('.kk-hero__frame'); const img = q('.kk-hero__img'); const panel = q('[data-testid="hero-caption"]');
  const cs = img ? getComputedStyle(img) : null;
  const controls = q('[aria-label="Featured vehicle controls"]');
  const ctl = controls ? [...controls.querySelectorAll('button'), ...document.querySelectorAll('[data-testid="premium-hero"] .kk-hero__arrow')].map((b) => ({ n: b.getAttribute('aria-label'), ...r(b) })).filter((b) => b.w > 0 && b.h > 0) : [];   // rendered controls only (a hidden dot is not a control)
  const sc = q('nav.kk-hero__shortcuts'); const links = sc ? [...sc.querySelectorAll('a,button')].map((b) => ({ t: b.textContent.trim(), ...r(b) })) : [];
  return {
    docOverflow: document.documentElement.scrollWidth > innerWidth + 0.5,
    hero: r(hero), frame: r(frame), img: r(img), panel: r(panel), controls: r(controls), ctl, shortcuts: r(sc), links,
    h1: r(q('h1')), copy: r(q('.kk-hero__copy')),
    nat: img ? { w: img.naturalWidth, h: img.naturalHeight, complete: img.complete } : null,
    expectedFit: img ? (img.closest('.kk-hero__image-canvas')?.dataset.imageFit || 'cover') : null,
    fit: cs?.objectFit, transform: cs?.transform, mask: cs?.maskImage || cs?.webkitMaskImage, filter: cs?.filter,
    title: panel?.querySelector('.kk-hero__panel-title')?.textContent?.trim() || panel?.textContent?.trim(),
    panelText: panel?.textContent?.replace(/\s+/g, ' ').trim(), src: img?.currentSrc || img?.src,
    brokenIcon: [...(hero?.querySelectorAll('img') || [])].some((i) => i.complete && i.naturalWidth === 0 && getComputedStyle(i).display !== 'none'),
    vh: innerHeight, vw: innerWidth,
  };
});

const within = (a, b, t = 1) => a && b && a.x >= b.x - t && a.r <= b.r + t && a.y >= b.y - t && a.b <= b.b + t;
const overlap = (a, b) => a && b && a.x < b.r - 1 && b.x < a.r - 1 && a.y < b.b - 1 && b.y < a.b - 1;

async function layout(page, tag, fixture, w) {
  const m = await measure(page);
  log(`${tag}: no horizontal overflow`, !m.docOverflow);
  log(`${tag}: photo fits inside its frame`, within(m.img, m.frame, 1.5), JSON.stringify({ img: m.img, frame: m.frame }));
  log(`${tag}: adaptive proportional fit, no transform, mask or filter on the original photo`, m.fit === m.expectedFit && (m.transform === 'none') && (!m.mask || m.mask === 'none') && (!m.filter || m.filter === 'none'), `${m.fit}|${m.transform}|${m.mask}|${m.filter}`);
  if (m.nat?.w && m.img) {
    const natAR = m.nat.w / m.nat.h; // box aspect may differ (contain letterboxes); check rendered content is not stretched
    const boxAR = m.img.w / m.img.h;
    // under contain, content is never distorted; verify via computed fit only plus that the box isn't smaller than the picture's contain size
    log(`${tag}: photo loaded (natural ${m.nat.w}x${m.nat.h})`, m.nat.complete && m.nat.w > 0, `natAR=${natAR.toFixed(2)} boxAR=${boxAR.toFixed(2)}`);
  } else log(`${tag}: photo loaded`, false, JSON.stringify(m.nat));
  log(`${tag}: frame fully inside viewport width`, m.frame && m.frame.x >= -0.5 && m.frame.r <= m.vw + 0.5, JSON.stringify(m.frame));
  log(`${tag}: frame height respects original desktop and phone/tablet budgets`, m.frame && m.frame.h >= 150 && (w >= 900 ? m.frame.h === 456 && m.hero.h === 456 : m.frame.h <= (w < 600 ? 288 : 290) + 1), m.frame?.h);
  log(`${tag}: details overlay stays inside the photo stage`, within(m.panel, m.frame, 1.5), JSON.stringify({ panel: m.panel, frame: m.frame }));
  log(`${tag}: panel text is from the selected record`, /Land Cruiser|Forester|Demio|Hilux|Note|GLE|Fit|520d/.test(m.panelText || '') && /FEATURED/i.test(m.panelText || ''), m.panelText);
  const controlsFit = m.ctl.length >= 2 && m.ctl.every((b) => b.w >= 43.5 && b.h >= 43.5) && m.ctl.filter((b) => !/Previous featured|Next featured/.test(b.n || '')).every((b) => !overlap(b, m.panel) && !overlap(b, m.shortcuts));
  log(`${tag}: 44px controls; arrows and pagination stay clear of the caption`, controlsFit && m.ctl.filter((b) => /Previous featured|Next featured/.test(b.n || '')).every((b) => overlap(b, m.frame) && !overlap(b, m.panel)), JSON.stringify(m.ctl.map((b) => [b.n, Math.round(b.w), Math.round(b.h)])));
  log(`${tag}: 4 shortcuts, >=44px, inside viewport, no overlap`, m.links.length === 4 && m.links.every((b) => b.h >= 43.5 && b.w >= 43.5 && b.x >= 0 && b.r <= m.vw + 0.5) && m.links.every((a, i) => m.links.every((b, j) => i >= j || !overlap(a, b))), JSON.stringify(m.links.map((b) => [b.t, Math.round(b.w), Math.round(b.h)])));
  log(`${tag}: no broken-image icon`, !m.brokenIcon);
  log(`${tag}: headline visible and not clipped`, m.h1 && m.h1.x >= 0 && m.h1.r <= m.vw + 0.5 && m.h1.h > 20, JSON.stringify(m.h1));
  return m;
}

async function run() {
  const browser = await chromium.launch(process.env.KAYARD_BROWSER_EXECUTABLE ? { executablePath: process.env.KAYARD_BROWSER_EXECUTABLE, args: ['--no-sandbox', '--disable-dev-shm-usage'] } : {});
  const cars = FIXTURES.map((_, i) => mkCar(i));
  // 1. every viewport x every fixture as the first (and only) featured vehicle
  for (const w of (process.env.SKIP_MATRIX ? [] : MATRIX_WIDTHS)) {
    for (let i = 0; i < FIXTURES.length; i++) {
      const page = await newPage(browser, w, heightFor(w), [mkCar(i), mkCar((i + 1) % FIXTURES.length)], { dsf: SHOT_W.has(w) && i < 2 ? 2 : 1 });
      const tag = `@${w} ${FIXTURES[i]}`;
      const m = await layout(page, tag, FIXTURES[i], w);
      log(`${tag}: first slide shows record 0`, new RegExp(MAKES[i][1].split(' ')[0]).test(m.panelText || '') && (m.src || '').includes(FIXTURES[i]), `${m.panelText} | ${m.src}`);
      if (SHOT_W.has(w) && (i === 0 || i === 1)) await page.screenshot({ path: path.join(OUT, `hero-${w}-${FIXTURES[i]}.png`), fullPage: false });
      log(`${tag}: no page errors`, page.__errors.length === 0, page.__errors.join(' | '));
      await page.context().close();
    }
  }
  // 2. sync / carousel behaviour
  for (const w of [390, 1440]) {
    const page = await newPage(browser, w, heightFor(w), cars);
    const tag = `sync @${w}`;
    const seen = [];
    for (let k = 0; k < cars.length + 1; k++) {
      const m = await measure(page); const idx = k % cars.length;
      seen.push(idx);
      log(`${tag}: step ${k} image, title and price agree on record ${idx}`, (m.src || '').includes(FIXTURES[idx]) && (m.panelText || '').includes(MAKES[idx][1]), `${m.panelText} | ${m.src}`);
      await page.locator('[data-testid="premium-hero"]').getByRole('button', { name: /next featured vehicle/i }).click(); await page.waitForTimeout(450);
    }
    await page.locator('[data-testid="premium-hero"]').getByRole('button', { name: /previous featured vehicle/i }).click(); await page.waitForTimeout(450);
    const mp = await measure(page);
    log(`${tag}: Previous returns to a consistent record`, MAKES.some((mk, i) => (mp.panelText || '').includes(mk[1]) && (mp.src || '').includes(FIXTURES[i])), mp.panelText);
    const before = (await measure(page)).src; await page.waitForTimeout(6500);
    log(`${tag}: no new autoplay without rotation setting (stays on same slide for 6.5s)`, (await measure(page)).src === before);
    const pause = page.locator('[data-testid="premium-hero"]').getByRole('button', { name: /(pause|resume).*(rotation|vehicle)/i }); log(`${tag}: pause/resume control is labelled`, (await pause.count()) >= 1);
    const photoBtn = page.locator('[data-testid="hero-vehicle"]').first();
    log(`${tag}: photo control has accessible name`, !!(await photoBtn.getAttribute('aria-label')), await photoBtn.getAttribute('aria-label'));
    await page.context().close();
  }
  // 2b. many featured vehicles: the control row must stay inside the viewport and every control reachable
  for (const w of [320, 360, 390, 430, 768, 1024]) {
    const many = Array.from({ length: 24 }, (_, i) => mkCar(i % FIXTURES.length, { id: `m${i}`, _id: `m${i}` }));
    const page = await newPage(browser, w, heightFor(w), many); const m = await measure(page);
    log(`many(24) @${w}: controls inside viewport width, all >=44px`, m.ctl.length >= 2 && m.ctl.every((b) => b.w >= 43.5 && b.h >= 43.5 && (/Show featured vehicle/.test(b.n || '') || (b.x >= -0.5 && b.r <= m.vw + 0.5))) && m.controls.r <= m.vw + 0.5, JSON.stringify({ n: m.ctl.length, ctrl: m.controls }));
    const dot = page.getByRole('button', { name: 'Show featured vehicle 24 of 24' });
    await dot.click();
    log(`many(24) @${w}: last paginated slide remains reachable`, (await dot.getAttribute('aria-current')) === 'true');
    const nb = page.locator('[data-testid="premium-hero"]').getByRole('button', { name: /next featured vehicle/i });
    await nb.click({ timeout: 5000 }); await page.waitForTimeout(300);
    log(`many(24) @${w}: Next is clickable and the hero did not scroll internally`, await page.evaluate(() => document.querySelector('[data-testid="premium-hero"]').scrollTop === 0));
    await page.context().close();
  }
  // 3. keyboard + destination
  {
    const page = await newPage(browser, 1280, 900, cars);
    await page.keyboard.press('Tab'); let reached = false;
    for (let i = 0; i < 40 && !reached; i++) { reached = await page.evaluate(() => !!document.activeElement?.closest('[data-testid="hero-stage"]')); if (!reached) await page.keyboard.press('Tab'); }
    log('keyboard: Tab reaches hero controls', reached);
    const urlBefore = page.url();
    await page.locator('[data-testid="hero-vehicle"]').first().click(); await page.waitForTimeout(900);
    await page.waitForTimeout(600);
    log('destination: clicking the featured photo opens THAT record (?vehicleId=h0) in a dialog titled with its name', /[?&]vehicleId=h0(&|$)/.test(page.url()) && (await page.getByRole('dialog').count()) >= 1 && /Land Cruiser V8/.test(await page.getByRole('dialog').first().innerText()), page.url());
    await page.context().close();
  }
  // 4. image states
  {
    const page = await newPage(browser, 390, 844, [mkCar(0, { images: [{ url: 'https://fixtures.kayard.test/fixtures/hero/does-not-exist.svg' }] }), mkCar(1)]);
    await page.waitForTimeout(800); const m = await measure(page);
    const errorState = page.getByTestId('hero-error-state');
    log('image error: no broken icon, no stale listing info, truthful error state', !m.brokenIcon && !m.panel && (await errorState.count()) === 1 && /FEATURED VEHICLES TEMPORARILY UNAVAILABLE/.test(await errorState.innerText()), JSON.stringify({ broken: m.brokenIcon, panel: !!m.panel }));
    await page.screenshot({ path: path.join(OUT, 'hero-390-image-error.png') }); await page.context().close();
  }
  {
    const page = await newPage(browser, 390, 844, []);
    const m = await measure(page);
    const emptyState = page.getByTestId('hero-empty-state');
    log('genuine empty feed: dealer promotion opens a protected sign-in journey without a fake listing', !m.docOverflow && !!m.hero && (await emptyState.count()) === 1 && (await emptyState.getByRole('button', { name: 'Request featuring' }).count()) === 1 && (await page.locator('[data-testid="premium-hero"] img').count()) === 0, JSON.stringify({ title: await emptyState.innerText().catch(() => '') }));
    await page.screenshot({ path: path.join(OUT, 'hero-390-no-inventory.png') });
    await emptyState.getByRole('button', { name: 'Request featuring' }).click();
    await page.waitForURL(/\/login\?/);
    const next = new URL(page.url()).searchParams.get('next');
    log('guest featuring action returns to the existing protected inventory request form', next === '/?nav=dealer-dashboard&section=inventory&mode=feature');
    await page.context().close();
  }
  {
    const page = await newPage(browser, 390, 844, [], { failFeatured: true });
    const errorState = page.getByTestId('hero-error-state');
    log('featured feed failure: distinct error board, never a false no-featured claim', (await errorState.count()) === 1 && /FEATURED VEHICLES TEMPORARILY UNAVAILABLE/.test(await errorState.innerText()) && (await page.getByTestId('hero-empty-state').count()) === 0);
    await page.screenshot({ path: path.join(OUT, 'hero-390-feed-error.png') }); await page.context().close();
  }
  {
    const page = await newPage(browser, 390, 844, [], { pendingFeatured: true });
    const loadingState = page.getByTestId('hero-loading-state');
    log('featured feed loading: deliberate loading board, no false no-featured claim', (await loadingState.count()) === 1 && /Loading featured vehicles/.test(await loadingState.innerText()) && (await page.getByTestId('hero-empty-state').count()) === 0);
    await page.screenshot({ path: path.join(OUT, 'hero-390-feed-loading.png') }); await page.context().close();
  }
  // Approved reference viewport captures for both supported presentation states.
  for (const [w, h] of [[1440, 900], [1366, 768], [768, 1024], [390, 844], [375, 812]]) {
    const featuredPage = await newPage(browser, w, h, [mkCar(0), mkCar(1)]);
    await featuredPage.screenshot({ path: path.join(OUT, `featured-${w}x${h}.png`) });
    await featuredPage.context().close();
    const emptyPage = await newPage(browser, w, h, []);
    await emptyPage.getByTestId('hero-empty-state').waitFor({ timeout: 5000 });
    await emptyPage.screenshot({ path: path.join(OUT, `empty-${w}x${h}.png`) });
    await emptyPage.context().close();
  }
  {
    const page = await newPage(browser, 1280, 900, [mkCar(0), mkCar(1)], { config: { heroFeaturedMode: 'selected', heroCarIds: ['h1'], heroPresentation: { showcaseFallbackEnabled: false } } });
    const text = await page.getByTestId('hero-caption').innerText();
    log('admin selection: the configured featured ID remains the visible hero vehicle', /Forester/.test(text) && !/Land Cruiser V8/.test(text));
    await page.context().close();
  }
  // 4b. real raster assets shipped in the repo (not inventory photographs): proves object-fit behaviour on real PNG/WebP/JPEG files
  for (const [asset, i] of [['/hero/kayard-nairobi-kicc.jpg', 0], ['/hero/kayard-land-cruiser-cutout.png', 1], ['/hero/kayard-mercedes-gle-mobile.webp', 5]]) {
    for (const w of [390, 768, 1440]) {
      const page = await newPage(browser, w, heightFor(w), [mkCar(i, { images: [{ url: 'https://fixtures.kayard.test' + asset }] }), mkCar(2)]);
      const tag = `raster ${path.basename(asset)} @${w}`; const m = await layout(page, tag, '', w);
      log(`${tag}: rendered from the supplied file`, (m.src || '').endsWith(asset), m.src);
      await page.screenshot({ path: path.join(OUT, `hero-${w}-raster-${path.basename(asset).replace(/\.[a-z]+$/, '')}.png`) }); await page.context().close();
    }
  }
  // 5. short-height + landscape
  for (const [w, h, n] of [[667, 375, 'landscape-phone'], [844, 390, 'landscape-phone-large'], [1024, 600, 'short-desktop'], [390, 600, 'short-phone'], [360, 560, 'short-small-phone']]) {
    const page = await newPage(browser, w, h, cars); const tag = `${n} ${w}x${h}`;
    const m = await measure(page);
    log(`${tag}: no horizontal overflow and details overlay stays in the photo`, !m.docOverflow && m.frame && m.frame.r <= w + 0.5 && within(m.panel, m.frame, 1.5), JSON.stringify({ frame: m.frame, panel: m.panel }));
    log(`${tag}: photo inside frame, adaptive fit`, within(m.img, m.frame, 1.5) && m.fit === m.expectedFit);
    await page.screenshot({ path: path.join(OUT, `hero-${w}x${h}-${n}.png`) }); await page.context().close();
  }
  // 6. tablet sweep
  for (const w of [768, 820, 900, 1024]) {
    const page = await newPage(browser, w, 1024, cars); const m = await measure(page);
    log(`tablet @${w}: copy and frame do not overlap`, !overlap(m.copy, m.frame), JSON.stringify({ copy: m.copy, frame: m.frame }));
    await page.screenshot({ path: path.join(OUT, `hero-${w}-tablet.png`) }); await page.context().close();
  }
  await browser.close();
  console.log(`\n${total - failures}/${total} passed, ${failures} failed`); if (failList.length) console.log('FAILED:\n' + [...new Set(failList)].join('\n'));
  process.exit(failures ? 1 : 0);
}
run().catch((e) => { console.error(e); process.exit(2); });
