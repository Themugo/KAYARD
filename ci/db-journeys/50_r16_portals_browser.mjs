// R16 real-browser check of the portal components (garage operations by role, customer requests, request form, professional portal,
// admin verification queue) at 320/360/390/430/768/1024/1280/1440px. API STUBBED; backend behaviour is certified by journey 49.
// Opt-in like 43/45/48 (needs Chromium + Vite). Evidence: screenshots in out/browser-auto/.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { check, finish } from './lib.mjs';
const require = createRequire('/opt/npm-tools/');
const { chromium } = require('playwright');
const ROOT = new URL('../../', import.meta.url).pathname;
const OUT = `${process.env.KAYARD_CI_OUT || new URL('./out/', import.meta.url).pathname}/browser-auto`;
fs.mkdirSync(OUT, { recursive: true });
const PORT = 5194;
const vite = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore', detached: true });
const up = async () => { for (let i = 0; i < 90; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/`)).ok) return true; } catch {} await new Promise((r) => setTimeout(r, 1000)); } return false; };
const ORG = '00000000-0000-4000-8000-0000000000a1';
const job = (o = {}) => ({ id: 'j1', providerId: ORG, status: 'requested', category: 'mechanical_repair', title: 'Brake noise when stopping at low speed', description: 'Squeaks when braking at low speed on the front left wheel and the pedal feels soft.', createdAt: '2026-11-01T10:00:00Z', updatedAt: '2026-11-01T10:00:00Z', ...o });
const sentEstimate = { id: 'e1', version: 1, status: 'sent', currency: 'KES', subtotal: 8166.66, taxBps: 1600, taxAmount: 1306.67, total: 9473.33, items: [{ kind: 'part', description: 'Front brake pads (Toyota Axio 2015)', quantity: 2, unitPrice: 3333.33, lineTotal: 6666.66 }, { kind: 'labour', description: 'Fitting and road test', quantity: 1.5, unitPrice: 1000, lineTotal: 1500 }] };
const state = { role: 'owner' };
const stub = (route) => {
  const url = new URL(route.request().url()); const p = url.pathname; const json = (data) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, data }) });
  if (p === `/api/inspection/org/${ORG}`) return json({ id: ORG, name: 'Alpha Garage', status: 'active', verificationStatus: 'verified', lifecycleStage: 'ACTIVE', businessType: 'garage_business', you: { role: state.role, branchId: null, staffId: 's1', isOwner: state.role === 'owner' } });
  if (p.endsWith('/branches')) return json({ branches: [] });
  if (p.endsWith('/dashboard')) return json({ role: state.role, awaitingReview: 2, awaitingEstimate: 1, awaitingCustomer: 1, inProgress: 3, completed: 9 });
  if (/\/garage\/provider\/[^/]+\/jobs$/.test(p)) return json({ items: [job(), job({ id: 'j2', status: 'in_progress', title: 'Engine oil leak' })] });
  if (/\/garage\/provider\/[^/]+\/jobs\/j1$/.test(p)) return json({ ...job(), estimates: [], timeline: [{ id: 't1', type: 'request_created', at: '2026-11-01T10:00:00Z' }], jobCard: null });
  if (p === '/api/garage/requests/mine') return json({ items: [job({ status: 'quoted' }), job({ id: 'j3', status: 'completed', title: 'Alternator replacement' })] });
  if (p === '/api/garage/requests/j1') return json({ ...job({ status: 'quoted' }), garageName: 'Alpha Garage', estimates: [sentEstimate], timeline: [{ id: 't', type: 'estimate_sent', at: '2026-11-02T10:00:00Z' }], jobCard: null });
  if (p === '/api/v1/professionals/me') return json({ profiles: [{ id: 'p1', profession: 'mechanic', headline: 'Master technician with a very long headline that should wrap nicely on a narrow phone screen', bio: null, yearsExperience: 10, specialisations: ['brakes', 'suspension'], status: 'more_information_required', decisionReason: 'Please add a scan of the certificate.', qualifications: [{ id: 'q1', title: 'NITA Grade II Motor Vehicle Mechanic', issuer: 'National Industrial Training Authority', status: 'declared', hasDocument: true, expiresOn: '2031-01-01' }] }] });
  if (p === '/api/admin/professional-verification/attention') return json({ items: [{ kind: 'garage_job', workId: 'w1', providerId: 'x', profession: 'mechanic', workStatus: 'in_progress', profileStatus: 'suspended', reason: 'suspended' }], total: 1 });
  if (p === '/api/admin/professional-verification') return json({ items: [{ id: 'p1', profession: 'mechanic', headline: 'Tech', status: 'under_review', specialisations: [], applicant: { name: 'Jo Mwangi', email: 'jo@example.test' }, qualifications: [] }] });
  if (p === '/api/admin/professional-verification/p1') return json({ id: 'p1', profession: 'mechanic', headline: 'Tech', status: 'under_review', specialisations: [], qualifications: [{ id: 'q1', title: 'NITA Grade II', issuer: 'NITA', status: 'declared', hasDocument: true, documentRef: 'uploads/private/cert-123.pdf' }], history: [] });
  return json({});
};
const WIDTHS = [320, 360, 390, 430, 768, 1024, 1280, 1440];
try {
  check('vite dev server starts', await up());
  const browser = await chromium.launch();
  const scenarios = [
    ['workspace', 'owner', async (page) => { const tabs = await page.$$eval('[role=tab]', (e) => e.map((x) => x.textContent.trim())); return { ok: JSON.stringify(tabs) === JSON.stringify(['Service requests', 'Branches', 'Team', 'Report']), d: tabs }; }],
    ['workspace', 'mechanic', async (page) => { const tabs = await page.$$eval('[role=tab]', (e) => e.map((x) => x.textContent.trim())); const t = await page.evaluate(() => document.body.innerText); return { ok: JSON.stringify(tabs) === JSON.stringify(['My jobs', 'Branches']) && !/New requests|Accept request/.test(t), d: tabs }; }],
    ['customer', 'owner', async (page) => { await page.getByRole('button', { name: 'View' }).first().click(); await page.getByRole('button', { name: 'Accept estimate' }).waitFor({ timeout: 10000 }); const t = await page.evaluate(() => document.body.innerText); return { ok: /KES 9,473\.33/.test(t) && !/internal/i.test(t), d: t.slice(0, 120) }; }],
    ['form', 'owner', async (page) => { const names = await page.$$eval('label', (e) => e.map((x) => x.textContent.trim())); return { ok: ['Service', 'Short title', 'What do you need?'].every((n) => names.includes(n)) && !(await page.$('input[name=price],input[name=total],input[name=status]')), d: names }; }],
    ['professional', 'owner', async (page) => { const t = await page.evaluate(() => document.body.innerText); return { ok: /More information needed/.test(t) && /Please add a scan/.test(t) && /Declared by you — not yet verified/.test(t) && !/cert-123/.test(t), d: t.slice(0, 160) }; }],
    ['admin', 'owner', async (page) => { await page.getByRole('button', { name: 'Review' }).click(); await page.getByText(/cert-123\.pdf/).waitFor({ timeout: 10000 }); const rejectDisabled = await page.$$eval('button', (b) => b.filter((x) => x.textContent.trim() === 'Reject').every((x) => x.disabled)); return { ok: rejectDisabled, d: rejectDisabled }; }],
  ];
  for (const [view, role, probe] of scenarios) {
    for (const w of WIDTHS) {
      state.role = role;
      const ctx = await browser.newContext({ viewport: { width: w, height: 900 } }); const page = await ctx.newPage();
      const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
      await page.route((u) => u.pathname.startsWith('/api/'), stub);
      await page.goto(`http://127.0.0.1:${PORT}/ci/db-journeys/portal_harness/index.html?view=${view}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('main h1, main h2, main h3, main form, main [role=status], main [role=alert]', { timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(1500);
      if (view === 'workspace') { await page.waitForSelector('[role=tab]', { timeout: 15000 }).catch(() => {}); }
      let res; try { res = await probe(page); } catch (e) { res = { ok: false, d: String(e).slice(0, 200) }; }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      const small = await page.evaluate(() => [...document.querySelectorAll('button,select,input,textarea')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 40 && e.type !== 'checkbox' && e.type !== 'radio'; }).length);
      check(`${view}/${role} @${w}px: content and role-specific controls are correct`, res.ok, res.d);
      check(`${view}/${role} @${w}px: no horizontal overflow`, overflow <= 1, overflow);
      check(`${view}/${role} @${w}px: touch targets are at least 40px high`, small === 0, small);
      check(`${view}/${role} @${w}px: no uncaught page errors`, errors.length === 0, errors.slice(0, 2));
      if ([320, 768, 1440].includes(w)) await page.screenshot({ path: `${OUT}/r16-${view}-${role}-${w}.png`, fullPage: true });
      await ctx.close();
    }
  }
  // keyboard: tablist arrow navigation + visible focus on the first control
  const ctx = await browser.newContext({ viewport: { width: 390, height: 900 } }); const page = await ctx.newPage(); state.role = 'owner';
  await page.route((u) => u.pathname.startsWith('/api/'), stub);
  await page.goto(`http://127.0.0.1:${PORT}/ci/db-journeys/portal_harness/index.html?view=workspace`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('[role=tab]', { timeout: 30000 });
  await page.focus('[role=tab][aria-selected=true]'); await page.keyboard.press('ArrowRight');
  check('keyboard: ArrowRight moves to the next tab and selects it', (await page.$eval('[role=tab][aria-selected=true]', (e) => e.textContent.trim())) === 'Branches');
  await ctx.close();
  await browser.close();
} finally { (() => { try { process.kill(-vite.pid, 'SIGTERM'); } catch { vite.kill('SIGTERM'); } })(); }
finish('50_r16_portals_browser');
