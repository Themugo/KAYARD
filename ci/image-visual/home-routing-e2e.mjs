// Local Chromium end-to-end check of every homepage navigation control, per account type. SYNTHETIC mocked API.
import { createRequire } from 'node:module';
import { spawn, execSync } from 'node:child_process';
import path from 'node:path'; import fs from 'node:fs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const PORT = Number(process.env.PORT || 5195); const out = process.argv[2] || '/tmp/home-routing'; fs.mkdirSync(out, { recursive: true });
const W = Number(process.env.WIDTH || 390);
const users = {
  anon: null,
  user: { id: 'u1', _id: 'u1', name: 'Purity Wanjiku', email: 'p@example.test', role: 'user', emailVerified: true, isEmailVerified: true, phone: '+254700000000' },
  dealer: { id: 'd1', _id: 'd1', name: 'Makena Dealers', email: 'd@example.test', role: 'dealer', emailVerified: true, isEmailVerified: true, phone: '+254700000001' },
  superadmin: { id: 'a1', _id: 'a1', name: 'Owner', email: 'o@example.test', role: 'superadmin', emailVerified: true, isEmailVerified: true, phone: '+254700000002', permissions: ['*'] },
};
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: path.resolve(import.meta.dirname, '../..'), stdio: 'ignore', detached: true });
const kill = () => { try { process.kill(-server.pid, 'SIGKILL'); } catch {} }; process.on('exit', kill);
for (let i = 0; i < 90; i++) { try { execSync(`curl -sf http://127.0.0.1:${PORT}/ -o /dev/null`); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
const browser = await chromium.launch(); const results = [];
const ok = (name, pass, extra = '') => { results.push({ name, pass: !!pass, extra }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
const car = { _id: 'c1', id: 'c1', make: 'Toyota', model: 'Land Cruiser', title: '2016 Landcruiser V8', year: 2016, price: 3500000, status: 'active', images: [], location: 'Nairobi', dealer: { name: 'Makena Dealers' } };
async function open(role, url = '/') {
  const ctx = await browser.newContext({ viewport: { width: W, height: 900 }, deviceScaleFactor: 1, isMobile: W <= 430, hasTouch: W <= 430 });
  const page = await ctx.newPage(); const u = users[role];
  await page.route('**/*', async (route) => {
    const x = new URL(route.request().url()); const p = x.pathname;
    if (!p.startsWith('/api/')) { if (x.hostname.includes('google')) return route.abort(); return route.continue(); }
    if (p === '/api/v1/auth/me') return u ? json(route, { success: true, user: u }) : json(route, { success: false, message: 'Unauthorized' }, 401);
    if (p === '/api/v1/auth/csrf') return json(route, { success: true, data: { csrfToken: 'x'.repeat(40) }, csrfToken: 'x'.repeat(40) });
    if (/\/cars(\?|$)/.test(p + x.search) || p.endsWith('/cars')) return json(route, { success: true, data: [car], cars: [car], total: 1, pagination: { total: 1, page: 1, pages: 1 } });
    return json(route, { success: true, data: [], leads: [], enquiries: [] });
  });
  await page.goto(`http://127.0.0.1:${PORT}${url}`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('button[aria-label^="Sell a car"], [data-kayard-hero], h1', { timeout: 60000 }); await page.waitForTimeout(2500);
  return { ctx, page };
}
const here = (page) => { const x = new URL(page.url()); return `${x.pathname}${x.search}`; };
const heading = (page) => page.evaluate(() => (document.querySelector('h1')?.textContent || document.querySelector('[role="heading"]')?.textContent || '').trim().slice(0, 80));
const click = async (page, loc) => { const l = page.locator(loc).first(); await l.scrollIntoViewIfNeeded().catch(() => {}); await l.click({ timeout: 8000 }); await page.waitForTimeout(2500); };
const tile = (name) => `button[aria-label^="${name}"]`;
// 1. Sell a Car by account type
const sell = { anon: /\/login|\/signin|\/auth|nav=support/i, user: /nav=dashboard&section=create-listing/, dealer: /nav=dealer-dashboard.*section=inventory.*mode=new|nav=dealer-dashboard.*mode=new.*section=inventory/, superadmin: /^\/admin\/cars/ };
for (const role of Object.keys(users)) {
  const { ctx, page } = await open(role);
  const exists = await page.locator(tile('Sell a car —')).count();
  if (!exists) { ok(`[${role}] Sell a Car tile present`, false); await ctx.close(); continue; }
  await click(page, tile('Sell a car —'));
  const h = await heading(page); const u = here(page);
  ok(`[${role}] Sell a Car -> ${u}`, sell[role].test(u), `heading="${h}"`);
  if (role === 'user') ok(`[user] shows the personal listing workspace, not the operations dashboard`, !(await page.getByText('Platform Operations Dashboard').count()) && (await page.locator('[data-kayard-unified-personal-dashboard], [data-kayard-personal-banner]').count()) > 0);
  if (role === 'dealer') ok(`[dealer] stays in the dealer workspace, not the personal or operations dashboard`, !(await page.getByText('Platform Operations Dashboard').count()));
  if (role === 'superadmin') ok(`[superadmin] lands on a real admin page, not a Create Listing breadcrumb over the ops dashboard`, !/Create Listing/i.test(await page.locator('nav[aria-label="Page navigation"]').first().innerText().catch(() => '')));
  await page.screenshot({ path: path.join(out, `sell-${role}-${W}.png`) }); await ctx.close();
}
// 1b. Header "Sell Vehicle" / "Add Vehicle" action
for (const role of Object.keys(users)) {
  const { ctx, page } = await open(role); const b = page.locator('#cta-sell-car').first();
  if (!(await b.count()) || !(await b.isVisible())) { console.log(`SKIP [${role}] header sell action not visible`); await ctx.close(); continue; }
  await b.click(); await page.waitForTimeout(2500); const u = here(page);
  const expect = role === 'dealer' ? /nav=dealer-dashboard.*(inventory|mode=new)/ : sell[role];
  ok(`[${role}] header Sell/Add Vehicle -> ${u}`, expect.test(u)); await ctx.close();
}
// 1d. Mobile menu "Sell Vehicle" / "Add Vehicle" action
if (W <= 430) for (const role of Object.keys(users)) {
  const { ctx, page } = await open(role); await page.locator('.kayard-hamburger').first().click(); await page.waitForTimeout(1200);
  const b = page.locator('#mobile-cta-sell-car').first();
  if (!(await b.count())) { ok(`[${role}] mobile menu has no sell action (staff menu is administration only)`, role === 'superadmin'); await ctx.close(); continue; }
  await b.click(); await page.waitForTimeout(2500); const u = here(page);
  ok(`[${role}] mobile menu Sell/Add Vehicle -> ${u}`, (role === 'dealer' ? /nav=dealer-dashboard.*(inventory|mode=new)/ : sell[role]).test(u)); await ctx.close();
}
// 1c. Featured vehicle View Listing
{ const { ctx, page } = await open('anon'); const b = page.getByRole('button', { name: /View Listing/ }).first();
  if (await b.count()) { await b.scrollIntoViewIfNeeded(); await b.click(); await page.waitForTimeout(2500); ok(`[anon] View Listing opens the vehicle -> ${here(page)}`, /vehicleId=|\/vehicles?\//.test(here(page)) || (await page.locator('[role="dialog"]').count()) > 0); }
  else console.log('SKIP View Listing: no featured vehicle with mocked data'); await ctx.close(); }
// 2. Other homepage controls (signed-in personal account + anonymous)
const controls = [
  ['Auctions tile', tile('Auctions — browse'), /nav=discovery|\/auction/],
  ['Verified tile', tile('Verified vehicles'), /nav=inspections/],
];
for (const role of ['anon', 'user']) for (const [label, sel, re] of controls) {
  const { ctx, page } = await open(role); const n = await page.locator(sel).count();
  if (!n) { ok(`[${role}] ${label} present`, false); await ctx.close(); continue; }
  await click(page, sel); ok(`[${role}] ${label} -> ${here(page)}`, re.test(here(page)), `heading="${await heading(page)}"`); await ctx.close();
}
{ const { ctx, page } = await open('anon'); await click(page, tile('Find a car —')); const y = await page.evaluate(() => { const r = document.getElementById('market-results')?.getBoundingClientRect(); return r ? Math.round(r.top) : null; });
  ok('[anon] Find a Car scrolls to the inventory results and stays on the homepage', y !== null && y < 400 && here(page) === '/', `top=${y} url=${here(page)}`); await ctx.close(); }
// 3. Bottom dock
for (const role of ['anon', 'user']) for (const [label, re] of [['Auctions', /nav=discovery/], ['Services', /nav=inspections/], ['Account', role === 'anon' ? /\/login|\/signin|\/auth|nav=support|nav=dashboard/ : /nav=dashboard/], ['Home', /^\/(\?|$)/]]) {
  const { ctx, page } = await open(role); const b = page.locator('nav.kayard-mobile-bottom-nav button', { hasText: label });
  if (W > 430 || !(await b.count())) { await ctx.close(); continue; }
  await b.first().click(); await page.waitForTimeout(2200); ok(`[${role}] dock ${label} -> ${here(page)}`, re.test(here(page))); await ctx.close();
}
// 4. Lower-page buttons
for (const [label, name, re] of [['View Auctions', /View Auctions/, /nav=discovery/], ['Request an Inspection', /Request an Inspection/, /nav=inspections/], ['Sell Your Vehicle (user)', /Sell Your Vehicle/, /nav=dashboard&section=my-vehicles/]]) {
  const { ctx, page } = await open('user'); const b = page.getByRole('button', { name }).last();
  if (!(await b.count())) { console.log(`SKIP ${label}: not rendered with the mocked data`); await ctx.close(); continue; }
  await b.scrollIntoViewIfNeeded(); await b.click(); await page.waitForTimeout(2200); ok(`${label} -> ${here(page)}`, re.test(here(page))); await ctx.close();
}
{ const { ctx, page } = await open('dealer'); const b = page.getByRole('button', { name: /Sell Your Vehicle/ }).last();
  if (await b.count()) { await b.scrollIntoViewIfNeeded(); await b.click(); await page.waitForTimeout(2500); ok(`[dealer] Sell Your Vehicle -> ${here(page)}`, /nav=dealer-dashboard/.test(here(page)) && /inventory/.test(here(page))); }
  await ctx.close(); }
fs.writeFileSync(path.join(out, 'home-routing-report.json'), JSON.stringify(results, null, 2)); await browser.close(); kill();
console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`);
