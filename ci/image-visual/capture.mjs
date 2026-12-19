// Local Chromium capture of vehicle cards with SYNTHETIC fixtures. Usage: node capture.mjs <label> <outDir> [--only=390]
// Emulates the Cloudinary derivatives that the real upload pipeline produces (card 600x400 fill, thumb 300x200 fill, url <=1400x900),
// so card/URL selection and sizing are measured; it is NOT hosted data and proves nothing about production images.
import { createRequire } from 'node:module';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path';
const require = createRequire(import.meta.url);
const sharp = require('sharp'); const { chromium } = require('playwright');
const [label = 'run', outDir = '/tmp/b1/shots'] = process.argv.slice(2);
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').split('=')[1];
const FX = process.env.FX_DIR || '/tmp/b1/fx'; const PORT = Number(process.env.PORT || 5190);
fs.mkdirSync(outDir, { recursive: true });
const cars = [
  ['hilux', '2016 Hilux doublecab (fixture)', 2400000, 189000, 'Diesel', 'Manual', 'Machakos', true, 2],
  ['cx5', '2020 Mazda CX5 (fixture)', 1900000, 124000, 'Diesel', 'Automatic', 'Kiambu rd', false, 4],
  ['lc', '2016 LANDCRUISER V8 (fixture)', 3500000, 165000, 'Petrol', 'Automatic', 'NAIROBI', true, 4],
  ['portrait', '2018 Portrait-photo fixture', 1500000, 90000, 'Petrol', 'Automatic', 'Nakuru', false, 1],
].map(([n, title, price, mileage, fuel, transmission, city, verified, count], i) => ({
  _id: `fx-${i}`, id: `fx-${i}`, title, brand: 'Fixture', model: n, year: 2016 + i, price, mileage, fuel, transmission, location_city: city, status: 'active', approved: true,
  dealer: verified ? { id: 'd1', role: 'dealer', dealerApprovedAt: '2026-01-01T00:00:00Z' } : { id: 'p1', role: 'user' }, isVerifiedDealer: verified,
  images: Array.from({ length: count }, (_, k) => ({ url: `https://fixtures.test/full/${n}.jpg?i=${k}`, card: `https://fixtures.test/card/${n}.jpg?i=${k}`, thumb: `https://fixtures.test/thumb/${n}.jpg?i=${k}` })),
}));
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: path.resolve(import.meta.dirname, '../..'), stdio: 'ignore', detached: true });
const kill = () => { try { process.kill(-server.pid, 'SIGKILL'); } catch {} };
process.on('exit', kill);
for (let i = 0; i < 90; i++) { try { execSync(`curl -sf http://127.0.0.1:${PORT}/ -o /dev/null`); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
const browser = await chromium.launch();
const widths = only ? [Number(only)] : [360, 390, 430, 768, 1024, 1280, 1440];
const report = [];
for (const w of widths) {
  const dpr = w <= 430 ? 3 : 1; // phones render at 3x; the desktop run is 1x
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: dpr, isMobile: w <= 430, hasTouch: w <= 430 });
  const page = await ctx.newPage(); const reqs = [];
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'fixtures.test') {
      const [, kind, file] = u.pathname.split('/'); const src = path.join(FX, file);
      let img = sharp(src);
      if (kind === 'card') img = img.resize(600, 400, { fit: 'cover' }).jpeg({ quality: 80 });
      else if (kind === 'thumb') img = img.resize(300, 200, { fit: 'cover' }).jpeg({ quality: 80 });
      else img = img.jpeg({ quality: 82 });
      const body = await img.toBuffer(); const meta = await sharp(body).metadata();
      reqs.push({ kind, file, bytes: body.length, w: meta.width, h: meta.height });
      return route.fulfill({ status: 200, contentType: 'image/jpeg', body, headers: { 'cache-control': 'public, max-age=3600' } });
    }
    if (u.pathname.startsWith('/api/cars') && !/\/api\/cars\/[^/]+/.test(u.pathname)) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: cars, pagination: { page: 1, limit: 12, total: cars.length, pages: 1 } }) });
    }
    if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data: [] }) });
    if (u.hostname.includes('google')) return route.abort();
    return route.continue();
  });
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[data-testid="inventory-grid"] article', { timeout: 60000 });
  await page.waitForTimeout(2500);
  if (w <= 430) { await page.getByRole('button', { name: 'List view' }).click(); await page.waitForTimeout(800); }
  const grid = page.locator('[data-testid="inventory-grid"]'); await grid.scrollIntoViewIfNeeded(); await page.waitForTimeout(1200);
  const imgs = await page.evaluate(() => [...document.querySelectorAll('[data-testid="inventory-grid"] article .kayard-vc-media img')].slice(0, 4).map((i) => {
    const r = i.getBoundingClientRect(); const cs = getComputedStyle(i);
    return { src: i.currentSrc.replace(/^https:\/\/fixtures.test/, ''), natural: [i.naturalWidth, i.naturalHeight], box: [Math.round(r.width), Math.round(r.height)], fit: cs.objectFit, opacity: cs.opacity, filter: cs.filter, dprNeeded: Math.round(r.width * devicePixelRatio) };
  }));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  await page.screenshot({ path: path.join(outDir, `${label}-${w}.png`) });
  report.push({ width: w, dpr, overflow, imgs, requests: reqs.length, bytes: reqs.reduce((a, r) => a + r.bytes, 0), kinds: Object.fromEntries(['full', 'card', 'thumb'].map((k) => [k, reqs.filter((r) => r.kind === k).length])) });
  await ctx.close();
}
fs.writeFileSync(path.join(outDir, `${label}-report.json`), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report.map((r) => ({ w: r.width, overflow: r.overflow, req: r.requests, kb: Math.round(r.bytes / 1024), kinds: r.kinds, first: r.imgs[0] })), null, 1));
await browser.close(); kill();
