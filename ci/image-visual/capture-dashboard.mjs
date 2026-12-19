// Local Chromium capture of the PERSONAL dashboard with SYNTHETIC data (mocked API). Usage: node capture-dashboard.mjs <label> <outDir> [--only=390]
import { createRequire } from 'node:module';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright'); const sharp = require('sharp');
const [label = 'dash', outDir = '/tmp/b1/dash'] = process.argv.slice(2);
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').split('=')[1];
const PORT = Number(process.env.PORT || 5191); fs.mkdirSync(outDir, { recursive: true });
const user = { id: 'u1', _id: 'u1', name: 'Purity Wanjiku', email: 'purity@example.test', role: 'user', emailVerified: true, isEmailVerified: true, phone: '+254700000000' };
const listing = { id: 'c1', _id: 'c1', brand: 'Mazda', model: 'CX5', year: 2020, mileage: 124000, fuel: 'Diesel', location_city: 'Kiambu Road, Nairobi', price: 1850000, views: 72, status: 'active', approved: true, updated_at: new Date(Date.now() - 7 * 864e5).toISOString(), images: [{ url: 'https://fixtures.test/cx5.jpg', thumb: 'https://fixtures.test/cx5.jpg' }] };
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: path.resolve(import.meta.dirname, '../..'), stdio: 'ignore', detached: true });
const kill = () => { try { process.kill(-server.pid, 'SIGKILL'); } catch {} }; process.on('exit', kill);
for (let i = 0; i < 90; i++) { try { execSync(`curl -sf http://127.0.0.1:${PORT}/ -o /dev/null`); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
const browser = await chromium.launch(); const widths = only ? [Number(only)] : [360, 390, 768, 1280]; const report = [];
const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
for (const w of widths) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: w <= 430 ? 2 : 1, isMobile: w <= 430, hasTouch: w <= 430 });
  const page = await ctx.newPage(); const logs = []; page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text().slice(0, 200)); }); page.on('pageerror', (e) => logs.push('PAGEERR ' + String(e).slice(0, 300)));
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url()); const p = u.pathname;
    if (u.hostname === 'fixtures.test') return route.fulfill({ status: 200, contentType: 'image/jpeg', body: await sharp({ create: { width: 600, height: 400, channels: 3, background: '#B7283A' } }).jpeg().toBuffer() });
    if (p === '/api/v1/auth/me') return json(route, { success: true, user });
    if (p === '/api/v1/auth/csrf') return json(route, { success: true, csrfToken: 'x' });
    if (p === '/api/cars/my-listings') return json(route, { success: true, data: [listing] });
    if (p.startsWith('/api/') && p.includes('seller-enquiries')) return json(route, { enquiries: [{ id: 'e1' }, { id: 'e2' }], count: 2, listingCount: 1 });
    if (p.startsWith('/api/') && p.includes('phone')) return json(route, { success: true, verified: false, phone: '+254700000000' });
    if (p.startsWith('/api/')) return json(route, { success: true, data: [], leads: [], enquiries: [] });
    if (u.hostname.includes('google')) return route.abort();
    return route.continue();
  });
  await page.goto(`http://127.0.0.1:${PORT}/?nav=dashboard`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-kayard-personal-banner]', { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(3500);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  const found = await page.evaluate(() => ({ banner: !!document.querySelector('[data-kayard-personal-banner]'), attention: !!document.querySelector('[data-kayard-attention]'), crumb: document.querySelector('[aria-label="Breadcrumb"]')?.textContent }));
  await page.screenshot({ path: path.join(outDir, `${label}-${w}.png`), fullPage: true });
  report.push({ width: w, overflow, ...found, text: (await page.evaluate(() => document.body.innerText)).slice(0, 200), logs: logs.slice(0, 6) }); await ctx.close();
}
fs.writeFileSync(path.join(outDir, `${label}-report.json`), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report)); await browser.close(); kill();
