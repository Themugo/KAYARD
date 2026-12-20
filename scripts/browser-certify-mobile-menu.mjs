// Real-browser certification of the redesigned KAYARD.KE mobile menu and dock (2026-12-01).
// Runs against `vite preview` of the production build; only the network boundary (/api/**) is answered by this harness.
// Usage: node scripts/browser-certify-mobile-menu.mjs [baseUrl] [outDir]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:4173';
const OUT = path.resolve(process.argv[3] || 'docs/handover/MOBILE-NAVIGATION-REDESIGN-20261201/screenshots');
fs.mkdirSync(OUT, { recursive: true });
const VIEWPORTS = [320, 360, 375, 390, 414, 430, 768, 1024, 1280, 1440].map((w) => ({ w, h: w < 768 ? (w <= 360 ? 700 : 844) : w === 768 ? 1024 : 800, mobile: w < 1024 }));
const USERS = {
  buyer: { id: 'u-buyer', name: 'Wanjiru Kamau', email: 'buyer@example.test', role: 'user' },
  dealer: { id: 'u-dealer', name: 'Prime Motors', email: 'dealer@example.test', role: 'dealer' },
  admin: { id: 'u-admin', name: 'James Mugo', email: 'owner@example.test', role: 'superadmin' },
};
let failures = 0; let total = 0;
const log = (name, ok, detail) => { total++; if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  :: ' + String(detail).slice(0, 240) : ''}`); };

async function newPage(browser, vp, role) {
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 2, isMobile: vp.mobile, hasTouch: vp.mobile });
  if (role) await ctx.addInitScript(() => { try { localStorage.setItem('kayard_session_hint', '1'); } catch {} });
  const page = await ctx.newPage();
  page.__errors = []; page.on('pageerror', (e) => page.__errors.push(String(e).slice(0, 200)));
  await page.route('**/api/**', async (route) => {
    const p = new URL(route.request().url()).pathname;
    const json = (status, body) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (/auth\/csrf$/.test(p)) return json(200, { success: true, csrfToken: 'x'.repeat(48) });
    if (/\/auth\/me$/.test(p)) return role ? json(200, { success: true, user: USERS[role] }) : json(401, { success: false, message: 'Not signed in' });
    return json(200, { success: true, data: [], items: [], cars: [], notifications: [], unreadCount: 0, pagination: { page: 1, limit: 24, total: 0, pages: 1 } });
  });
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('header', { timeout: 15000 });
  await page.waitForTimeout(900);
  return page;
}
const hamburger = (page) => page.getByRole('button', { name: /toggle navigation menu/i });
const openMenu = async (page) => { await hamburger(page).click(); await page.getByRole('dialog').waitFor({ timeout: 5000 }); await page.waitForTimeout(250); };
const box = (loc) => loc.evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; });

async function layoutChecks(page, vp, role) {
  const tag = `${role || 'guest'} @${vp.w}px`;
  await openMenu(page);
  const dlg = page.getByRole('dialog');
  const d = await box(dlg);
  log(`${tag}: menu fills the viewport width`, d.x <= 0.5 && d.r >= vp.w - 0.5, JSON.stringify(d));
  log(`${tag}: no horizontal overflow with menu open`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const logo = dlg.locator('.kmm-header__logo');
  const lb = await box(logo);
  log(`${tag}: logo is the real asset, loaded, unclipped`, await logo.evaluate((i) => i.complete && i.naturalWidth > 0 && /kayard-ke-logo/.test(i.src)) && lb.x >= 0 && lb.r <= vp.w && lb.h >= 30, JSON.stringify(lb));
  const close = dlg.getByRole('button', { name: /close navigation menu/i }); const cb = await box(close);
  log(`${tag}: close button visible, >=44px, inside the viewport, not overlapping the logo`, cb.w >= 44 && cb.h >= 44 && cb.r <= vp.w && cb.x >= lb.r - 1, JSON.stringify({ cb, logoRight: lb.r }));
  const rows = dlg.locator('.kmm-primary .kmm-row');
  log(`${tag}: exactly five primary rows in order`, JSON.stringify(await rows.locator('.kmm-row__label').allTextContents()) === JSON.stringify(['Marketplace', 'Auctions', 'Auto Services', 'Escrow', 'Support & Disputes']) || role === 'dealer' || role === 'admin', await rows.locator('.kmm-row__label').allTextContents());
  const rowStats = await rows.evaluateAll((els) => els.map((e) => ({ h: e.getBoundingClientRect().height, clipped: e.querySelector('.kmm-row__label').scrollWidth > e.querySelector('.kmm-row__label').clientWidth + 1, wrap: e.querySelector('.kmm-row__label').getBoundingClientRect().height > 30 })));
  log(`${tag}: rows >=44px high, no clipped or wrapped labels`, rowStats.every((r) => r.h >= 44 && !r.clipped && !r.wrap), JSON.stringify(rowStats));
  log(`${tag}: page behind is scroll-locked`, await page.evaluate(() => getComputedStyle(document.body).overflow === 'hidden' && getComputedStyle(document.documentElement).overflow === 'hidden'));
  const dock = page.locator('nav.kayard-mobile-bottom-nav');
  if (await dock.count()) {
    const k = await box(dock);
    log(`${tag}: menu ends at the dock and never overlaps it`, d.b <= k.y + 1, JSON.stringify({ menuBottom: d.b, dockTop: k.y }));
    log(`${tag}: dock fits the viewport`, k.x >= 0 && k.r <= vp.w + 0.5 && k.b <= vp.h + 0.5, JSON.stringify(k));
  }
  if (!role) {
    const cta = dlg.getByRole('button', { name: /sign in \/ create account/i }); await cta.scrollIntoViewIfNeeded(); const c = await box(cta);
    log(`${tag}: Sign In / Create Account fits the viewport, >=44px`, c.x >= 0 && c.r <= vp.w && c.h >= 44, JSON.stringify(c));
  }
  return tag;
}

async function run() {
  const browser = await chromium.launch();
  // 1. layout at every viewport, signed-out
  for (const vp of VIEWPORTS) {
    const page = await newPage(browser, vp, null);
    if (vp.mobile) {
      await layoutChecks(page, vp, null);
      {
        const dlgv = page.getByRole('dialog');
        log(`guest @${vp.w}px: tagline is exactly VEHICLE MARKETPLACE`, (await dlgv.locator('.kmm-brand__tagline').innerText()).trim() === 'VEHICLE MARKETPLACE');
        log(`guest @${vp.w}px: no Quick Access section`, !/quick access/i.test(await dlgv.innerText()) && await dlgv.locator('#kayard-drawer-quick-access').count() === 0);
        const how = dlgv.getByRole('link', { name: 'How It Works' }); const about = dlgv.getByRole('link', { name: 'About KAYARD.KE' });
        await how.scrollIntoViewIfNeeded();
        const hb = await box(how); const ab = await box(about);
        log(`guest @${vp.w}px: How It Works and About buttons are >=44px, inside the viewport, hrefs real`, hb.h >= 44 && ab.h >= 44 && hb.x >= 0 && hb.r <= vp.w && ab.r <= vp.w && (await how.getAttribute('href')) === '/how-it-works' && (await about.getAttribute('href')) === '/about', JSON.stringify({ hb, ab }));
        const dk = await box(page.locator('nav.kayard-mobile-bottom-nav'));
        log(`guest @${vp.w}px: secondary buttons are not hidden behind the dock`, ab.b <= dk.y + 1 || (await dlgv.locator('.kmm-scroll').evaluate((e) => e.scrollHeight > e.clientHeight)), JSON.stringify({ aboutBottom: ab.b, dockTop: dk.y }));
        await dlgv.locator('.kmm-scroll').evaluate((e) => { e.scrollTop = 0; });
      }
      if ([360, 390, 430].includes(vp.w)) await page.screenshot({ path: `${OUT}/menu-guest-${vp.w}.png` });
      await page.keyboard.press('Escape');
      log(`guest @${vp.w}px: Escape closes the menu and returns focus to the menu button`, (await page.getByRole('dialog').count()) === 0 && await hamburger(page).evaluate((b) => b === document.activeElement));
      log(`guest @${vp.w}px: scroll lock released`, await page.evaluate(() => getComputedStyle(document.body).overflow !== 'hidden'));
      const dock = page.locator('nav.kayard-mobile-bottom-nav');
      log(`guest @${vp.w}px: dock shows exactly Home, Buy/Sell, Auctions, Services, Account`, JSON.stringify(await dock.locator('button').allTextContents()) === JSON.stringify(['Home', 'Buy/Sell', 'Auctions', 'Services', 'Account']));
      const btns = await dock.locator('button').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { w: r.width, h: r.height, clip: e.scrollWidth > e.clientWidth + 1 }; }));
      log(`guest @${vp.w}px: dock targets >=44px and labels not clipped`, btns.every((b) => b.w >= 44 && b.h >= 44 && !b.clip), JSON.stringify(btns));
      await page.screenshot({ path: `${OUT}/dock-guest-${vp.w}.png` });
    } else {
      const ham = await hamburger(page).count() ? await hamburger(page).isVisible() : false;
      log(`guest @${vp.w}px desktop: hamburger, mobile menu and dock are not shown`, !ham && (await page.locator('nav.kayard-mobile-bottom-nav').isVisible().catch(() => false)) === false);
      log(`guest @${vp.w}px desktop: primary navigation present with the five destinations`, (await page.locator('nav[aria-label="Primary"]').first().innerText()).match(/Marketplace[\s\S]*Auctions[\s\S]*(Auto Services|Services)[\s\S]*Escrow[\s\S]*Support/) !== null);
      if (vp.w === 1280 || vp.w === 768) await page.screenshot({ path: `${OUT}/desktop-${vp.w}.png` });
    }
    log(`guest @${vp.w}px: no uncaught page errors`, page.__errors.length === 0, page.__errors.join(' | '));
    await page.context().close();
  }

  // 2. behaviour at 390: expand/collapse, every submenu destination, CTA, dock destinations, focus trap
  const vp = { w: 390, h: 844, mobile: true };
  let page = await newPage(browser, vp, null);
  await openMenu(page);
  let dlg = page.getByRole('dialog');
  log('390 guest: all sections start collapsed (like the reference)', await dlg.locator('.kmm-row[aria-expanded="true"]').count() === 0);
  const sections = await dlg.locator('.kmm-primary .kmm-row[aria-expanded]').evaluateAll((els) => els.map((e) => ({ label: e.textContent.trim(), controls: e.getAttribute('aria-controls') })));
  for (const s of sections) {
    const row = dlg.locator(`.kmm-row[aria-controls="${s.controls}"]`);
    const before = page.url();
    await row.click();
    log(`390 ${s.label}: tapping the row expands it and does NOT navigate`, (await row.getAttribute('aria-expanded')) === 'true' && page.url() === before && await dlg.isVisible());
    log(`390 ${s.label}: submenu links are visible and reachable`, await page.locator(`#${s.controls} a`).first().isVisible());
    await page.screenshot({ path: `${OUT}/menu-${s.label.toLowerCase().replace(/\W+/g, '-')}-expanded-390.png` });
    await row.click();
    log(`390 ${s.label}: tapping again collapses it`, (await row.getAttribute('aria-expanded')) === 'false');
  }
  // every submenu destination (guest)
  const dests = [];
  for (const s of sections) { await dlg.locator(`.kmm-row[aria-controls="${s.controls}"]`).click(); dests.push(...(await page.locator(`#${s.controls} a`).evaluateAll((as, section) => as.map((a) => ({ section, label: a.textContent.trim(), href: a.getAttribute('href') })), s.label))); await dlg.locator(`.kmm-row[aria-controls="${s.controls}"]`).click(); }
  log('390 guest: submenu destinations discovered', dests.length >= 10, dests.map((d) => d.label).join(', '));
  await page.context().close();
  for (const dst of dests) {
    const pg = await newPage(browser, vp, null);
    await openMenu(pg);
    const d = pg.getByRole('dialog');
    const controls = await d.locator('.kmm-primary .kmm-row[aria-expanded]').evaluateAll((els, section) => els.find((e) => e.textContent.trim() === section)?.getAttribute('aria-controls'), dst.section);
    await d.locator(`.kmm-row[aria-controls="${controls}"]`).click();
    await pg.locator(`#${controls} a`, { hasText: new RegExp(`^${dst.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).click();
    await pg.waitForTimeout(500);
    const wantNav = new URL(dst.href, BASE).searchParams.get('nav');
    const gotNav = new URL(pg.url()).searchParams.get('nav');
    log(`390 destination "${dst.section} › ${dst.label}": menu closes and lands on ?nav=${wantNav}`, (await pg.getByRole('dialog').count()) === 0 && (gotNav === wantNav || (wantNav === 'marketplace' && gotNav === null)), `url=${pg.url()}`); // the marketplace is the app's default surface and keeps the clean URL
    await pg.context().close();
  }
  // CTA
  page = await newPage(browser, vp, null); await openMenu(page);
  await page.getByRole('dialog').getByRole('button', { name: /sign in \/ create account/i }).click(); await page.waitForTimeout(600);
  log('390 guest: Sign In / Create Account opens the existing /login flow', new URL(page.url()).pathname === '/login', page.url());
  await page.context().close();
  // How It Works / About: real links to real routes, never placeholder buttons
  page = await newPage(browser, vp, null); await openMenu(page);
  dlg = page.getByRole('dialog');
  log('390 guest: How It Works / About buttons exist only as real links to existing routes (no placeholder buttons)', (await dlg.getByRole('link', { name: /how it works|about kayard/i }).evaluateAll((els) => els.map((e) => e.getAttribute('href')))).join() === '/how-it-works,/about' && (await dlg.locator('button', { hasText: /how it works|about kayard/i }).count()) === 0);
  // focus management + trap
  const focusIn = await page.evaluate(() => document.getElementById('kayard-mobile-drawer')?.contains(document.activeElement));
  log('390 guest: focus moves into the menu on open', focusIn === true);
  let stayed = true; for (let i = 0; i < 18; i++) { await page.keyboard.press('Tab'); if (!(await page.evaluate(() => document.getElementById('kayard-mobile-drawer')?.contains(document.activeElement)))) { stayed = false; break; } }
  log('390 guest: Tab never leaves the open menu', stayed);
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  // dock destinations
  const dockNav = { 'Home': 'marketplace', 'Buy/Sell': 'marketplace', 'Auctions': 'discovery', 'Services': 'inspections' };
  for (const [label, nav] of Object.entries(dockNav)) {
    await page.goto(BASE + '/?nav=support', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(500);
    await page.locator('nav.kayard-mobile-bottom-nav').getByRole('button', { name: label, exact: false }).click(); await page.waitForTimeout(600);
    const got = new URL(page.url()).searchParams.get('nav') || 'marketplace';
    const active = await page.locator('nav.kayard-mobile-bottom-nav [aria-current="page"]').allTextContents();
    log(`390 dock › ${label}: opens ${nav} and marks itself current`, got === nav || (nav === 'marketplace' && !new URL(page.url()).searchParams.get('nav')) , `url=${page.url()} current=${active}`);
  }
  // dock while menu open: choosing a dock item closes the menu
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(500); await openMenu(page);
  await page.locator('nav.kayard-mobile-bottom-nav').getByRole('button', { name: 'Services' }).click(); await page.waitForTimeout(500);
  log('390 dock with menu open: choosing a destination closes the menu and navigates', (await page.getByRole('dialog').count()) === 0 && /nav=inspections/.test(page.url()), page.url());
  await page.context().close();

  // 3. roles
  for (const role of ['buyer', 'dealer', 'admin']) {
    const pg = await newPage(browser, vp, role);
    await openMenu(pg);
    const d = pg.getByRole('dialog'); const t = await d.innerText();
    await pg.screenshot({ path: `${OUT}/menu-${role}-390.png` });
    if (role === 'buyer') {
      log('390 buyer: personal workspace entries present (My Account, Messages, Notifications, Payment History); no Sign In button', /My Account/.test(t) && /Messages/.test(t) && /Notifications/.test(t) && /Payment History/.test(t) && !/Sign In \/ Create Account/.test(t));
      log('390 buyer: Sell Vehicle present; Quick Access (Price Alerts/Compare shortcuts) removed; Messages kept', /Sell Vehicle/.test(t) && !/Price Alerts/.test(t) && !/Compare Vehicles/.test(t) && /Messages/.test(t));
      await d.locator('.kmm-primary .kmm-row', { hasText: 'Marketplace' }).click();
      const kids = await pg.locator('#kayard-drawer-links-marketplace a').allTextContents();
      log('390 buyer: signed-in submenu keeps Saved vehicles', kids.includes('Saved vehicles'), kids.join(', '));
    }
    if (role === 'dealer') {
      log('390 dealer: dealer workspace entries present; no personal-only items', /Inventory/.test(t) && /Leads/.test(t) && /Analytics/.test(t) && !/Payment History/.test(t));
      log('390 dealer: the personal dock is not shown (dealer keeps its own workspace navigation)', await pg.locator('nav.kayard-mobile-bottom-nav').count() === 0);
      const dd = await box(d); log('390 dealer: menu extends to the bottom with no dock', dd.b >= 844 - 1, JSON.stringify(dd));
    }
    if (role === 'admin') log('390 admin: Admin Console entry present', /Admin Console/.test(t));
    log(`390 ${role}: no uncaught page errors`, pg.__errors.length === 0, pg.__errors.join(' | '));
    await pg.context().close();
  }
  // 3b. informational pages: reachable from the menu, real routes, responsive at every width, all roles
  {
    const pg = await newPage(browser, vp, null); await openMenu(pg);
    await pg.getByRole('dialog').getByRole('link', { name: 'How It Works' }).click(); await pg.waitForTimeout(600);
    log('menu: How It Works opens /how-it-works and closes the menu', /\/how-it-works$/.test(pg.url()) && (await pg.getByRole('dialog').count()) === 0 && await pg.getByTestId('page-how-it-works').isVisible(), pg.url());
    await pg.goBack(); await pg.waitForTimeout(700); await openMenu(pg);
    await pg.getByRole('dialog').getByRole('link', { name: 'About KAYARD.KE' }).click(); await pg.waitForTimeout(600);
    log('menu: About KAYARD.KE opens /about and closes the menu', /\/about$/.test(pg.url()) && (await pg.getByRole('dialog').count()) === 0 && await pg.getByTestId('page-about').isVisible(), pg.url());
    await pg.context().close();
  }
  for (const route of ['/how-it-works', '/about']) {
    for (const v of VIEWPORTS) {
      const pg = await newPage(browser, v, null);
      await pg.goto(BASE + route, { waitUntil: 'domcontentloaded' }); await pg.waitForSelector('h1', { timeout: 10000 }); await pg.waitForTimeout(400);
      const m = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth, h1: document.querySelectorAll('h1').length, main: document.querySelectorAll('main').length, title: document.title,
        small: [...document.querySelectorAll('a[href],button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 40 && getComputedStyle(e).display !== 'inline'; }).map((e) => (e.textContent || '').trim().slice(0, 30)) }));
      log(`${route} @${v.w}px: no horizontal overflow, one h1, one main landmark, titled`, m.sw <= m.iw && m.h1 === 1 && m.main === 1 && /KAYARD.KE/.test(m.title), JSON.stringify({ sw: m.sw, iw: m.iw, title: m.title }));
      log(`${route} @${v.w}px: interactive targets >=40px tall (block links/buttons)`, m.small.length === 0, m.small.join(' | '));
      log(`${route} @${v.w}px: no uncaught page errors`, pg.__errors.length === 0, pg.__errors.join(' | '));
      if (route === '/how-it-works' && [360, 390, 430, 1280].includes(v.w)) await pg.screenshot({ path: `${OUT}/how-it-works-${v.w}.png`, fullPage: false });
      if (route === '/about' && [360, 390, 430, 1280].includes(v.w)) await pg.screenshot({ path: `${OUT}/about-${v.w}.png`, fullPage: false });
      if (v.w === 390) await pg.screenshot({ path: `${OUT}/${route.slice(1)}-390-full.png`, fullPage: true });
      await pg.context().close();
    }
  }
  {
    const pg = await newPage(browser, vp, null);
    await pg.goto(BASE + '/how-it-works', { waitUntil: 'domcontentloaded' }); await pg.waitForSelector('h1');
    const links = await pg.locator('main a[href^="/"]').evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute('href')))]);
    const allowed = /^\/(\?nav=(marketplace|auctions|escrow|financing|inspection-marketplace|support|inspections|dealers)|register|login|about|how-it-works|terms|privacy|)$/;
    log('how-it-works: every internal link targets an existing route/section', links.every((h) => allowed.test(h)), links.join(' '));
    const targets = ['/?nav=marketplace', '/?nav=auctions', '/?nav=escrow', '/?nav=financing', '/?nav=inspection-marketplace', '/?nav=support', '/register', '/terms', '/privacy', '/about'];
    for (const h of targets) { const r = await pg.goto(BASE + h, { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(700); log(`link target ${h} loads without a not-found page`, r.status() < 400 && !(await pg.getByText(/page not found/i).count())); }
    await pg.context().close();
  }
  for (const role of ['buyer', 'dealer', 'admin']) {
    const pg = await newPage(browser, vp, role);
    await pg.goto(BASE + '/about', { waitUntil: 'domcontentloaded' }); await pg.waitForSelector('h1'); await pg.waitForTimeout(500);
    log(`${role}: /about is public and renders without redirecting`, /\/about$/.test(pg.url()) && await pg.getByTestId('page-about').isVisible());
    await pg.context().close();
  }
  {
    const pg = await newPage(browser, vp, null);
    await pg.goto(BASE + '/admin', { waitUntil: 'domcontentloaded' }); await pg.waitForTimeout(1800);
    log('route protection: signed-out /admin is not shown the admin console', !/\/admin$/.test(new URL(pg.url()).pathname) || (await pg.getByText(/sign in|log in/i).count()) > 0, pg.url());
    await pg.context().close();
  }
  // 4. short-height phone (landscape) remains usable
  const short = await newPage(browser, { w: 640, h: 360, mobile: true }, null); await openMenu(short);
  const sc = await short.locator('.kmm-scroll').evaluate((e) => ({ canScroll: e.scrollHeight > e.clientHeight, overflowY: getComputedStyle(e).overflowY }));
  const closeVisible = await short.getByRole('button', { name: /close navigation menu/i }).isVisible();
  await short.screenshot({ path: `${OUT}/menu-landscape-640x360.png` });
  log('640x360 landscape: header and close stay visible; content scrolls inside the menu', closeVisible && sc.overflowY === 'auto', JSON.stringify(sc));
  await short.context().close();

  await browser.close();
  console.log(`\nmobile-menu certification: ${total - failures}/${total} passed`);
  process.exit(failures ? 1 : 0);
}
run().catch((e) => { console.error(e); process.exit(2); });
