// Core-platform browser journeys (real Chromium, real login, real backend, DISPOSABLE stack). Re-seed (seedCore.mjs) before each run.
const { chromium } = require('playwright');
const fs = require('fs');
const C = require(process.env.E2E_CREDS || './core_creds.json');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const { execFileSync } = require('child_process');
const sql = (q) => execFileSync('psql', ['-h', '127.0.0.1', '-p', '54329', '-U', 'postgres', '-d', process.env.JOURNEY_DB || 'core_e', '-Atq', '-c', q], { encoding: 'utf8' }).trim();
const results = []; let failed = 0;
const check = (id, label, ok, detail = '') => { results.push({ id, label, ok, detail }); if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${id} | ${label}${ok ? '' : ' | ' + detail}`); };
const RUN = C.run; const em = (t) => `${t}-${RUN}@example.test`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function login(page, email) { await page.context().clearCookies(); await page.goto(`${BASE}/login`); await page.fill('input[type=email]', email); await page.fill('input[type=password]', C.pw); await page.click('button[type=submit]'); await page.waitForURL((u) => !/\/login/.test(u.pathname), { timeout: 20000 }).catch(() => {}); await wait(800); }
const api = (page, method, path, body) => page.evaluate(async ([m, p, b]) => { const csrf = (document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] || ''; const r = await fetch(p, { method: m, credentials: 'include', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: b ? JSON.stringify(b) : undefined }); let j = null; try { j = await r.json(); } catch {} return { status: r.status, body: j }; }, [method, path, body || null]);
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
async function registerViaUi(page, roleText, fields, submitName) {
  await page.goto(`${BASE}/register`); await page.locator('button', { hasText: roleText }).first().click(); await wait(600);
  const inputs = page.locator('form input:visible, input:visible'); const n = await inputs.count();
  for (let i = 0; i < fields.length && i < n; i++) await inputs.nth(i).fill(fields[i]);
  await page.getByRole('button', { name: submitName }).click(); await wait(2500);
}

(async () => {
  const browser = await chromium.launch();
  const mk = async (w = 1280, h = 900) => { const ctx = await browser.newContext({ viewport: { width: w, height: h } }); const page = await ctx.newPage(); page.errors = []; page.on('pageerror', (e) => page.errors.push(String(e))); return { ctx, page }; };

  // ───────── PERSONAL (390px) ─────────
  { const { page } = await mk(390, 844); const pe = em('pat-ui');
    await registerViaUi(page, 'Personal account', ['Pat Personal', pe, '0722' + String(Math.floor(100000 + Math.random() * 899999)), C.pw], 'Create account');
    const row = sql(`select role||'|'||status from users where email='${pe}'`);
    check('P1', 'personal account registers through the real form (role user, status approved, no admin step)', row === 'user|approved', `row=${row} url=${page.url()}`);
    check('P2', 'personal registration created no dealer / business / application rows', Number(sql(`select (select count(*) from dealers d join users u on u.id=d."user" where u.email='${pe}')+(select count(*) from inspection_providers p join users u on u.id=p.user_id where u.email='${pe}')+(select count(*) from dealer_verifications v join users u on u.id=v."user" where u.email='${pe}')`)) === 0);
    await registerViaUi(page, 'Personal account', ['Pat Again', pe, '0733' + String(Math.floor(100000 + Math.random() * 899999)), C.pw], 'Create account');
    check('P3', 'registering the same email again is refused and creates no second account', Number(sql(`select count(*) from users where email='${pe}'`)) === 1);
    sql(`update users set email_verified=true where email='${pe}'`); await wait(5600);
    await login(page, pe);
    const me = await api(page, 'GET', '/api/v1/auth/me');
    check('P4', 'after verification the personal user signs in through the real login page and has a session', me.status === 200 && me.body?.user?.email === pe, `status=${me.status} url=${page.url()}`);
    const admin = await api(page, 'GET', '/api/admin/applications');
    check('P5', 'a personal user is refused the admin application endpoint (403)', admin.status === 403, `status=${admin.status}`);
    await page.goto(`${BASE}/admin/applications`); await wait(2500);
    check('P6', 'a personal user does not see the admin workspace', await page.locator('#applications-title').count() === 0);
    const dl = await api(page, 'POST', '/api/verification/submit', { documents: {} });
    check('P7', 'a personal user cannot self-enrol as a dealer (no application accepted)', dl.status >= 400, `status=${dl.status}`);
    check('P8', 'no horizontal overflow on the personal journey at 390px', await noHScroll(page));
    const out = await api(page, 'POST', '/api/v1/auth/logout'); const me2 = await api(page, 'GET', '/api/v1/auth/me');
    check('P9', 'logout ends the session (me -> 401)', out.status < 400 && me2.status === 401, `logout=${out.status} me=${me2.status}`);
    const rolesEsc = await api(page, 'POST', '/api/v1/auth/register', { name: 'Evil', email: em('evil'), password: C.pw, role: 'superadmin', phone: '0711000111' });
    check('P10', 'a registration payload asking for superadmin is refused (4xx) and creates nothing', rolesEsc.status >= 400 && Number(sql(`select count(*) from users where email='${em('evil')}'`)) === 0, `status=${rolesEsc.status}`);
  }

  // ───────── DEALER: registration through to independent operation ─────────
  const adminCtx = await mk(1280, 900), saCtx = await mk(1280, 900);
  await login(adminCtx.page, C.admin); await login(saCtx.page, C.sa);
  { const { page } = await mk(390, 844); const de = em('dealer-ui'), bn = `UI Motors ${RUN}`;
    await registerViaUi(page, 'Dealer', ['Dana Dealer', de, '0744' + String(Math.floor(100000 + Math.random() * 899999)), bn, 'Nairobi', C.pw], 'Create account');
    check('D1', 'dealer registers through the real form (role dealer, status pending, no publishing yet)', sql(`select role||'|'||status from users where email='${de}'`) === 'dealer|pending', `url=${page.url()}`);
    const ap = adminCtx.page; await ap.goto(`${BASE}/admin/applications`); await ap.waitForSelector('ul[aria-label^="Applications"]', { timeout: 15000 }).catch(() => {});
    await ap.getByLabel('Search').fill(bn); await wait(1400);
    const t = await ap.locator('ul[aria-label^="Applications"]').innerText().catch(() => '');
    check('D2', 'admin sees the self-registered dealer immediately (Registered – not yet submitted) with no decision buttons', t.includes(bn) && /Registered/.test(t) && (await ap.locator('li', { hasText: bn }).getByRole('button', { name: 'Approve' }).count()) === 0, t.slice(0, 160));
  }
  { // pre-seeded dealer with a submitted application drives the admin decisions
    const ap = adminCtx.page; await ap.goto(`${BASE}/admin/applications`); await ap.waitForSelector('ul[aria-label^="Applications"]', { timeout: 15000 }).catch(() => {});
    await ap.getByLabel('Search').fill(C.dealerName); await wait(1400);
    const dealerPage = await mk(1280, 900); await login(dealerPage.page, C.dealer); const dp = dealerPage.page;
    const pend = await api(dp, 'PATCH', `/api/dealer/cars/${C.dealerCar}/pause`);
    check('D3', 'pending dealer is refused listing changes by the backend (403 DEALER_APPROVAL_PENDING)', pend.status === 403 && pend.body?.code === 'DEALER_APPROVAL_PENDING', `status=${pend.status} ${pend.body?.code}`);
    await ap.locator('li', { hasText: C.dealerName }).getByRole('button', { name: /Request information/ }).click();
    await ap.getByRole('dialog').getByLabel(/What information/).fill('Please upload your KRA PIN certificate.'); await ap.getByRole('dialog').getByRole('button', { name: 'Send request' }).click(); await wait(1800);
    check('D4', 'admin requests information through the UI; the dealer is told', Number(sql(`select count(*) from notifications n join users u on u.id=n.user_id where u.email='${C.dealer}' and n.title ilike '%More information%'`)) >= 1);
    const st = await api(dp, 'GET', '/api/verification/status');
    check('D5', 'dealer sees stage information_requested and the message', st.body?.onboardingStage === 'information_requested' && /KRA PIN/.test(st.body?.verification?.info_request_message || ''), JSON.stringify(st.body).slice(0, 160));
    await api(dp, 'POST', '/api/verification/submit', { documents: {} });
    await ap.getByRole('button', { name: 'Refresh' }).click(); await wait(1500);
    await ap.locator('li', { hasText: C.dealerName }).getByRole('button', { name: 'Approve' }).click(); await ap.getByRole('dialog').getByRole('button', { name: 'Approve' }).click(); await wait(2000);
    check('D6', 'admin approves through the UI (the one onboarding approval)', sql(`select status from users where email='${C.dealer}'`) === 'approved');
    await login(dp, C.dealer);
    const ops = [];
    for (const [m, p, b] of [['PATCH', `/api/dealer/cars/${C.dealerCar}/pause`], ['PATCH', `/api/dealer/cars/${C.dealerCar}/publish`], ['PUT', `/api/dealer-platform/inventory/${C.dealerCar}`, { price: 5000000 }]]) ops.push((await api(dp, m, p, b)).status);
    check('D7', 'approved dealer pauses, republishes and edits a listing immediately (200 x3, no approval)', ops.every((s) => s === 200), JSON.stringify(ops));
    const inv = await api(dp, 'GET', '/api/dealer-platform/leads'); check('D8', 'approved dealer reads enquiries (200)', inv.status === 200, `status=${inv.status}`);
    check('D9', 'the only approval audit row for this dealer is the one onboarding approval (ordinary operations created none)', Number(sql(`select count(*) from audit_logs where action='verification_approve' and details::text ilike '%${C.dealer}%' or (action='verification_approve' and entity_id in (select id from dealer_verifications where "user"=(select id from users where email='${C.dealer}')))`)) === 1);
    // suspension: ordinary admin cannot suspend directly; superadmin can
    await ap.getByLabel('Search').fill(''); await ap.getByLabel('Search').fill(C.dealerName); await wait(1400);
    check('D10', 'an ordinary admin is offered "Request suspension…", not a direct Suspend', (await ap.locator('li', { hasText: C.dealerName }).getByRole('button', { name: 'Suspend' }).count()) === 0 && (await ap.locator('li', { hasText: C.dealerName }).getByRole('link', { name: /Request suspension/ }).count()) === 1);
    const sp = saCtx.page; await sp.goto(`${BASE}/admin/applications`); await sp.waitForSelector('ul[aria-label^="Applications"]', { timeout: 15000 }).catch(() => {}); await sp.getByLabel('Search').fill(C.dealerName); await wait(1400);
    await sp.locator('li', { hasText: C.dealerName }).getByRole('button', { name: 'Suspend' }).click(); await sp.getByRole('dialog').getByLabel(/Reason for suspension/).fill('Investigating a fraud report'); await sp.getByRole('dialog').getByRole('button', { name: 'Suspend' }).click(); await wait(2000);
    const sus = await api(dp, 'PATCH', `/api/dealer/cars/${C.dealerCar}/pause`);
    check('D11', 'superadmin suspends through the UI; the dealer is refused by the backend (403 ACCOUNT_SUSPENDED)', sus.status === 403 && sus.body?.code === 'ACCOUNT_SUSPENDED', `status=${sus.status} ${sus.body?.code}`);
    await sp.locator('li', { hasText: C.dealerName }).getByRole('button', { name: 'Reinstate' }).click(); await wait(300);
    const rd = sp.getByRole('dialog'); if (await rd.count()) await rd.getByRole('button', { name: 'Reinstate' }).click(); await wait(2000);
    await login(dp, C.dealer); const back = await api(dp, 'PATCH', `/api/dealer/cars/${C.dealerCar}/pause`);
    check('D12', 'superadmin reinstates through the UI; the dealer operates again with data intact', back.status === 200 && Number(sql(`select count(*) from cars where id='${C.dealerCar}' and price=5000000`)) === 1, `status=${back.status}`);
  }

  // ───────── GARAGE: registration + admin visibility + ownership transfer UI ─────────
  { const { page } = await mk(390, 844); const ge = em('garage-ui');
    await registerViaUi(page, 'Garage & Automotive', ['Gary Garage', ge, '0755' + String(Math.floor(100000 + Math.random() * 899999)), C.pw], 'Create account and continue');
    check('G1', 'garage/workshop owner registers through the real form as a personal identity (own business comes next)', ['user'].includes(sql(`select role from users where email='${ge}'`)), `role=${sql(`select role from users where email='${ge}'`)}`);
  }
  { const ap = adminCtx.page; await ap.goto(`${BASE}/admin/businesses`); await ap.waitForSelector('ul[aria-label="Businesses"]', { timeout: 15000 }).catch(() => {});
    await ap.getByLabel('Search').fill(C.garageName); await wait(1400);
    const t = await ap.locator('ul[aria-label="Businesses"]').innerText().catch(() => '');
    check('T1', 'admin Businesses page lists the garage with its real owner', t.includes(C.garageName) && t.includes(C.garageOwner), t.slice(0, 200));
    await ap.locator('li', { hasText: C.garageName }).getByRole('button', { name: /Details/ }).click(); await wait(1500);
    check('T2', 'business detail opens with owner, members, transfers and audit sections', (await ap.getByRole('dialog').getByText('Ownership transfers').count()) === 1 && (await ap.getByRole('dialog').getByText('Audit history').count()) === 1);
    await ap.keyboard.press('Escape');
    const kinds = await ap.getByLabel('Business type').locator('option').evaluateAll((o) => o.map((x) => x.value)); let ok = true;
    for (const v of kinds) { const rp = ap.waitForResponse((r) => r.url().includes('/api/admin/businesses') && r.request().method() === 'GET', { timeout: 8000 }).catch(() => null); if (v === (await ap.getByLabel('Business type').inputValue())) continue; await ap.getByLabel('Business type').selectOption(v); const resp = await rp; if (!resp || resp.status() !== 200) ok = false; }
    check('T3', 'every option of the Business type dropdown works and answers 200', ok);
  }
  { const owner = await mk(390, 844), recip = await mk(390, 844); await login(owner.page, C.garageOwner); await wait(5600); await login(recip.page, C.recipient);
    await owner.page.goto(`${BASE}/account/ownership`); await owner.page.waitForSelector('#own-title', { timeout: 15000 }).catch(() => {});
    await owner.page.waitForSelector('#own-business option', { state: 'attached', timeout: 10000 }).catch(() => {}); check('T4', 'owner sees the ownership page with their garage selectable', await owner.page.locator('#own-business option').count() >= 1, owner.page.url());
    await owner.page.fill('#own-email', C.recipient); await owner.page.fill('#own-pw', 'wrong-Password-1'); await owner.page.getByRole('button', { name: 'Send transfer request' }).click(); await wait(1500);
    check('T5', 'a wrong password is refused with a visible message; ownership unchanged', await owner.page.getByRole('alert').count() === 1 && Number(sql(`select count(*) from business_ownership_transfers where business_id='${C.garageId}'`)) === 0);
    await owner.page.fill('#own-pw', C.pw); await owner.page.getByRole('button', { name: 'Send transfer request' }).click(); await wait(2000);
    check('T6', 'a correct request is created; the owner stays the owner until acceptance', Number(sql(`select count(*) from business_ownership_transfers where business_id='${C.garageId}' and status='pending'`)) === 1 && sql(`select u.email from inspection_providers p join users u on u.id=p.user_id where p.id='${C.garageId}'`) === C.garageOwner);
    await recip.page.goto(`${BASE}/account/ownership`); await recip.page.waitForSelector('#own-title', { timeout: 15000 }).catch(() => {});
    await recip.page.getByText(/Offered to you/).first().waitFor({ timeout: 10000 }).catch(() => {}); check('T7', 'the recipient sees the incoming offer', (await recip.page.getByText(/Offered to you/).count()) >= 1);
    await recip.page.locator('input[type=password]').first().fill(C.pw); await recip.page.getByRole('button', { name: 'Accept ownership' }).click(); await wait(2200);
    check('T8', 'accepting with the password transfers ownership atomically', sql(`select u.email from inspection_providers p join users u on u.id=p.user_id where p.id='${C.garageId}'`) === C.recipient);
    const gone = await api(owner.page, 'GET', `/api/inspection/provider/${C.garageId}/dashboard`); const now = await api(recip.page, 'GET', `/api/inspection/provider/${C.garageId}/dashboard`);
    check('T9', 'previous owner lost access (403); new owner has it', gone.status === 403 && ![401, 403].includes(now.status), `old=${gone.status} new=${now.status}`);
    const ap = adminCtx.page; await ap.goto(`${BASE}/admin/businesses`); await ap.waitForSelector('ul[aria-label="Businesses"]', { timeout: 15000 }).catch(() => {}); await ap.getByLabel('Search').fill(C.garageName); await wait(1400);
    check('T10', 'admin directory now shows the new owner', (await ap.locator('li', { hasText: C.garageName }).innerText()).includes(C.recipient));
    check('T11', 'no horizontal overflow on the ownership page at 390px', await noHScroll(owner.page));
  }

  // ───────── SUPERADMIN GOVERNANCE + ADMIN RESTRICTIONS ─────────
  { const sp = saCtx.page; await sp.goto(`${BASE}/admin/platform-governance`); await sp.waitForSelector('#gov-title', { timeout: 15000 }).catch(() => {}); await wait(1200);
    const txt = await sp.locator('main, body').first().innerText();
    check('S1', 'superadmin governance page renders real counts', await sp.locator('#gov-title').count() === 1 && /Active superadmins/.test(txt) && /Dealer decision authority/.test(txt));
    const live = await api(sp, 'GET', '/api/admin/governance/overview');
    check('S2', 'the page figures equal the API figures (no fabricated numbers)', txt.includes(String(live.body?.overview?.privilegedAccess?.activeAdmins)) && Number(sql(`select count(*) from users where role='superadmin' and status='approved'`)) === live.body?.overview?.privilegedAccess?.activeSuperadmins);
    const ap = adminCtx.page; await ap.goto(`${BASE}/admin/platform-governance`); await wait(2500);
    check('S3', 'an ordinary admin does not see the superadmin governance page', await ap.locator('#gov-title').count() === 0);
    const deny = await api(ap, 'GET', '/api/admin/governance/overview'); check('S4', 'and the backend refuses them too (403)', deny.status === 403, `status=${deny.status}`);
    const last = sql(`select count(*) from users where role='superadmin' and status='approved'`);
    check('S5', 'sidebar link for Platform Governance is present for the superadmin only', await sp.locator('aside a[href="/admin/platform-governance"]').count() >= 1 && await ap.locator('aside a[href="/admin/platform-governance"]').count() === 0, `superadmins=${last}`);
  }

  // ───────── RESPONSIVE SWEEP of the admin pages ─────────
  { const { page } = await mk(1280, 900); await login(page, C.sa);
    for (const [name, w, h] of [['320', 320, 700], ['360', 360, 740], ['390', 390, 844], ['430', 430, 932], ['tablet', 820, 1180], ['desktop', 1440, 900]]) {
      for (const route of ['/admin/applications', '/admin/businesses', '/admin/platform-governance']) {
        await page.setViewportSize({ width: w, height: h }); await page.goto(`${BASE}${route}`); await page.waitForSelector('section h1', { timeout: 15000 }).catch(() => {}); await wait(900);
        const sec = 'section[aria-labelledby]';
        const small = await page.evaluate((s) => [...document.querySelectorAll(`${s} button, ${s} select, ${s} input`)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height < 40; }).length, sec);
        const overflow = !(await noHScroll(page));
        if (route === '/admin/businesses' || route === '/admin/platform-governance') await page.screenshot({ path: `./evidence-${route.split('/').pop()}-${name}.png` });
        check(`V-${name}${route.replace(/\//g, '-')}`, `${w}px ${route}: no horizontal scroll, controls >= 40px`, !overflow && small === 0, `overflow=${overflow} small=${small}`);
      }
    }
  }
  check('Z1', 'no uncaught page errors in the primary contexts', adminCtx.page.errors.length === 0 && saCtx.page.errors.length === 0, [...adminCtx.page.errors, ...saCtx.page.errors].slice(0, 2).join(' | '));
  fs.writeFileSync('./core-results.json', JSON.stringify({ failed, total: results.length, results }, null, 1));
  console.log(`SUMMARY total=${results.length} failed=${failed}`); await browser.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
