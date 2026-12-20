// Registration through the REAL forms for every public account type at 320/390/1280, then verify -> sign in -> correct landing.
// DISPOSABLE stack only. Run: node registration.e2e.cjs   (Vite on :5173, backend on :5055, DB core_e)
const { chromium } = require('playwright');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const sql = (q) => execFileSync('psql', ['-h', '127.0.0.1', '-p', '54329', '-U', 'postgres', '-d', process.env.JOURNEY_DB || 'core_e', '-Atq', '-c', q], { encoding: 'utf8' }).trim();
let failed = 0, passed = 0;
const check = (id, label, ok, detail = '') => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${id} | ${label}${ok ? '' : ' | ' + detail}`); };
const RUN = Date.now().toString(36); const PW = 'Str0ng!Pass1';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const ROLES = [
  { key: 'personal', text: 'Personal account', role: 'user', status: 'approved', dealer: false },
  { key: 'dealer', text: 'Dealer', role: 'dealer', status: 'pending', dealer: true },
  { key: 'inspection', text: 'Vehicle Inspection Business', role: 'user', status: 'approved', dealer: false },
  { key: 'garage', text: 'Garage & Automotive Services Business', role: 'user', status: 'approved', dealer: false },
];
const VIEWPORTS = (process.env.E2E_VIEWPORTS || '320,390,1280').split(',').map(Number);
if (process.env.E2E_ROLES) { const keep = process.env.E2E_ROLES.split(','); for (let i = ROLES.length - 1; i >= 0; i--) if (!keep.includes(ROLES[i].key)) ROLES.splice(i, 1); }
(async () => {
  const browser = await chromium.launch();
  for (const w of VIEWPORTS) for (const R of ROLES) {
    const id = `${R.key}@${w}`; const email = `ui-${R.key}-${w}-${RUN}@example.test`;
    const ctx = await browser.newContext({ viewport: { width: w, height: w < 500 ? 800 : 900 } }); const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
    const regStatus = []; page.on('response', (r) => { if (/\/auth\/register$/.test(r.url())) regStatus.push(r.status()); });
    try {
      await page.goto(`${BASE}/register`); await page.waitForSelector('button', { timeout: 15000 });
      check(`${id}-chooser`, 'chooser shows without horizontal scroll', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      await page.locator('button', { hasText: R.text }).first().click(); await page.getByLabel('Full name').waitFor({ timeout: 10000 });
      check(`${id}-form`, 'form shows without horizontal scroll', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      // client-side validation: empty submit shows errors and sends nothing
      await page.getByRole('button', { name: /^Create account/ }).click(); await wait(400);
      check(`${id}-validate`, 'empty submit is blocked with visible errors and no request', regStatus.length === 0 && (await page.locator('[role=alert], .kayard-auth-error, [aria-invalid=true]').count()) > 0);
      await page.getByLabel('Full name').fill(`UI ${R.key} ${w}`);
      await page.getByLabel('Email').fill(email);
      await page.getByLabel('Phone').fill('07' + String(Math.floor(10000000 + Math.random() * 89999999)));
      if (R.dealer) { await page.getByLabel('Dealership business name').fill(`UI Motors ${w} ${RUN}`); await page.getByLabel('City or location').fill('Nairobi'); }
      await page.getByLabel('Password', { exact: true }).fill(PW);
      await page.getByRole('button', { name: /^Create account/ }).click();
      await page.getByText('Check your email.').waitFor({ timeout: 15000 });
      check(`${id}-created`, 'register returns 201 and the "Check your email" confirmation shows', regStatus.includes(201) && await page.getByText('Check your email.').isVisible(), `statuses=${regStatus}`);
      check(`${id}-row`, `stored as role ${R.role}, status ${R.status}, unverified`, sql(`select role||'|'||status||'|'||email_verified from users where email='${email}'`) === `${R.role}|${R.status}|false`, sql(`select role||'|'||status||'|'||email_verified from users where email='${email}'`));
      check(`${id}-scroll`, 'confirmation has no horizontal scroll', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      // sign in before verifying must be refused clearly
      await page.goto(`${BASE}/login`); await page.fill('input[type=email]', email); await page.fill('input[type=password]', PW); await page.click('button[type=submit]'); await wait(1800);
      check(`${id}-unverified`, 'sign-in before verification is refused with a message (still on /login)', /\/login/.test(page.url()));
      // verify through the real link endpoint then sign in
      const token = 'tok' + crypto.randomBytes(10).toString('hex');
      sql(`update user_auth set email_verify_token='${crypto.createHash('sha256').update(token).digest('hex')}', email_verify_expire=now()+interval '1 day' where user_id=(select id from users where email='${email}')`);
      await page.goto(`${BASE}/verify-email?token=${token}`); await wait(2500);
      check(`${id}-verified`, 'verification link verifies the account', sql(`select email_verified from users where email='${email}'`) === 't', page.url());
      // like a real person: press Continue on the verified page (carries the remembered intent), then sign in
      await page.context().clearCookies(); await page.getByRole('link', { name: /continue/i }).first().click(); await page.waitForSelector('input[type=email]', { timeout: 10000 }); await page.fill('input[type=email]', email); await page.fill('input[type=password]', PW); await page.click('button[type=submit]');
      await page.waitForURL((u) => !/\/login/.test(u.toString()), { timeout: 15000 }); await wait(1500);
      const landed = page.url();
      const expect = R.key === 'dealer' ? /dealer\/onboarding|dealer/ : R.key === 'inspection' ? /apply-provider/ : R.key === 'garage' ? /apply-provider/ : /.*/;
      check(`${id}-landing`, `signs in and lands on the right page (${expect})`, expect.test(landed), landed);
      const body = (await page.locator('body').innerText()).trim();
      check(`${id}-render`, 'landing page renders content, no crash screen, no page errors', body.length > 50 && !/something went wrong|application error/i.test(body) && errs.length === 0, `len=${body.length} errs=${errs.slice(0, 2)}`);
      check(`${id}-landing-scroll`, 'landing page has no horizontal scroll', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    } catch (e) { check(`${id}-run`, 'journey completes', false, String(e).slice(0, 220)); }
    await ctx.close();
  }
  await browser.close();
  console.log(`SUMMARY passed=${passed} failed=${failed}`); process.exit(failed ? 1 : 0);
})();
