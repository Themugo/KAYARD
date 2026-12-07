// Homepage hero (two-segment curved composition) in a real browser against the LOCAL stack (LOCAL-LIVE tier; not hosted).
// Needs at least one current featured campaign with a loadable photo. Usage: BASE=http://127.0.0.1:5173 node heroTwoSegment.e2e.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://127.0.0.1:5173';
const WIDTHS = [320, 360, 375, 390, 430, 768, 820, 1024, 1280, 1366, 1440, 1600, 1920];
let pass = 0, fail = 0;
const check = (id, label, ok, detail = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${id} | ${label}${ok ? '' : ' | ' + detail}`); };
(async () => {
  const browser = await chromium.launch();
  for (const w of WIDTHS) {
    const page = await browser.newPage({ viewport: { width: w, height: w < 700 ? 900 : 800 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 160)); });
    await page.goto(BASE + '/'); await page.waitForSelector('[data-testid=premium-hero] [data-testid=hero-vehicle] img', { timeout: 30000 });
    await page.waitForFunction(() => { const i = document.querySelector('[data-testid=hero-vehicle] img'); return i && i.complete; }, null, { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(800);
    const m = await page.evaluate(() => {
      const q = (s) => document.querySelector(s); const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, w: b.width, h: b.height }; };
      const hero = q('[data-testid=premium-hero]'), img = q('[data-testid=hero-vehicle] img'), panel = q('[data-testid=hero-caption]'), nav = q('nav.kk-hero__shortcuts'), title = q('.kk-hero__title');
      const ps = panel ? getComputedStyle(panel) : null, is = img ? getComputedStyle(img) : null;
      const trust = [...document.querySelectorAll('.kk-hero__trust li')].map((li) => li.scrollWidth <= li.clientWidth + 1);
      const ctl = [...document.querySelectorAll('.kk-hero__ctl, .kk-hero__dot, .kk-hero__arrow')].map(r).filter((b) => b && b.w > 0).map((b) => Math.min(b.w, b.h));
      return {
        sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, hero: r(hero), img: r(img), nat: img ? img.naturalWidth : 0, fit: is && is.objectFit, imgFilter: is && is.filter,
        panel: r(panel), panelBg: ps && ps.backgroundColor, panelBorder: ps && ps.borderTopWidth, panelShadow: ps && ps.boxShadow, nav: r(nav), title: r(title), h1s: document.querySelectorAll('h1').length,
        veil: !!q('[data-testid=hero-veil]'), env: !!q('[data-testid=hero-env]'), shortcuts: document.querySelectorAll('nav.kk-hero__shortcuts button').length, trustOk: trust.every(Boolean), minCtl: ctl.length ? Math.min(...ctl) : 99,
        card: !!q('.kk-hero__frame')?.style.border,
      };
    });
    const p = `${w}px`;
    check(`H1-${p}`, 'no horizontal overflow', m.sw <= m.cw + 1, `sw=${m.sw} cw=${m.cw}`);
    check(`H2-${p}`, 'veil (curve) and own-photo environment present', m.veil && m.env);
    check(`H3-${p}`, 'photograph loaded, object-fit: contain, no filter on the image', m.nat > 0 && m.fit === 'contain' && (m.imgFilter === 'none'), `nat=${m.nat} fit=${m.fit} filter=${m.imgFilter}`);
    check(`H4-${p}`, 'whole photograph inside the viewport and hero (nothing cropped by layout)', m.img && m.img.l >= -1 && m.img.r <= m.cw + 1 && m.img.t >= m.hero.t - 1 && m.img.b <= m.hero.b + 1, JSON.stringify(m.img));
    check(`H5-${p}`, 'featured details have no box (transparent background, no border, no shadow)', m.panel && /rgba\(0, 0, 0, 0\)|transparent/.test(m.panelBg) && m.panelBorder === '0px' && m.panelShadow === 'none', `${m.panelBg} ${m.panelBorder} ${m.panelShadow}`);
    check(`H6-${p}`, 'details do not collide with the quick-action tiles', m.panel && m.nav && m.panel.b <= m.nav.t + 1, `panel.b=${m.panel && m.panel.b} nav.t=${m.nav && m.nav.t}`);
    check(`H7-${p}`, 'headline inside the viewport; one h1; four shortcuts; trust items not clipped', m.title.r <= m.cw && m.h1s === 1 && m.shortcuts === 4 && m.trustOk, `title.r=${m.title.r} h1=${m.h1s} sc=${m.shortcuts} trust=${m.trustOk}`);
    check(`H8-${p}`, 'controls >= 44px', m.minCtl >= 44, `min=${m.minCtl}`);
    check(`H9-${p}`, 'hero height does not explode', w >= 1024 ? m.hero.h <= 640 : w >= 600 ? m.hero.h <= 760 : m.hero.h <= 760, `h=${Math.round(m.hero.h)}`);
    check(`H10-${p}`, 'no console errors / uncaught exceptions', errors.length === 0, errors.join(' || '));
    await page.close();
  }
  // behaviour at one phone and one desktop width
  for (const w of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width: w, height: 900 } }); await page.goto(BASE + '/'); await page.waitForSelector('[data-testid=hero-vehicle] img');
    const t0 = await page.textContent('[data-testid=hero-caption] .kk-hero__panel-title');
    await page.click('.kk-hero__arrow--next'); await page.waitForTimeout(500);
    const t1 = await page.textContent('[data-testid=hero-caption] .kk-hero__panel-title');
    check(`B1-${w}`, 'next arrow changes the featured vehicle (title and photo come from one record)', t0 !== t1, `${t0} -> ${t1}`);
    await page.click('.kk-hero__arrow--prev'); await page.waitForTimeout(500);
    check(`B2-${w}`, 'previous arrow returns to the first vehicle', (await page.textContent('[data-testid=hero-caption] .kk-hero__panel-title')) === t0);
    const pause = page.locator('button[aria-label^="Pause automatic"]'); if (await pause.count()) { await pause.first().click(); check(`B3-${w}`, 'pause toggles to resume', (await page.locator('button[aria-label^="Resume automatic"]').count()) === 1); } else check(`B3-${w}`, 'pause control present (autoplay)', false, 'no pause control');
    await page.focus('.kk-hero__arrow--next'); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab'); check(`B4-${w}`, 'arrow is reachable by keyboard with a visible focus outline', await page.evaluate(() => document.activeElement.classList.contains('kk-hero__arrow') && getComputedStyle(document.activeElement).outlineStyle !== 'none'));
    await page.close();
  }
  await browser.close(); console.log(`SUMMARY passed=${pass} failed=${fail}`); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('E2E ERROR', e.message); process.exit(2); });
