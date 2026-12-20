// REAL BROWSER verification (Chromium via Playwright) of Public Content management against the disposable stack:
// public About / How it works / footer rendering and responsiveness, the admin editor (draft -> preview -> publish -> unpublish),
// visitor isolation from drafts, field-level validation (XSS input), and the footer contact line.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { makeUser, q, check, finish, B } from './lib.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(new URL('../..', import.meta.url).pathname);
const OUT = process.env.KAYARD_CI_OUT || path.join(ROOT, 'ci/db-journeys/out');
const SHOTS = path.join(OUT, 'browser55'); fs.mkdirSync(SHOTS, { recursive: true });
const PORT = 5198; const BASE = `http://127.0.0.1:${PORT}`;
const adminU = await makeUser({ tag: 'br55adm', dbRole: 'superadmin' });
q(`update public_content_documents set draft=null, draft_revision=0, published=null, published_revision=null, published_at=null, published_by=null`); // known-clean start (the revision log is append-only and is left alone)

const vite = spawn('npx', ['vite', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], { cwd: ROOT, env: { ...process.env, VITE_DEV_API_TARGET: B, VITE_API_URL: '' }, stdio: 'ignore' });
process.on('exit', () => { try { vite.kill('SIGTERM'); } catch { /* gone */ } });
for (let i = 0; i < 60; i++) { try { const r = await fetch(BASE + '/'); if (r.ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 1000)); }

const browser = await chromium.launch();
const errors = [];
const visitor = async (w = 1280) => { const c = await browser.newContext({ viewport: { width: w, height: 900 } }); const p = await c.newPage(); p.on('pageerror', (e) => errors.push(String(e).slice(0, 200))); return { c, p }; };
const go = async (p, url) => { await p.goto(BASE + url, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(2200); };
const overflow = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const text = async (p) => (await p.locator('body').innerText()).replace(/\s+/g, ' ');

// ---- A. public pages: default content, responsive, no overflow
for (const w of [360, 768, 1280]) {
  const { c, p } = await visitor(w);
  await go(p, '/about');
  const t = await text(p);
  check(`A. /about renders the default copy at ${w}px`, /About KAYARD\.KE/.test(t) && /Our mission/.test(t) && /marketplace brand of Kayard Motor Hub/.test(t), t.slice(0, 200));
  check(`A. /about has no horizontal overflow at ${w}px`, (await overflow(p)) <= 1, await overflow(p));
  check(`A. the page footer links come from the footer config (${w}px)`, (await p.getByTestId('public-footer-compact').getByRole('link').allTextContents()).join('|') === 'How It Works|About KAYARD.KE|Terms of Service|Privacy Policy|Support & disputes');
  if (w === 360) await p.screenshot({ path: path.join(SHOTS, 'about-360.png'), fullPage: true });
  await go(p, '/how-it-works');
  const h = await text(p);
  check(`A. /how-it-works renders all nine default steps at ${w}px`, [...Array(9)].every((_, i) => h.includes(`${i + 1}. `)) && /Good to know/.test(h) && (await overflow(p)) <= 1, h.slice(0, 160));
  await c.close();
}
{
  const { c, p } = await visitor(360);
  await go(p, '/');
  const f = p.getByTestId('public-footer');
  check('A. the homepage footer renders from the footer config with the original links', await f.isVisible() && (await f.getByRole('navigation', { name: 'Explore KAYARD.KE' }).getByRole('link').count()) === 10 && (await f.getByRole('navigation', { name: 'Legal' }).getByRole('link').count()) === 2);
  check('A. the footer shows NO contact details by default (owner must confirm them first)', (await p.getByTestId('footer-contact').count()) === 0 && !/kayard\.space/.test(await text(p)));
  check('A. no horizontal overflow on the homepage at 360px', (await overflow(p)) <= 1, await overflow(p));
  await f.scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(SHOTS, 'footer-home-360.png') });
  // a footer link navigates (was a button before: behaviour preserved)
  await f.getByRole('link', { name: 'Auctions' }).click(); await p.waitForTimeout(1500);
  check('A. a footer destination link still opens the auctions view', /nav=auctions|auction/i.test(p.url()), p.url());
  await c.close();
}

// ---- B. admin editor lifecycle
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 } });
await ctx.addCookies(Object.entries(adminU.jar).map(([name, value]) => ({ name, value, domain: '127.0.0.1', path: '/' })));
const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
page.on('dialog', (d) => { void d.accept(); });
await go(page, '/admin/public-platform');
const hub = await text(page);
check('B. the Public Platform hub lists About, How it works and Footer as live and managed', /About page/.test(hub) && /How it works page/.test(hub) && /Footer: description/.test(hub));
await go(page, '/admin/public-platform?edit=about');
check('B. the About editor opens with the status line and preview', await page.getByTestId('public-content-editor').isVisible() && /Not published/.test(await page.getByTestId('pce-status').innerText()) && await page.getByTestId('pce-preview').isVisible());
const NEW_INTRO = 'A browser-edited introduction for KAYARD.KE visitors.';
await page.locator('[id="f-intro"]').fill(NEW_INTRO);
check('B. the live preview reflects the edit before saving', (await page.getByTestId('pce-preview').innerText()).includes(NEW_INTRO));
check('B. Publish is disabled while there are unsaved edits', await page.getByTestId('pce-publish').isDisabled());
// validation: markup must be refused with a field error and nothing saved
await page.locator('[id="f-title"]').fill('<img src=x onerror=alert(1)>');
await page.getByTestId('pce-save').click(); await page.waitForTimeout(1200);
check('B. markup in a field is refused with a field-level error', (await page.getByTestId('err-title').count()) === 1, await page.getByTestId('pce-message').innerText().catch(() => ''));
await page.locator('[id="f-title"]').fill('About KAYARD.KE');
await page.getByTestId('pce-save').click(); await page.waitForTimeout(1200);
check('B. the draft saves and says the public site is unchanged', /Draft saved/.test(await page.getByTestId('pce-message').innerText()), await page.getByTestId('pce-message').innerText().catch(() => ''));
{ const { c, p } = await visitor(1280); await go(p, '/about');
  check('B. a visitor still sees the OLD copy while only a draft exists', !(await text(p)).includes(NEW_INTRO) && /vehicle marketplace built for Kenya/.test(await text(p))); await c.close(); }
await page.getByTestId('pce-publish').click(); await page.waitForTimeout(1500);
check('B. publishing reports success', /Published/.test(await page.getByTestId('pce-message').innerText()), await page.getByTestId('pce-message').innerText().catch(() => ''));
{ const { c, p } = await visitor(1280); await go(p, '/about');
  check('B. a visitor now sees the PUBLISHED copy', (await text(p)).includes(NEW_INTRO)); await p.screenshot({ path: path.join(SHOTS, 'about-published-1280.png'), fullPage: true }); await c.close(); }
await page.getByTestId('pce-unpublish').click(); await page.waitForTimeout(1500);
{ const { c, p } = await visitor(1280); await go(p, '/about');
  check('B. after unpublish a visitor sees the built-in default again', !(await text(p)).includes(NEW_INTRO) && /vehicle marketplace built for Kenya/.test(await text(p))); await c.close(); }

// ---- C. footer: contact line appears only when filled and shown
await go(page, '/admin/public-platform?edit=footer');
check('C. the footer editor opens with the contact-confirmation notice', /confirms the public email/.test(await page.getByTestId('public-content-editor').innerText()));
await page.locator('[id="f-contact.email"]').fill('hello@example.com');
await page.getByLabel('Show Email').check();
await page.getByTestId('pce-save').click(); await page.waitForTimeout(1200);
await page.getByTestId('pce-publish').click(); await page.waitForTimeout(1500);
{ const { c, p } = await visitor(390); await go(p, '/');
  const a = p.getByTestId('footer-support-email');
  check('C. the published footer shows the confirmed email as a mailto link', (await a.count()) === 1 && (await a.getAttribute('href')) === 'mailto:hello@example.com', await p.getByTestId('public-footer').innerText().catch(() => 'no footer'));
  check('C. no horizontal overflow with contact shown at 390px', (await overflow(p)) <= 1); await p.getByTestId('public-footer').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(SHOTS, 'footer-contact-390.png') }); await c.close(); }
await page.getByTestId('pce-unpublish').click(); await page.waitForTimeout(1200);

check('D. no uncaught page errors during the run', errors.length === 0, errors.slice(0, 3));
await browser.close();
finish('55_public_content_browser');
