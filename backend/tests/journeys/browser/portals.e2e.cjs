// Responsive portal coverage: six viewports x personal / dealer / garage / inspection / admin / superadmin / public+registration.
// Logs in ONCE per persona (real login page) and re-uses the session across viewports. Disposable stack only.
const { chromium } = require('playwright'); const fs = require('fs');
const C = require(process.env.E2E_CREDS || './core_creds.json'); const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const { execFileSync } = require('child_process');
const sql = (q) => execFileSync('psql', ['-h', '127.0.0.1', '-p', '54329', '-U', 'postgres', '-d', process.env.JOURNEY_DB || 'core_e', '-Atq', '-c', q], { encoding: 'utf8' }).trim();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const VIEWS = [['320', 320, 700], ['360', 360, 740], ['390', 390, 844], ['430', 430, 932], ['tablet', 820, 1180], ['desktop', 1440, 900]];
const EVID = process.env.E2E_EVID || '/home/claude/evidence'; fs.mkdirSync(EVID, { recursive: true });
let failed = 0; const results = []; const check = (id, label, ok, detail = '') => { results.push({ id, label, ok, detail }); if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${id} | ${label}${ok ? '' : ' | ' + detail}`); };
const RUN = C.run;
async function login(ctx, email) { const page = await ctx.newPage(); await page.goto(`${BASE}/login`); await page.fill('input[type=email]', email); await page.fill('input[type=password]', C.pw); await page.click('button[type=submit]'); await page.waitForURL((u) => !/\/login/.test(u.pathname), { timeout: 20000 }).catch(() => {}); await wait(1200); return page; }
async function visit(page, persona, vname, route, opts = {}) {
  const errs = []; const onerr = (e) => errs.push(String(e).slice(0, 140)); page.on('pageerror', onerr);
  await page.goto(`${BASE}${route}`, { waitUntil: 'domcontentloaded' }).catch(() => {}); await wait(opts.settle || 1500);
  const info = await page.evaluate(() => { const t = document.body.innerText || ''; return { len: t.length, over: document.documentElement.scrollWidth > window.innerWidth + 1, nf: /Page not found/.test(t.slice(0, 500)), denied: /not authori[sz]ed|access denied|forbidden/i.test(t.slice(0, 500)) }; });
  if (opts.shot) await page.screenshot({ path: `${EVID}/${opts.shot}-${vname}.png` });
  page.off('pageerror', onerr);
  const ok = !info.over && !info.nf && !info.denied && info.len > 120 && errs.length === 0;
  check(`${persona}|${vname}|${route}`, `${persona} ${route} @${vname}: renders, no overflow, no page error`, ok, `len=${info.len} over=${info.over} nf=${info.nf} denied=${info.denied} err=${errs[0] || ''}`);
}
(async () => {
  const browser = await chromium.launch();
  const { Client } = await import('../lib.mjs'); const ph = () => '07' + Math.floor(10000000 + Math.random() * 89999999);
  const insp = `insp-${RUN}@example.test`; const personalEmail = `portal-pat-${RUN}@example.test`;
  for (const [em, nm] of [[insp, 'Ivy Inspector'], [personalEmail, 'Pat Portal']]) { const c = new Client(nm); const r = await c.call('POST', '/api/v1/auth/register', { name: nm, email: em, password: C.pw, phone: ph() }); check('SETUP', `${nm} registered`, r.status === 201, `status=${r.status}`); sql(`update users set email_verified=true where email='${em}'`); }
  await wait(5600);
  { const c = new Client('ivy'); await c.login(insp, C.pw); const reg = await c.call('POST', '/api/v1/inspection-marketplace/providers/register', { companyName: `Portal Inspect ${RUN}`, businessType: 'inspection_company', phone: ph(), country: 'Kenya', county: 'Nairobi', town: 'Nairobi', address: 'Ngong Rd', description: 'Inspection company for portal tests' }); check('SETUP', 'inspection-company owner persona created through the real API', reg.status < 300, `status=${reg.status} ${JSON.stringify(reg.body).slice(0, 120)}`); }
  // the seeded dealer needs the one approval to be in the independent-operation state
  sql(`update users set status='approved' where email='${C.dealer}'`);
  const personas = [
    ['personal', personalEmail, ['/', '/profile', '/saved', '/notifications', '/dashboard', '/account/ownership', '/sell']],
    ['dealer', C.dealer, ['/dealer', '/dashboard', '/notifications', '/dealer/auction-operations', '/account/ownership']],
    ['garage', C.garageOwner, ['/dashboard', '/notifications', '/account/ownership', '/inspector/dashboard']],
    ['inspection', insp, ['/dashboard', '/notifications', '/account/ownership', '/inspector/dashboard']],
    ['admin', C.admin, ['/admin', '/admin/applications', '/admin/businesses', '/admin/users', '/admin/cars', '/admin/reports', '/admin/security-log', '/admin/inspections', '/admin/settings']],
    ['superadmin', C.sa, ['/admin', '/admin/applications', '/admin/businesses', '/admin/platform-governance', '/admin/staff', '/admin/settings', '/admin/security-log']],
  ];
  const sessions = {};
  for (const [name, email] of personas.map((p) => [p[0], p[1]])) { const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const page = await login(ctx, email); sessions[name] = { ctx, page }; const me = await page.evaluate(async () => (await fetch('/api/v1/auth/me', { credentials: 'include' })).status); check(`LOGIN|${name}`, `${name} signs in through the real login page`, me === 200, `me=${me}`); }
  for (const [vname, w, h] of VIEWS) {
    for (const [name, , routes] of personas) { const { page } = sessions[name]; await page.setViewportSize({ width: w, height: h });
      for (const route of routes) await visit(page, name, vname, route, { shot: ['/admin/businesses', '/admin/platform-governance', '/account/ownership', '/admin/applications'].includes(route) ? `${name}${route.replace(/\//g, '-')}` : undefined }); }
    // superadmin governance tabs at this viewport
    const sp = sessions.superadmin.page; await sp.setViewportSize({ width: w, height: h }); await sp.goto(`${BASE}/admin/platform-governance`); await wait(1800);
    for (const tab of ['Privileged accounts', 'Audit history', 'Security signals', 'Overview']) { await sp.getByRole('tab', { name: tab }).click(); await wait(900); const over = await sp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1); const alert = await sp.getByRole('alert').count(); check(`GOVTAB|${vname}|${tab}`, `governance tab "${tab}" @${vname}: loads without error, no overflow`, !over && alert === 0, `over=${over} alert=${alert}`); }
    // public + registration at this viewport (fresh anonymous context)
    const actx = await browser.newContext({ viewport: { width: w, height: h } }); const ap = await actx.newPage();
    for (const route of ['/login', '/register', '/forgot-password', '/how-it-works', '/about']) await visit(ap, 'public', vname, route);
    await ap.goto(`${BASE}/register`); await wait(900);
    for (const role of ['Personal account', 'Dealer', 'Garage & Automotive', 'Vehicle Inspection']) { const b = ap.locator('button', { hasText: role }).first(); if (await b.count()) { await b.click(); await wait(500); const over = await ap.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1); const fields = await ap.locator('input:visible').count(); check(`REG|${vname}|${role}`, `registration form "${role}" @${vname}: shows fields, no overflow`, !over && fields >= 3, `over=${over} fields=${fields}`); const back = ap.getByRole('button', { name: /Change|Back/ }).first(); if (await back.count()) { await back.click(); await wait(300); } } else check(`REG|${vname}|${role}`, `registration role "${role}" present`, false, 'button not found'); }
    await actx.close();
  }
  fs.writeFileSync('./portals-results.json', JSON.stringify({ failed, total: results.length, results }, null, 1));
  console.log(`SUMMARY total=${results.length} failed=${failed}`); await browser.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
