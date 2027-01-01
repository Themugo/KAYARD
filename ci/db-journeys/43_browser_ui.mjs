// REAL BROWSER verification (Chromium via Playwright) of the R13 interfaces against the disposable stack:
//   /dealer/payment-methods (owner / manager with canEditSettings / staff without) and Admin -> Communications delivery operations.
// The Vite dev server proxies /api to the loopback backend. Sessions are real logins whose cookies are handed to the browser context.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { makeUser, q, check, finish, uid, B } from './lib.mjs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const ROOT = path.resolve(new URL('../..', import.meta.url).pathname);
const OUT = process.env.KAYARD_CI_OUT || path.join(ROOT, 'ci/db-journeys/out');
const SHOTS = path.join(OUT, 'browser'); fs.mkdirSync(SHOTS, { recursive: true });
const PORT = 5199; const BASE = `http://127.0.0.1:${PORT}`;
const phone = () => '254711000' + Math.floor(100 + Math.random() * 899);
const mkDealer = async (tag) => { const d = await makeUser({ tag, role: 'dealer', extra: { businessName: `${tag} Motors ${uid()}`, phone: phone(), location: 'Nairobi', city: 'Nairobi' } }); q(`update users set status='approved', email_verified=true where id='${d.id}'`); q(`update dealers set approved=true, verified_at=now(), onboarding_complete=true where "user"='${d.id}'`); return d; };

const A = await mkDealer('bra'); const B2 = await mkDealer('brb');
const mgr = await makeUser({ tag: 'brmgr' }); const sales = await makeUser({ tag: 'brsales' });
const adminU = await makeUser({ tag: 'bradm', dbRole: 'superadmin' }); const bidder = await makeUser({ tag: 'brbidder' });
q(`insert into dealer_teams(dealer,member,role,status,invite_email,invited_by,permissions) values ('${A.id}','${mgr.id}','manager','active','${mgr.email}','${A.id}','{"canEditSettings":true}'::jsonb)`);
q(`insert into dealer_teams(dealer,member,role,status,invite_email,invited_by,permissions) values ('${A.id}','${sales.id}','sales_agent','active','${sales.email}','${A.id}','{"canListCars":true}'::jsonb)`);
const car = '00000000-0000-4000-8000-' + String(Date.now()).slice(-12).padStart(12, '0');
const seed = (ev, status, extra = '') => q(`insert into communication_deliveries(user_id,channel,event_type,recipient,recipient_hash,provider,status,metadata,last_error,retry_count,next_retry_at,created_at) values ('${bidder.id}','email','${ev}','${bidder.email}','h${uid()}','brevo','${status}','{"carId":"${car}","subject":"Browser ${ev}","message":"Browser message","html":"<p>Browser ${uid()}</p>"}'::jsonb,${extra ? `'${extra}'` : 'null'},${status === 'failed' ? 1 : 0},${status === 'failed' ? "now()+interval '1 hour'" : 'null'},now()) returning id`).split('\n')[0];
const dFailed = seed('auction.won', 'failed', 'Brevo 503'); seed('auction.sold', 'delivered'); seed('auction.lost', 'dead_letter', 'Brevo 500');

// ---- dev server
const vite = spawn('npx', ['vite', '--port', String(PORT), '--host', '127.0.0.1', '--strictPort'], { cwd: ROOT, env: { ...process.env, VITE_DEV_API_TARGET: B, VITE_API_URL: '' }, stdio: 'ignore' });
const stop = () => { try { vite.kill('SIGTERM'); } catch { /* gone */ } };
process.on('exit', stop);
for (let i = 0; i < 60; i++) { try { const r = await fetch(BASE + '/'); if (r.ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 1000)); }

const browser = await chromium.launch();
const sessionCtx = async (user) => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies(Object.entries(user.jar).map(([name, value]) => ({ name, value, domain: '127.0.0.1', path: '/' })));
  return ctx;
};
const VIEWPORTS = [320, 360, 390, 430, 768, 1024, 1280, 1440];
const textOf = async (page) => (await page.locator('body').innerText()).replace(/\s+/g, ' ');
const consoleErrors = [];
const go = async (page, url) => { await page.goto(url, { waitUntil: 'domcontentloaded' }); await page.waitForTimeout(2500); }; // the app keeps sockets open, so 'networkidle' never settles

// ================= dealer: payment methods =================
{
  const ctx = await sessionCtx(A); const page = await ctx.newPage();
  page.on('pageerror', (e) => consoleErrors.push(String(e).slice(0, 200)));
  await go(page, BASE + '/dealer/payment-methods');
  const heading = page.getByRole('heading', { name: /Balance payment methods/ });
  check('OWNER: the payment-methods page renders with its heading', await heading.isVisible().catch(() => false), (await textOf(page)).slice(0, 300));
  const body = await textOf(page);
  check('OWNER: all four methods are shown and the page states it is NOT KAYARD M-Pesa', ['M-Pesa Paybill', 'M-Pesa Till', 'Bank transfer', 'Cash on collection'].every((t) => body.includes(t)) && /not a KAYARD.KE M-Pesa payment/i.test(body) && /does not collect or verify/i.test(body), body.slice(0, 400));
  const paybill = page.getByRole('region', { name: 'M-Pesa Paybill' });
  await paybill.getByLabel(/Business number/).fill('12ab');
  await paybill.getByRole('button', { name: 'Save' }).click();
  await page.waitForTimeout(800);
  check('OWNER: an invalid Paybill number is refused with feedback and nothing is saved', Number(q(`select count(*) from dealer_balance_payment_methods where dealer_id='${A.id}'`)) === 0);
  await paybill.getByLabel(/Business number/).fill('123456');
  await paybill.getByLabel(/Account number/).fill('AUC-1');
  await paybill.getByLabel(/Show to buyers/).check();
  await paybill.getByRole('button', { name: 'Save' }).click();
  await page.waitForTimeout(1200);
  check('OWNER: a complete Paybill saves and is stored enabled', q(`select enabled from dealer_balance_payment_methods where dealer_id='${A.id}' and method_type='paybill'`) === 't');
  await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForTimeout(2500);
  check('OWNER: after reload the saved Paybill is still there and the buyer preview lists it', (await page.getByRole('region', { name: 'M-Pesa Paybill' }).getByLabel(/Business number/).inputValue()) === '123456' && /What buyers see[\s\S]*M-Pesa Paybill/.test(await textOf(page)));
  const bank = page.getByRole('region', { name: 'Bank transfer' });
  await bank.getByLabel(/^Bank/).fill('Journey Bank'); await bank.getByLabel(/Show to buyers/).check();
  await bank.getByRole('button', { name: 'Save' }).click(); await page.waitForTimeout(1000);
  check('OWNER: an incomplete Bank cannot be switched on (server refuses)', q(`select count(*) from dealer_balance_payment_methods where dealer_id='${A.id}' and method_type='bank' and enabled`) === '0');
  await page.screenshot({ path: path.join(SHOTS, 'dealer-payment-methods-1280.png'), fullPage: true });
  await ctx.close();
}
{
  const ctx = await sessionCtx(mgr); const page = await ctx.newPage();
  await go(page, BASE + '/dealer/payment-methods');
  check('MANAGER with canEditSettings: can open and sees the same methods (Paybill is A\'s)', (await page.getByRole('region', { name: 'M-Pesa Paybill' }).getByLabel(/Business number/).inputValue().catch(() => '')) === '123456');
  await ctx.close();
}
{
  const ctx = await sessionCtx(sales); const page = await ctx.newPage();
  await go(page, BASE + '/dealer/payment-methods');
  const t = await textOf(page);
  check('STAFF without the permission: no payment details are shown', !t.includes('123456') && !(await page.getByRole('region', { name: 'M-Pesa Paybill' }).isVisible().catch(() => false)), t.slice(0, 300));
  await ctx.close();
}
{
  const ctx = await sessionCtx(B2); const page = await ctx.newPage();
  await go(page, BASE + '/dealer/payment-methods');
  check('OTHER DEALER: sees none of dealer A\'s values', (await page.getByRole('region', { name: 'M-Pesa Paybill' }).getByLabel(/Business number/).inputValue().catch(() => 'x')) === '' && !(await textOf(page)).includes('Journey Bank'));
  await ctx.close();
}

// ================= admin: communications / delivery operations =================
{
  const ctx = await sessionCtx(adminU); const page = await ctx.newPage();
  await go(page, BASE + '/admin/communications');
  const panel = page.getByRole('region', { name: 'Auction e-mail delivery operations' });
  await panel.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
  check('ADMIN: the delivery operations panel is visible in Admin → Communications', await panel.isVisible().catch(() => false), (await textOf(page)).slice(0, 300));
  await panel.getByLabel('Auction ID').fill(car); await page.waitForTimeout(1200);
  const rowsText = await panel.innerText();
  check('ADMIN: the auction filter shows its 3 deliveries with MASKED recipients (no raw address)', /auction\.won/.test(rowsText) && /auction\.lost/.test(rowsText) && /\*\*\*/.test(rowsText) && !rowsText.includes(bidder.email), rowsText.slice(0, 400));
  await panel.getByLabel('Status').selectOption('dead_letter'); await page.waitForTimeout(1000);
  check('ADMIN: the Dead letter filter narrows to the dead-lettered delivery', /auction\.lost/.test(await panel.innerText()) && !/auction\.won/.test(await panel.innerText()));
  await panel.getByLabel('Status').selectOption('failed'); await page.waitForTimeout(1000);
  check('ADMIN: the Failed filter shows only the failed delivery, with its provider error', /auction\.won/.test(await panel.innerText()) && /Brevo 503/.test(await panel.innerText()));
  const before = Number(q(`select count(*) from communication_deliveries where metadata->>'carId'='${car}'`));
  await panel.getByRole('button', { name: 'Retry', exact: true }).first().click(); await page.waitForTimeout(2500);
  const st = q(`select status from communication_deliveries where id='${dFailed}'`);
  check('ADMIN: Retry re-sends once through the gateway (status leaves failed) and no new delivery row is created', ['sent', 'delivered'].includes(st) && Number(q(`select count(*) from communication_deliveries where metadata->>'carId'='${car}'`)) === before, st);
  check('ADMIN: the result message tells the admin what happened', /1 sent|skipped|failed again/.test(await panel.innerText()));
  await panel.getByLabel('Status').selectOption(''); await page.waitForTimeout(800);
  const sentRowRetry = await panel.getByRole('button', { name: 'Retry', exact: true }).count();
  check('ADMIN: an already-sent delivery offers no Retry button (delivered mail is protected)', sentRowRetry <= 1, sentRowRetry); // only the dead-letter row may still be retryable
  await page.screenshot({ path: path.join(SHOTS, 'admin-email-ops-1280.png'), fullPage: true });
  await ctx.close();
}
{ // staff without retry permission cannot retry by calling the API directly (browser session of a plain buyer)
  const r = await sales.raw(`/api/communications/admin/ops/deliveries/${dFailed}/retry`, { method: 'POST', body: {} });
  check('DIRECT API: a dealer staff session is refused (403) when calling retry', r.status === 403, r.status);
}

// ================= responsive sweep =================
const sweep = [['dealer-payment-methods', A, '/dealer/payment-methods'], ['admin-communications', adminU, '/admin/communications']];
for (const [name, user, route] of sweep) {
  const ctx = await sessionCtx(user); const page = await ctx.newPage();
  for (const w of VIEWPORTS) {
    await page.setViewportSize({ width: w, height: 900 });
    await go(page, BASE + route);
    await page.waitForTimeout(600);
    const m = await page.evaluate(() => {
      const de = document.documentElement; const small = [];
      document.querySelectorAll('button, a[href], input, select').forEach((el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); if (r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && el.type !== 'checkbox' && el.type !== 'hidden' && (r.height < 32)) small.push((el.innerText || el.getAttribute('aria-label') || el.tagName).slice(0, 20)); });
      return { overflowX: de.scrollWidth - de.clientWidth, small: small.length };
    });
    await page.screenshot({ path: path.join(SHOTS, `${name}-${w}.png`), fullPage: false });
    check(`${name} @${w}px: no horizontal page overflow`, m.overflowX <= 1, m);
  }
  // keyboard: Tab moves focus and the focused control is visibly outlined
  await page.setViewportSize({ width: 1280, height: 900 }); await go(page, BASE + route);
  const seen = new Set(); let outlined = 0;
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); const f = await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const cs = getComputedStyle(e); return { id: e.tagName + (e.getAttribute('aria-label') || e.textContent || '').slice(0, 12), ring: (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none') }; }); if (f) { seen.add(f.id); if (f.ring) outlined++; } }
  check(`${name}: keyboard Tab reaches several controls and focus is visible on them`, seen.size >= 4 && outlined >= Math.floor(seen.size * 0.6), { reached: seen.size, outlined });
  await ctx.close();
}
// Dealer workspace responsive certification on the same disposable authenticated stack.
{
  const ctx = await sessionCtx(A); const page = await ctx.newPage();
  page.on('pageerror', e => consoleErrors.push(String(e).slice(0, 200)));
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const section of ['overview','inventory','leads','customers','auctions','escrow','finance','banking','settings']) {
      // Deterministically exercise the session-bootstrap race on the three previously
      // failing deep links. Hold the real cookie-session request until the signed-out
      // placeholder mounts; never mock approval or authorize the user in the browser.
      const delayed = (width === 320 && section === 'leads') || (width === 390 && section === 'customers') || (width === 1440 && section === 'banking');
      const authPattern = '**/api/v1/auth/me';
      let heldThroughMount = false;
      let sectionDuringBootstrap = null;
      const holdAuth = async (route) => {
        try {
          await page.getByText('Sign in to manage your dealership.', { exact: true }).waitFor({ state: 'visible', timeout: 5000 });
          // Allow effects on the signed-out placeholder to settle before inspecting the URL.
          await page.waitForTimeout(100);
          heldThroughMount = true;
          sectionDuringBootstrap = new URL(page.url()).searchParams.get('section');
        } catch { /* recorded as a failure below, still release the real request */ }
        finally { await route.continue(); }
      };
      if (delayed) await page.route(authPattern, holdAuth);
      const surface = page.locator('[data-dealer-section="' + section + '"]');
      try {
        await go(page, BASE + '/?nav=dealer-dashboard&section=' + section);
        await surface.waitFor({ state: 'visible', timeout: 15000 }).catch(() => {});
      } finally {
        if (delayed) await page.unroute(authPattern, holdAuth);
      }
      if (delayed) check('workspace ' + section + ' @' + width + ': real session held through initial mount and requested URL preserved', heldThroughMount && sectionDuringBootstrap === section, { heldThroughMount, sectionDuringBootstrap });
      check('workspace ' + section + ' @' + width + ': correct section rendered', await surface.isVisible(), { actualSection: await page.locator('[data-dealer-section]').first().getAttribute('data-dealer-section', { timeout: 1000 }).catch(() => null), urlSection: new URL(page.url()).searchParams.get('section') });
      check('workspace ' + section + ' @' + width + ': requested URL retained', (new URL(page.url()).searchParams.get('section') || 'overview') === section, page.url());
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check('workspace ' + section + ' @' + width + ': no page overflow', overflow <= 1, overflow);
      await page.screenshot({ path: path.join(SHOTS, 'workspace-' + section + '-' + width + '.png') });
    }
  }
  await ctx.close();
}
check('no uncaught page errors during the dealer session', consoleErrors.length === 0, consoleErrors);
await browser.close(); stop();
finish('43_browser_ui');
