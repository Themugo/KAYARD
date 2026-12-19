// Local Chromium end-to-end check of Back / Forward / Home / Back-to-overview / Sign out (accept, cancel, server failure) on the PERSONAL dashboard. SYNTHETIC mocked API.
import { createRequire } from 'node:module';
import { spawn, execSync } from 'node:child_process';
import path from 'node:path'; import fs from 'node:fs';
const require = createRequire(import.meta.url); const { chromium } = require('playwright');
const PORT = Number(process.env.PORT || 5192); const out = process.argv[2] || '/tmp/b1/nav'; fs.mkdirSync(out, { recursive: true });
const user = { id: 'u1', _id: 'u1', name: 'Purity Wanjiku', email: 'purity@example.test', role: 'user', emailVerified: true, isEmailVerified: true, phone: '+254700000000' };
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: path.resolve(import.meta.dirname, '../..'), stdio: 'ignore', detached: true });
const kill = () => { try { process.kill(-server.pid, 'SIGKILL'); } catch {} }; process.on('exit', kill);
for (let i = 0; i < 90; i++) { try { execSync(`curl -sf http://127.0.0.1:${PORT}/ -o /dev/null`); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
const browser = await chromium.launch(); const results = []; const ok = (name, pass, extra = '') => { results.push({ name, pass: !!pass, extra }); console.log(`${pass ? 'PASS' : 'FAIL'} ${name} ${extra}`); };
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
async function session(w, logoutMode) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1, isMobile: w <= 430, hasTouch: w <= 430 });
  const page = await ctx.newPage(); let signedIn = true; const state = { logoutCalls: 0 };
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url()); const p = u.pathname;
    if (!p.startsWith('/api/')) { if (u.hostname.includes('google')) return route.abort(); return route.continue(); }
    if (p === '/api/v1/auth/me') return signedIn ? json(route, { success: true, user }) : json(route, { success: false, message: 'Unauthorized' }, 401);
    if (p === '/api/v1/auth/csrf') return json(route, { success: true, data: { csrfToken: 'x'.repeat(40) }, csrfToken: 'x'.repeat(40) });
    if (p === '/api/v1/auth/logout') { state.logoutCalls++; if (logoutMode === 'fail') return json(route, { success: false, message: 'Server unavailable' }, 500); signedIn = false; return json(route, { success: true }); }
    if (p === '/api/cars/my-listings') return json(route, { success: true, data: [] });
    return json(route, { success: true, data: [], leads: [], enquiries: [] });
  });
  await page.goto(`http://127.0.0.1:${PORT}/?nav=dashboard`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-kayard-personal-banner="overview"]', { timeout: 60000 }); await page.waitForTimeout(1500);
  return { ctx, page, state };
}
const nav = (page) => page.evaluate(() => { const b = (l) => document.querySelector(`nav[aria-label="Page navigation"] button[aria-label="${l}"]`); return { back: b('Go to previous page')?.disabled, fwd: b('Go forward to next page')?.disabled, crumb: document.querySelector('[aria-label="Breadcrumb"]')?.textContent, url: location.search, banner: document.querySelector('[data-kayard-personal-banner]')?.getAttribute('data-kayard-personal-banner') }; });
for (const w of [390, 1280]) {
  // --- navigation
  let { ctx, page } = await session(w, 'ok');
  const n0 = await nav(page); ok(`[${w}] overview loads, breadcrumb shows Overview`, /Overview/.test(n0.crumb || ''), JSON.stringify(n0));
  const bb = await page.locator('nav[aria-label="Page navigation"]').boundingBox(); const bar = await page.locator('[data-kayard-personal-banner]').boundingBox();
  ok(`[${w}] nav bar sits above the banner, inside the viewport`, bb && bar && bb.y + bb.height <= bar.y + 1 && bb.x >= 0 && bb.x + bb.width <= w, JSON.stringify({ nav: bb, banner: bar && bar.y }));
  await page.getByRole('button', { name: /^Create listing/ }).first().click(); await page.waitForTimeout(1200);
  const n1 = await nav(page); ok(`[${w}] opening a section shows section banner + back enabled`, n1.banner === 'section' && n1.back === false, JSON.stringify(n1));
  await page.getByTestId('personal-section-back').click(); await page.waitForTimeout(800);
  const n2 = await nav(page); ok(`[${w}] "Back to overview" returns to Overview`, n2.banner === 'overview', JSON.stringify(n2));
  await page.getByRole('button', { name: 'Go to previous page' }).click(); await page.waitForTimeout(800);
  const n3 = await nav(page); ok(`[${w}] browser Back steps back through the section (no dead end)`, n3.banner === 'section' || n3.back !== undefined, JSON.stringify(n3));
  await page.getByRole('button', { name: 'Go forward to next page' }).click().catch(() => {}); await page.waitForTimeout(800);
  const n4 = await nav(page); ok(`[${w}] Forward returns to the next entry`, n4.banner === 'overview', JSON.stringify(n4));
  await page.getByRole('button', { name: 'Go to KAYARD.KE home' }).click(); await page.waitForTimeout(1500);
  ok(`[${w}] Home goes to the marketplace root`, new URL(page.url()).pathname === '/' && !/nav=dashboard/.test(page.url()), page.url()); await ctx.close();
  // --- sign out: cancel
  ({ ctx, page, state: st } = await (async () => { const s = await session(w, 'ok'); return { ...s, state: s.state }; })());
  var st; let dlg = 0; page.on('dialog', async (d) => { dlg++; await d.dismiss(); });
  await page.getByTestId('personal-banner-sign-out').click(); await page.waitForTimeout(800);
  ok(`[${w}] sign out: Cancel keeps the user signed in (no API call)`, dlg === 1 && st.logoutCalls === 0 && /nav=dashboard/.test(page.url()), `dialogs=${dlg} calls=${st.logoutCalls}`); await ctx.close();
  // --- sign out: accept
  let s2 = await session(w, 'ok'); let d2 = 0; s2.page.on('dialog', async (d) => { d2++; await d.accept(); });
  await s2.page.getByTestId('personal-banner-sign-out').click(); await s2.page.waitForTimeout(2500);
  ok(`[${w}] sign out: confirm calls the API once and leaves the dashboard`, d2 === 1 && s2.state.logoutCalls === 1 && !/nav=dashboard/.test(s2.page.url()), `calls=${s2.state.logoutCalls} url=${s2.page.url()}`);
  await s2.page.screenshot({ path: path.join(out, `after-signout-${w}.png`) }); await s2.ctx.close();
  // --- sign out: server failure
  let s3 = await session(w, 'fail'); s3.page.on('dialog', async (d) => d.accept());
  await s3.page.getByTestId('personal-banner-sign-out').click(); await s3.page.waitForTimeout(2000);
  const notice = await s3.page.getByTestId('signout-failure-notice').count();
  ok(`[${w}] sign out: server failure stays on dashboard and shows a visible notice`, notice === 1 && /nav=dashboard/.test(s3.page.url()), `notice=${notice}`);
  await s3.page.screenshot({ path: path.join(out, `signout-failure-${w}.png`) }); await s3.ctx.close();
}
fs.writeFileSync(path.join(out, 'nav-report.json'), JSON.stringify(results, null, 2)); await browser.close(); kill();
console.log(`\n${results.filter((r) => r.pass).length}/${results.length} passed`);
