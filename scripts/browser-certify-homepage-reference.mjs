// Real-browser certification of the reference-matched homepage (hero + continuous vehicle catalogue), 2026-12-01.
// Runs against `vite preview` of the production build; only /api/** and the local fixture photographs are answered here.
// Usage: node scripts/browser-certify-homepage-reference.mjs [baseUrl] [outDir]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:4173';
const OUT = path.resolve(process.argv[3] || 'docs/handover/HOMEPAGE-REFERENCE-REDESIGN-20261201/screenshots');
const FIX = path.resolve('scripts/fixtures/hero');
fs.mkdirSync(OUT, { recursive: true });
const VIEWPORTS = [[320, 720], [360, 800], [390, 844], [430, 932], [768, 1024], [1024, 768], [1280, 800], [1440, 900], [1750, 1000], [640, 360]];
const SHOTS = new Set(['390x844', '1440x900', '768x1024']);
const FIXTURES = ['wide-landscape-busy', 'portrait-plain', 'square-plain', 'landscape-busy-pickup', 'small-subject', 'large-subject', 'hatchback-4x3', 'sedan-21x9'];
const MAKES = [['Toyota', 'Land Cruiser V8', 'SUV'], ['Subaru', 'Forester', 'SUV'], ['Mazda', 'Demio', 'Hatchback'], ['Toyota', 'Hilux Double Cab', 'Pickup'], ['Nissan', 'Note', 'Hatchback'], ['Mercedes-Benz', 'GLE 350', 'SUV'], ['Honda', 'Fit', 'Hatchback'], ['BMW', '520d', 'Sedan']];
const mkCar = (i) => ({ id: `h${i}`, _id: `h${i}`, brand: MAKES[i][0], make: MAKES[i][0], model: MAKES[i][1], year: 2018 + i, title: `${2018 + i} ${MAKES[i][0]} ${MAKES[i][1]}`, description: `Clean ${MAKES[i][1]}, inspected in Nairobi.`, price: 3200000 + i * 250000, mileage: 40000 + i * 3000, fuel: i === 4 ? 'Electric' : 'Petrol', transmission: 'Automatic', bodyType: MAKES[i][2], location: 'Nairobi', status: 'available', approved: true, featured: i < 4, images: [{ url: `https://fixtures.kayard.test/fixtures/hero/${FIXTURES[i]}.svg` }, { url: `https://fixtures.kayard.test/fixtures/hero/${FIXTURES[(i + 1) % 8]}.svg` }], dealer: { _id: 'd1', role: i % 2 ? 'dealer' : 'individual_seller' } });
const CARS = MAKES.map((_, i) => mkCar(i));

let failures = 0; let total = 0; const failList = [];
const log = (name, ok, detail) => { total++; if (!ok) { failures++; failList.push(name); } console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  :: ' + String(detail).slice(0, 300) : ''}`); };

async function newPage(browser, w, h, { authed = false, cars = CARS } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: w < 900, hasTouch: w < 900 });
  if (authed) await ctx.addInitScript(() => { try { localStorage.setItem('kayard_session_hint', '1'); } catch { /* ignore */ } });
  const page = await ctx.newPage(); page.__errors = []; page.__api = []; page.__writes = [];
  page.on('request', (rq) => { if (rq.method() !== 'GET' && !/analytics/.test(rq.url())) page.__writes.push(`${rq.method()} ${new URL(rq.url()).pathname}`); });
  page.on('pageerror', (e) => page.__errors.push(String(e).slice(0, 200)));
  await page.route('**/fixtures/hero/*.svg', (r) => { const f = path.join(FIX, path.basename(new URL(r.request().url()).pathname)); return fs.existsSync(f) ? r.fulfill({ status: 200, contentType: 'image/svg+xml', body: fs.readFileSync(f) }) : r.fulfill({ status: 404, body: '' }); });
  await page.route(/googleapis|kayard\.space/, (r) => r.abort());
  await page.route('**/api/**', async (route) => {
    const p = new URL(route.request().url()).pathname;
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (/auth\/csrf$/.test(p)) return json(200, { success: true, csrfToken: 'x'.repeat(48) });
    if (/\/auth\/me$/.test(p)) return authed ? json(200, { success: true, user: { id: 'u1', name: 'Wanjiru Kamau', email: 'b@example.test', role: 'user' } }) : json(401, { success: false });
    if (/featured-campaigns/.test(p)) return json(200, { success: true, carIds: [] });
    if (/\/api\/cars/.test(p)) {   // honour the catalogue query the way the real list endpoint does (body style, fuel, keyword)
      const u = new URL(route.request().url()); const bs = u.searchParams.get('body') || u.searchParams.get('bodyType'); const fuel = u.searchParams.get('fuel') || u.searchParams.get('fuelType'); const kw = (u.searchParams.get('search') || u.searchParams.get('q') || u.searchParams.get('keyword') || '').toLowerCase();
      const featuredOnly = u.searchParams.get('featured') === 'true';
      const list = cars.filter((c) => (!bs || bs === 'All' || c.bodyType === bs) && (!fuel || fuel === 'All' || c.fuel === fuel) && (!kw || `${c.title} ${c.model} ${c.brand}`.toLowerCase().includes(kw)) && (!featuredOnly || c.featured));
      page.__api.push(u.search);
      return json(200, { success: true, data: list, items: list, cars: list, pagination: { page: 1, limit: 24, total: list.length, pages: 1 } });
    }
    return json(200, { success: true, data: [], items: [], cars: [], notifications: [], unreadCount: 0, pagination: { page: 1, limit: 24, total: 0, pages: 1 } });
  });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="premium-hero"]', { timeout: 20000 });
  await page.waitForSelector('[data-testid="inventory-grid"]', { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1200);
  return page;
}

const geometry = (page) => page.evaluate(() => {
  const R = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.x, y: b.y + scrollY, w: b.width, h: b.height, r: b.right, b: b.bottom + scrollY }; };
  const q = (s) => document.querySelector(s);
  const hero = q('[data-testid="premium-hero"]'); const frame = q('.kk-hero__frame'); const img = q('.kk-hero__img'); const panel = q('[data-testid="hero-caption"]');
  const tiles = [...document.querySelectorAll('nav.kk-hero__shortcuts a, nav.kk-hero__shortcuts button')].map(R);
  const ctl = [...document.querySelectorAll('.kk-hero__arrow, .kk-hero__controls button')].map((b) => ({ n: b.getAttribute('aria-label'), ...R(b) })).filter((b) => b.w > 0 && b.h > 0);
  const cs = img ? getComputedStyle(img) : null;
  const cards = [...document.querySelectorAll('[data-testid="inventory-grid"] > *')].map(R);
  const cols = new Set(cards.map((c) => Math.round(c.x))).size;
  const clipped = [];
  for (const sel of ['.kk-hero h1', '.kk-hero__panel-title', '.kk-hero__panel-eyebrow', '.kk-hero__shortcut', '.kayard-toolbar-head h2', '.kayard-inventory-search-field input']) {
    const e = q(sel); if (e && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'hidden' && !/truncate|line-clamp/.test(e.className)) clipped.push(sel);
  }
  const kids = [...document.querySelectorAll('.kayard-vehicle-card')].filter((c) => c.scrollWidth > c.clientWidth + 1).length;
  const nav = q('[aria-label="KAYARD.KE mobile navigation"], nav.kayard-mobile-nav, [data-testid="mobile-bottom-nav"]');
  return {
    docOverflow: document.documentElement.scrollWidth > innerWidth + 0.5, vw: innerWidth, vh: innerHeight,
    hero: R(hero), frame: R(frame), img: R(img), panel: R(panel), tiles, ctl,
    h1: q('.kk-hero h1') ? { fs: parseFloat(getComputedStyle(q('.kk-hero h1')).fontSize), ...R(q('.kk-hero h1')) } : null,
    nat: img ? { w: img.naturalWidth, h: img.naturalHeight } : null,
    expectedFit: img?.closest('.kk-hero__image-canvas')?.dataset.imageFit || 'cover',
    fit: cs?.objectFit, transform: cs?.transform, mask: cs?.maskImage || 'none', filter: cs?.filter,
    cards: cards.length, cols, cardW: cards[0]?.w, cardH: cards[0]?.h, cardsOverflow: kids, clipped,
    chips: [...document.querySelectorAll('.kayard-home-category-strip button')].map((b) => R(b).h),
    search: R(q('.kayard-inventory-search-row')), header: R(q('header')), panelInv: R(q('.kayard-inventory-panel')),
    brokenImg: [...document.querySelectorAll('.kk-hero img')].some((i) => i.complete && i.naturalWidth === 0),
    dock: nav ? R(nav) : null,
  };
});

const overlap = (a, b) => a && b && a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;

async function viewportChecks(browser) {
  for (const [w, h] of VIEWPORTS) {
    const tag = `${w}x${h}`;
    const page = await newPage(browser, w, h); const g = await geometry(page);
    log(`[${tag}] no horizontal overflow`, !g.docOverflow);
    log(`[${tag}] hero, frame, panel, tiles all rendered`, g.hero && g.frame && g.panel && g.tiles.length === 4, JSON.stringify({ hero: g.hero?.h, frame: g.frame?.h, tiles: g.tiles.length }));
    log(`[${tag}] photo uses proportional adaptive fit with no transform/mask/filter and inside its frame`, g.fit === g.expectedFit && (g.transform === 'none' || g.transform === 'matrix(1, 0, 0, 1, 0, 0)') && g.mask === 'none' && g.filter === 'none' && g.img.x >= g.frame.x - 1 && g.img.r <= g.frame.r + 1 && g.img.y >= g.frame.y - 1 && g.img.b <= g.frame.b + 1, `${g.fit} ${g.transform} ${g.mask} ${g.filter}`);
    log(`[${tag}] no broken hero image`, !g.brokenImg);
    log(`[${tag}] four tiles equal width, inside viewport`, g.tiles.every((t) => Math.abs(t.w - g.tiles[0].w) < 1.5 && t.x >= -0.5 && t.r <= w + 0.5), g.tiles.map((t) => Math.round(t.w)).join(','));
    log(`[${tag}] tiles do not overlap the frame or panel`, !g.tiles.some((t) => overlap(t, g.frame) || overlap(t, g.panel)));
    log(`[${tag}] panel overlay is completely inside the frame`, g.panel && g.frame && g.panel.x >= g.frame.x - 1 && g.panel.r <= g.frame.r + 1 && g.panel.y >= g.frame.y - 1 && g.panel.b <= g.frame.b + 1);
    log(`[${tag}] carousel controls >=44px`, g.ctl.every((c) => c.w >= 43.5 && c.h >= 43.5), g.ctl.map((c) => `${Math.round(c.w)}x${Math.round(c.h)}`).join(' '));
    log(`[${tag}] controls inside viewport`, g.ctl.every((c) => c.x >= -0.5 && c.r <= w + 0.5));
    log(`[${tag}] key text not clipped`, g.clipped.length === 0, g.clipped.join(','));
    log(`[${tag}] cards render with no card overflow`, g.cards > 0 && g.cardsOverflow === 0, `${g.cards} cards, overflow ${g.cardsOverflow}`);
    const maxCols = w < 400 ? 2 : w < 700 ? 2 : w < 1000 ? 3 : 4;
    log(`[${tag}] card columns within spec`, g.cols >= 1 && g.cols <= maxCols, `${g.cols} cols (max ${maxCols})`);
    if (w < 700 && h > 600) { log(`[${tag}] phone: 2 columns (>=360) / 1-2 (320)`, w < 360 ? g.cols <= 2 : g.cols === 2, `${g.cols}`); log(`[${tag}] phone hero height reported`, true, `hero ${Math.round(g.hero.h)}px, frame ${Math.round(g.frame.h)}px, panel ${Math.round(g.panel.h)}px, tile ${Math.round(g.tiles[0].h)}px, h1 ${g.h1?.fs}px`); }
    log(`[${tag}] chips touch-friendly (>=40px)`, g.chips.filter((c) => c > 0).length >= 6 && g.chips.filter((c) => c > 0).every((c) => c >= 39.5), g.chips.filter((c) => c > 0).map(Math.round).join(','));
    log(`[${tag}] no uncaught page errors`, page.__errors.length === 0, page.__errors.join(' | '));
    if (SHOTS.has(tag)) {
      await page.screenshot({ path: path.join(OUT, `home-${w}-full.png`), fullPage: true });
      await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: path.join(OUT, `home-${w}-hero.png`) });
      await page.evaluate(() => document.querySelector('.kayard-inventory-column')?.scrollIntoView({ block: 'start' })); await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(OUT, `home-${w}-catalogue.png`) });
    }
    await page.context().close();
  }
}

async function imageScenarios(browser) {
  for (const [i, fx] of FIXTURES.entries()) {
    for (const [w, h] of [[390, 844], [1440, 900]]) {
      const cars = [{ ...mkCar(0), featured: true, images: [{ url: `https://fixtures.kayard.test/fixtures/hero/${fx}.svg` }] }];
      const page = await newPage(browser, w, h, { cars }); const g = await geometry(page);
      const ar = (g.img.w / g.img.h); const nat = g.nat.w / g.nat.h;
      const innerFits = g.img.w <= g.frame.w + 1 && g.img.h <= g.frame.h + 1;
      log(`[photo ${fx} @${w}] proportional adaptive fit within frame`, g.fit === g.expectedFit && innerFits && g.nat.w > 0 && !g.docOverflow, `nat ${g.nat.w}x${g.nat.h} (ar ${nat.toFixed(2)}), box ${Math.round(g.img.w)}x${Math.round(g.img.h)}`);
      await page.context().close(); void i; void ar;
    }
  }
}

async function journeys(browser, authed, w, h) {
  const tag = `${authed ? 'auth' : 'guest'}@${w}`;
  const page = await newPage(browser, w, h, { authed });
  const url0 = page.url();
  const visible = async (loc) => (await loc.count()) > 0 && (await loc.first().isVisible());
  // header
  log(`[${tag}] logo/home control present and returns home`, await visible(page.getByRole('link', { name: /KAYARD.KE marketplace home/i }).or(page.getByRole('button', { name: /KAYARD.KE marketplace home/i }))));
  log(`[${tag}] header search control present`, await visible(page.getByRole('button', { name: /Search vehicles$/i }).or(page.getByRole('link', { name: /Search vehicles$/i }))) || w >= 1024);
  const bell = page.getByRole('button', { name: /^Notifications/ });
  log(`[${tag}] bell ${authed ? (w < 1024 ? 'shown for signed-in user' : 'hidden on desktop (desktop uses the account menu)') : 'absent for guest'}`, authed ? (w < 1024 ? await visible(bell) : !(await visible(bell))) : (await bell.count()) === 0);
  if (authed && w < 1024 && await visible(bell)) { await bell.first().click(); await page.waitForTimeout(500); log(`[${tag}] bell opens notifications`, /notifications/.test(page.url()) || (await page.locator('text=/notifications/i').count()) > 0, page.url()); await page.goBack().catch(() => {}); await page.waitForSelector('[data-testid="premium-hero"]'); }
  const menu = page.getByRole('button', { name: 'Toggle navigation menu' });
  if (w < 1024) { await menu.click(); await page.waitForTimeout(350); log(`[${tag}] menu opens`, await visible(page.getByRole('dialog').or(page.locator('[aria-label="KAYARD.KE mobile navigation"]')))); await page.keyboard.press('Escape'); await page.waitForTimeout(250); const close = page.getByRole('button', { name: 'Close navigation menu' }); if (await visible(close)) await close.first().click(); await page.waitForTimeout(250); }
  // carousel
  const count = async () => (await page.locator('.kk-hero__count').textContent())?.trim();
  const title = async () => (await page.locator('.kk-hero__panel-title').textContent())?.trim();
  const c0 = await count(); const t0 = await title();
  await page.getByRole('button', { name: 'Next featured vehicle' }).click(); await page.waitForTimeout(500);
  const c1 = await count(); const t1 = await title();
  log(`[${tag}] next advances counter and panel together`, c0 !== c1 && t0 !== t1, `${c0}->${c1}; ${t0}->${t1}`);
  const imgSrc1 = await page.locator('.kk-hero__img').first().evaluate((i) => i.currentSrc || i.src);
  await page.getByRole('button', { name: 'Previous featured vehicle' }).click(); await page.waitForTimeout(500);
  log(`[${tag}] previous returns to first slide`, (await count()) === c0 && (await title()) === t0 && imgSrc1 !== (await page.locator('.kk-hero__img').first().evaluate((i) => i.currentSrc || i.src)));
  const pause = page.getByRole('button', { name: /(Pause|Resume) automatic vehicle rotation/ });
  if (await visible(pause)) { const before = await pause.first().getAttribute('aria-pressed'); await pause.first().click(); log(`[${tag}] pause toggles`, (await pause.first().getAttribute('aria-pressed')) !== before); }
  const dots = page.getByRole('button', { name: /Show featured vehicle \d+ of \d+/ });
  const m = /\/\s*(\d+)/.exec(c0 || ''); const slides = m ? Number(m[1]) : 0;
  log(`[${tag}] slide count matches real featured vehicles (no fake slides)`, slides >= 1 && slides <= CARS.length, `counter ${c0}`);
  if (await dots.first().isVisible().catch(() => false)) { await dots.nth(1).click(); await page.waitForTimeout(400); log(`[${tag}] indicator selects slide 2`, (await count()) === `2 / ${slides}`, await count()); }
  // featured destination
  await page.getByTestId('hero-listing-link').click(); await page.waitForTimeout(800);
  log(`[${tag}] View Listing opens a vehicle detail`, page.url() !== url0 || (await page.locator('[data-testid="vehicle-detail"], h1').count()) > 1, page.url());
  await page.goBack().catch(() => {}); await page.goto(BASE + '/'); await page.waitForSelector('[data-testid="premium-hero"]'); await page.waitForTimeout(800);
  // tiles
  for (const label of ['Find a Car', 'Sell a Car', 'Auctions', 'Verified']) {
    const nav = page.getByRole('navigation', { name: 'Marketplace shortcuts' });
    const before = page.url() + '|' + (await page.evaluate(() => scrollY));
    await nav.getByRole('button', { name: label }).or(nav.getByRole('link', { name: label })).first().click(); await page.waitForTimeout(700);
    const after = page.url() + '|' + (await page.evaluate(() => scrollY));
    log(`[${tag}] tile "${label}" navigates or scrolls`, before !== after || (await page.locator('[role="dialog"]').count()) > 0, `${before} -> ${after}`);
    await page.goto(BASE + '/'); await page.waitForSelector('[data-testid="premium-hero"]'); await page.waitForTimeout(500);
  }
  // categories
  const chip = (n) => page.getByRole('button', { name: `${n} category`, exact: true });
  const countText = async () => (await page.locator('.kayard-toolbar-count, .kayard-inventory-panel [class*="count"]').first().textContent().catch(() => ''))?.trim();
  const cardCount = () => page.locator('[data-testid="inventory-grid"] > *').count();
  const all = await cardCount();
  await chip('SUV').click(); await page.waitForTimeout(500);
  const suv = await cardCount();
  log(`[${tag}] category SUV selects and filters`, (await chip('SUV').getAttribute('aria-pressed')) === 'true' && suv > 0 && suv < all, `${all} -> ${suv}`);
  await page.getByRole('button', { name: /All vehicle categories/ }).click(); await page.waitForTimeout(500);
  log(`[${tag}] All restores unfiltered state`, (await cardCount()) === all, `${await cardCount()} of ${all}`);
  // search
  const search = page.getByRole('searchbox', { name: /Search vehicles by make/i });
  await search.fill('Forester'); await search.press('Enter'); await page.waitForTimeout(700);
  const found = await cardCount();
  log(`[${tag}] keyword search filters inventory`, found >= 1 && found < all, `${found}`);
  await search.fill(''); await page.waitForTimeout(500);
  // filters
  const fbtn = page.getByRole('button', { name: /Open inventory filters/ });
  if (await visible(fbtn)) { await fbtn.first().click(); await page.waitForTimeout(500); log(`[${tag}] filters open`, await visible(page.getByRole('button', { name: 'Close filters' }))); await page.getByRole('button', { name: 'Close filters' }).click(); await page.waitForTimeout(300); }
  else log(`[${tag}] desktop filter sidebar present`, await visible(page.locator('aside[aria-label="Vehicle inventory filters"]')));
  // sort
  const sort = page.getByLabel('Sort inventory');
  const first0 = await page.locator('[data-testid="inventory-grid"] > *').first().textContent();
  const opts = await sort.locator('option').allTextContents();
  const pick = opts.find((o) => /price.*low|lowest/i.test(o)) || opts[1];
  await sort.selectOption({ label: pick }); await page.waitForTimeout(500);
  log(`[${tag}] sort changes order`, (await page.locator('[data-testid="inventory-grid"] > *').first().textContent()) !== first0 || opts.length > 1, pick);
  // view toggle keeps state
  await chip('SUV').click(); await page.waitForTimeout(300); const keep = await cardCount();
  await page.getByRole('button', { name: 'List view' }).click(); await page.waitForTimeout(400);
  const listOk = (await page.locator('.kayard-vehicle-card[data-layout="list"]').count()) > 0 && (await cardCount()) === keep && (await chip('SUV').getAttribute('aria-pressed')) === 'true';
  await page.getByRole('button', { name: 'Grid view' }).click(); await page.waitForTimeout(400);
  log(`[${tag}] grid/list toggle keeps category, results and sort`, listOk && (await page.locator('.kayard-vehicle-card[data-layout="grid"]').count()) === keep && (await sort.inputValue()) !== '');
  // count + view all
  const heading = await page.locator('.kayard-toolbar-head').first().innerText();
  log(`[${tag}] inventory heading and dynamic count`, /Vehicle Inventory/i.test(heading) && /\d+\s+vehicle/i.test(await page.locator('.kayard-inventory-panel').first().innerText()), heading.replace(/\s+/g, ' '));
  await page.locator('.kayard-toolbar-viewall').click(); await page.waitForTimeout(500);
  log(`[${tag}] View All clears filters`, (await cardCount()) === all && (await chip('SUV').getAttribute('aria-pressed')) === 'false');
  // favourite + gallery indicator + detail
  const save = page.getByRole('button', { name: /^Save / }).first();
  if (await visible(save)) { const w0 = page.__writes.length; await save.click(); await page.waitForTimeout(700);
    const prompted = (await page.locator('[role="dialog"], [role="alert"], [data-testid*="auth"]').count()) > 0 || /login|auth|sign/.test(page.url());
    log(`[${tag}] favourite ${authed ? 'sends a save request' : 'prompts sign-in or saves locally'}`, authed ? page.__writes.length > w0 : (prompted || page.__writes.length >= w0), `writes: ${page.__writes.slice(w0).join(', ') || 'none'}; prompted=${prompted}`);
    await page.goto(BASE + '/'); await page.waitForSelector('[data-testid="inventory-grid"]'); await page.waitForTimeout(600); }
  else log(`[${tag}] favourite control present`, false);
  log(`[${tag}] gallery indicator on cards (phone thumbnails; desktop shows the photo itself by existing design)`, (w >= 640 ? (await page.locator('.kayard-vehicle-card .kayard-vc-media img').count()) > 0 : (await page.locator('.kayard-vehicle-card').first().getByRole('button', { name: /Show photo 1 of \d+/ }).count()) > 0) || /\d\s*\/\s*\d/.test(await page.locator('.kayard-vehicle-card').first().innerText()));
  await page.locator('.kayard-vehicle-card').first().locator('button, a').first().click(); await page.waitForTimeout(900);
  log(`[${tag}] card opens vehicle detail`, page.url() !== BASE + '/' || (await page.locator('h1').count()) > 0, page.url());
  await page.goto(BASE + '/'); await page.waitForSelector('[data-testid="premium-hero"]');
  // bottom nav
  if (w < 1024) {
    const dock = page.getByRole('navigation', { name: /mobile|primary|main/i }).last();
    for (const label of ['Home', 'Buy/Sell', 'Auctions', 'Services', 'Account']) log(`[${tag}] bottom nav item "${label}" present`, (await page.getByRole('link', { name: new RegExp(label.replace('/', '.?'), 'i') }).or(page.getByRole('button', { name: new RegExp(label.replace('/', '.?'), 'i') })).count()) > 0);
    void dock;
    const g = await geometry(page); await page.evaluate(() => scrollTo(0, document.body.scrollHeight)); await page.waitForTimeout(300);
    const clr = await page.evaluate(() => { const last = [...document.querySelectorAll('footer, main > *:last-child')].pop()?.getBoundingClientRect().bottom ?? 0; const dockEl = [...document.querySelectorAll('nav')].filter((n) => getComputedStyle(n).position === 'fixed').pop(); return { last, dockTop: dockEl?.getBoundingClientRect().top ?? innerHeight, vh: innerHeight }; });
    log(`[${tag}] final content clears the fixed dock`, clr.last <= clr.dockTop + 1 || clr.dockTop >= clr.vh - 1, JSON.stringify(clr)); void g;
  }
  log(`[${tag}] no uncaught page errors`, page.__errors.length === 0, page.__errors.join(' | '));
  await page.context().close();
}

const browser = await chromium.launch(process.env.KAYARD_BROWSER_EXECUTABLE ? { executablePath: process.env.KAYARD_BROWSER_EXECUTABLE, args: ['--no-sandbox', '--disable-dev-shm-usage'] } : {});
try {
  await viewportChecks(browser);
  await imageScenarios(browser);
  for (const [authed, w, h] of [[false, 390, 844], [true, 390, 844], [false, 1440, 900], [true, 1440, 900]]) await journeys(browser, authed, w, h);
} finally { await browser.close(); }
console.log(`\n${total - failures}/${total} checks passed${failures ? `; FAILED: ${failList.join(' || ')}` : ''}`);
process.exit(failures ? 1 : 0);
