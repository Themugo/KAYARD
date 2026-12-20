// Real-browser check of the public registration chooser (no backend needed: the chooser makes no API call).
// Opt-in like journey 43: needs Chromium + Vite. Evidence: PNGs in out/browser-auto/.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { check, finish } from './lib.mjs';
const require = createRequire('/opt/npm-tools/');
const { chromium } = require('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const OUT = `${process.env.KAYARD_CI_OUT || new URL('./out/', import.meta.url).pathname}/browser-auto`;
fs.mkdirSync(OUT, { recursive: true });
const PORT = 5198;
const vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, env: { ...process.env, VITE_DEV_API_TARGET: 'http://127.0.0.1:5055' }, stdio: 'ignore', detached: true });
const up = async () => { for (let i = 0; i < 90; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/`)).ok) return true; } catch {} await new Promise((r) => setTimeout(r, 1000)); } return false; };
try {
  check('vite dev server starts', await up());
  const browser = await chromium.launch();
  for (const w of [320, 360, 390, 430, 768, 1024, 1280, 1440, 1750]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: 900 } }); const page = await ctx.newPage();
    await page.goto(`http://127.0.0.1:${PORT}/register`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[role=radio]', { timeout: 20000 });
    const cards = await page.$$eval('[role=radio]', (els) => els.map((e) => (e.querySelector('strong')?.textContent || '').trim()));
    const text = await page.evaluate(() => document.body.innerText);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    check(`${w}px shows exactly two business options plus personal and dealer`, JSON.stringify(cards) === JSON.stringify(['Personal account', 'Dealer', 'Vehicle Inspection Business', 'Garage & Automotive Services Business']), cards);
    check(`${w}px no third business model text (inspector/mechanic/roadside as account type)`, !/Inspector or mechanic|Independent mechanic \/ technician|Roadside (operator|provider) account/i.test(text));
    check(`${w}px each business option explains who/services/verification/staff`, ['Who should register', 'Verification', 'Staff', 'Specialisations'].every((l) => text.includes(l)));
    check(`${w}px no horizontal page overflow`, overflow <= 1, overflow);
    await page.screenshot({ path: `${OUT}/register-chooser-${w}.png`, fullPage: true });
    if (w === 390) {
      await page.getByRole('radio', { name: /Vehicle Inspection Business/ }).click();
      await page.waitForSelector('text=Create your account', { timeout: 10000 });
      const t = await page.evaluate(() => document.body.innerText);
      check('selecting Vehicle Inspection Business opens the personal-account step first (no business form before an account)', /Full name/.test(t) && /Vehicle Inspection Business/.test(t));
      await page.screenshot({ path: `${OUT}/register-inspection-step-390.png`, fullPage: true });
    }
    await ctx.close();
  }
  await browser.close();
} finally { (() => { try { process.kill(-vite.pid, 'SIGTERM'); } catch { vite.kill('SIGTERM'); } })(); }
finish('45_auto_services_registration_browser');
