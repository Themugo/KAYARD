// REAL BROWSER verification (Chromium) of: footer link destinations and duplicates, the footer logo (default and hosted-like custom logo),
// legacy-control notices, the single onboarding editor (Settings) vs the Command Centre pointer, and the About / How it works pages.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { makeUser, q, check, finish, B } from './lib.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(new URL('../..', import.meta.url).pathname);
const OUT = process.env.KAYARD_CI_OUT || path.join(ROOT, 'ci/db-journeys/out');
const SHOTS = path.join(OUT, 'browser57'); fs.mkdirSync(SHOTS, { recursive: true });
const PORT = 5197; const BASE = `http://127.0.0.1:${PORT}`;
const adminU = await makeUser({ tag: 'br57adm', dbRole: 'superadmin' });
q(`update public_content_documents set draft=null, draft_revision=0, published=null, published_revision=null, published_at=null, published_by=null`);

const vite = spawn('npx', ['vite', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], { cwd: ROOT, env: { ...process.env, VITE_DEV_API_TARGET: B, VITE_API_URL: '' }, stdio: 'ignore' });
process.on('exit', () => { try { vite.kill('SIGTERM'); } catch { /* gone */ } });
for (let i = 0; i < 60; i++) { try { const r = await fetch(BASE + '/'); if (r.ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 1000)); }
const browser = await chromium.launch();
const errors = []; const consoleErrs = []; // consoleErrs: diagnostics only
const go = async (p, url, wait = 2200) => { await p.goto(BASE + url, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(wait); };
const text = async (p) => (await p.locator('body').innerText()).replace(/\s+/g, ' ');
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const newPage = async (w = 1280, authed = false) => {
  const c = await browser.newContext({ viewport: { width: w, height: 1000 }, deviceScaleFactor: 2 });
  if (authed) await c.addCookies(Object.entries(adminU.jar).map(([name, value]) => ({ name, value, domain: '127.0.0.1', path: '/' })));
  const p = await c.newPage(); p.on('pageerror', (e) => errors.push(String(e).slice(0, 200))); p.on('console', (m) => { if (m.type() === 'error') consoleErrs.push(m.text().slice(0, 400)); }); return { c, p };
};

// ---- A. footer links: every destination resolves; none duplicated
{
  const { c, p } = await newPage(1280);
  await go(p, '/');
  if (!(await p.getByTestId('public-footer').count())) { // diagnostics only: record what the homepage rendered instead
    const t = (await p.locator('body').innerText()).replace(/\s+/g, ' ').slice(0, 600);
    console.log('DIAG homepage has no footer; url=' + p.url() + ' body=' + t + ' console=' + JSON.stringify(consoleErrs.slice(0, 6)));
    await p.screenshot({ path: path.join(SHOTS, 'diag-homepage-no-footer.png') });
  }
  const hrefs = await p.getByTestId('public-footer').getByRole('link').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  check('A. the homepage footer has 12 links (10 explore + 2 legal)', hrefs.length === 12, hrefs);
  check('A. no two footer links share a destination', new Set(hrefs).size === hrefs.length, hrefs);
  let bad = [];
  for (const h of hrefs) {
    const { c: c2, p: p2 } = await newPage(390);
    const resp = await p2.goto(BASE + h, { waitUntil: 'domcontentloaded' }); await p2.waitForTimeout(1800);
    const t = await text(p2);
    if (!resp || resp.status() >= 400 || t.length < 200 || /page not found|404/i.test(t.slice(0, 400))) bad.push([h, resp?.status(), t.slice(0, 80)]);
    await c2.close();
  }
  check('A. every footer destination opens a real page', bad.length === 0, bad);
  await c.close();
}

// ---- B. the footer logo: default asset
async function logoProbe(p) {
  const img = p.getByTestId('public-footer').locator('img').first();
  await img.scrollIntoViewIfNeeded(); await p.waitForTimeout(800);
  return img.evaluate((el) => new Promise((resolve) => {
    const done = () => {
      const r = el.getBoundingClientRect();
      const cv = document.createElement('canvas'); cv.width = el.naturalWidth || 1; cv.height = el.naturalHeight || 1;
      const ctx = cv.getContext('2d'); let lum = null;
      try { ctx.drawImage(el, 0, 0); const d = ctx.getImageData(0, 0, cv.width, cv.height).data; let s = 0, n = 0; for (let i = 0; i < d.length; i += 4) { if (d[i + 3] > 40) { s += (d[i] + d[i + 1] + d[i + 2]) / 3; n++; } } lum = n ? s / n : null; } catch { lum = 'tainted'; }
      const bg = getComputedStyle(el.closest('footer')).backgroundColor; const plate = el.parentElement && el.parentElement.dataset.testid === 'footer-logo-plate' ? getComputedStyle(el.parentElement).backgroundColor : null;
      resolve({ plate, complete: el.complete, naturalWidth: el.naturalWidth, w: Math.round(r.width), h: Math.round(r.height), lum, bg, src: el.currentSrc.replace(location.origin, '') });
    };
    if (el.complete) done(); else el.addEventListener('load', done, { once: true });
  }));
}
{
  const { c, p } = await newPage(390);
  await go(p, '/');
  const pr = await logoProbe(p);
  check('B. default footer logo loads, has size, and is a light logo for the dark footer', pr.complete && pr.naturalWidth > 0 && pr.w >= 40 && typeof pr.lum === 'number' && pr.lum > 150, pr);
  await p.getByTestId('public-footer').screenshot({ path: path.join(SHOTS, 'footer-default-logo-390.png') });
  await c.close();
}
// hosted-like state: an uploaded custom logo (dark artwork for a light background) is set on the branding
q(`update platform_config set branding = coalesce(branding,'{}'::jsonb) || '{"logoType":"image","logoUrl":"/branding/kayard-ke-logo-wordmark.png"}'::jsonb`);
await new Promise((r) => setTimeout(r, 400));
{
  const { c, p } = await newPage(390);
  await go(p, '/');
  const pr = await logoProbe(p);
  console.log('INFO custom (hosted-like) footer logo probe:', JSON.stringify(pr));
  check('B. with an uploaded custom logo the footer still shows a readable logo (light artwork, or a safe fallback)', pr.complete && pr.naturalWidth > 0 && ((typeof pr.lum === 'number' && pr.lum > 150) || pr.plate === 'rgb(255, 255, 255)'), pr);
  await p.getByTestId('public-footer').screenshot({ path: path.join(SHOTS, 'footer-custom-logo-390.png') });
  await c.close();
}
q(`update platform_config set branding = branding - 'logoType' - 'logoUrl'`);

// ---- C. admin: single onboarding editor, Command Centre pointer, legacy notices
{
  const { c, p } = await newPage(1280, true);
  p.on('dialog', (d) => { void d.accept(); });
  await go(p, '/admin/settings?tab=onboarding');
  const selects = await p.locator('select[id^="onb-"]').count();
  check('C. Settings opens directly on the Onboarding tab with the editable policy controls (once)', selects >= 2 && (await p.getByTestId('one-time-approval-policy').count()) === 1, selects);
  check('C. the one-time approval policy sentence is shown exactly', (await p.getByTestId('one-time-approval-policy').innerText()).trim() === 'KAYARD.KE approves dealers once during initial onboarding. Approved dealers independently manage their normal business operations. Platform-wide policy enforcement remains applicable.');
  const body = await text(p);
  check('C. nothing offers recurring or routine re-approval of approved dealers', !/re-?approv|recurring approval|reapply|renew(al)? approval/i.test(body), body.match(/.{40}re-?approv.{40}/i)?.[0]);
  await p.screenshot({ path: path.join(SHOTS, 'settings-onboarding.png'), fullPage: true });
  await p.evaluate(() => sessionStorage.setItem('kayard.admin.command-centre.view.v1', JSON.stringify({ module: 'onboarding' })));
  const key = await p.evaluate(() => Object.keys(sessionStorage));
  await go(p, '/admin');
  let notice = await p.getByTestId('onboarding-moved-notice').count();
  if (!notice) { // fall back to the real UI: open the specialist tools and choose Onboarding
    const tools = p.getByRole('button', { name: /specialist tools|more tools|tools/i }).first();
    if (await tools.count()) await tools.click().catch(() => {});
    const btn = p.getByRole('button', { name: 'Onboarding module' });
    if (await btn.count()) { await btn.click(); await p.waitForTimeout(800); }
    notice = await p.getByTestId('onboarding-moved-notice').count();
  }
  check('C. the Command Centre Onboarding tab shows only the pointer', notice === 1 && (await p.locator('select[id^="onb-"]').count()) === 0, key);
  if (notice) check('C. the pointer links to Settings > Onboarding', (await p.getByTestId('onboarding-moved-notice').getByRole('link').getAttribute('href')) === '/admin/settings?tab=onboarding');
  await go(p, '/admin/settings?tab=general');
  check('C. Settings > General marks support email/phone as legacy and links to the footer editor', (await p.getByTestId('legacy-support-contact-notice').count()) === 1 && (await p.getByTestId('legacy-support-contact-notice').getByRole('link').getAttribute('href')) === '/admin/public-platform?edit=footer');
  await go(p, '/admin/settings?tab=branding');
  check('C. Settings > Branding marks the footer fields as legacy and links to the footer editor', (await p.getByTestId('legacy-footer-notice').count()) === 1);
  await go(p, '/admin/public-platform');
  const hub = await text(p);
  check('C. the hub shows the footer editor and the single onboarding location', /Footer: description/.test(hub) && /Onboarding/.test(hub));
  await c.close();
}

// ---- D. About and How it works in a browser at phone width (default content)
{
  const { c, p } = await newPage(360);
  await go(p, '/about'); const a = await text(p);
  check('D. /about renders at 360px without overflow and with the brand/legal-entity wording intact', /KAYARD\.KE/.test(a) && /Kayard Motor Hub/.test(a) && (await overflow(p)) <= 1);
  await go(p, '/how-it-works'); const h = await text(p);
  check('D. /how-it-works renders at 360px without overflow', /How KAYARD\.KE works/.test(h) && (await overflow(p)) <= 1);
  check('D. no retired brand spelling on the public pages', !/KAYAD(?!\w*\.)\b|KAYAD\.KE|kayad\.space/.test(a + h));
  await c.close();
}
check('E. no uncaught page errors during the run', errors.length === 0, errors.slice(0, 3));
await browser.close();
finish('57_footer_onboarding_browser');
