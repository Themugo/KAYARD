// Real-browser check of the PUBLIC inspection marketplace page (/inspections). The API is STUBBED with Playwright routes, so this proves the
// UI rendering contract only (canonical model label shown, nothing invented for unclassified rows, empty state, no overflow) - NOT the backend
// (backend discovery filtering/allowlist is certified by journeys 44 and 46). Opt-in like 43/45: needs Chromium + Vite.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { check, finish } from './lib.mjs';
const require = createRequire('/opt/npm-tools/');
const { chromium } = require('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const OUT = `${process.env.KAYARD_CI_OUT || new URL('./out/', import.meta.url).pathname}/browser-auto`;
fs.mkdirSync(OUT, { recursive: true });
const PORT = 5196;
const vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore', detached: true });
const up = async () => { for (let i = 0; i < 90; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/`)).ok) return true; } catch {} await new Promise((r) => setTimeout(r, 1000)); } return false; };
const mk = (id, name, model) => ({ id, companyName: name, contact: { email: '', phone: '' }, location: { country: 'KE', county: 'Nairobi', town: 'Westlands' }, businessHours: {}, operatingModel: { hasWorkshop: false, offersMobile: true, mobileFee: 0, weekendAvailable: true }, specializations: [], packages: [], stats: {}, verification: { status: 'verified' }, businessModel: model });
const ITEMS = [
  mk('a1', 'Westlands Inspection Co', { code: 'inspection_company', label: 'Vehicle Inspection Business' }),
  mk('a2', 'Legacy Unclassified Ltd', null),
];
try {
  check('vite dev server starts', await up());
  const browser = await chromium.launch();
  for (const scenario of ['populated', 'empty']) {
    for (const w of [360, 768, 1280]) {
      const ctx = await browser.newContext({ viewport: { width: w, height: 900 } }); const page = await ctx.newPage();
      const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
      await page.route((u) => u.pathname.startsWith('/api/'), (route) => {
        const url = route.request().url();
        const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
        if (/\/api\/inspection\/providers(\?|$)/.test(url)) return json({ success: true, data: scenario === 'populated' ? { items: ITEMS, total: ITEMS.length } : { items: [], total: 0 } });
        if (/\/api\/(v\d+\/)?(cars|vehicles|auctions|dealers)/.test(url)) return json({ success: true, data: [], cars: [] });
        return json({ success: true, data: {} });
      });
      await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'domcontentloaded' });
      await page.locator('footer').getByRole('button', { name: 'Auto services' }).click({ timeout: 30000 });
      await page.waitForTimeout(4000);
      const text = await page.evaluate(() => document.body.innerText);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (scenario === 'populated') {
        const badges = await page.$$eval('[data-testid=provider-business-model]', (els) => els.map((e) => e.textContent.trim()));
        check(`${w}px populated: both providers render`, /Westlands Inspection Co/.test(text) && /Legacy Unclassified Ltd/.test(text), text.slice(0, 200));
        check(`${w}px populated: exactly one canonical badge, none invented for the unclassified row`, JSON.stringify(badges) === JSON.stringify(['Vehicle Inspection Business']), badges);
      } else {
        check(`${w}px empty: no provider cards and no model badge`, (await page.$$('[data-testid=provider-business-model]')).length === 0 && !/Westlands Inspection Co/.test(text));
      }
      check(`${w}px ${scenario}: no legacy individual type text`, !/individual_inspector|individual_mechanic|Inspector or mechanic/i.test(text));
      check(`${w}px ${scenario}: no horizontal overflow`, overflow <= 1, overflow);
      check(`${w}px ${scenario}: no uncaught page errors`, errors.length === 0, errors.slice(0, 2));
      await page.screenshot({ path: `${OUT}/discovery-${scenario}-${w}.png`, fullPage: true });
      await ctx.close();
    }
  }
  await browser.close();
} finally { (() => { try { process.kill(-vite.pid, 'SIGTERM'); } catch { vite.kill('SIGTERM'); } })(); }
finish('48_inspection_discovery_browser');
