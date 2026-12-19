// Local Chromium capture of the ADMIN SETTINGS page (onboarding + general tabs, mocked API) (superadmin, mocked API) with SYNTHETIC data (mocked API). Usage: node capture-dashboard.mjs <label> <outDir> [--only=390]
import { createRequire } from 'node:module';
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright'); const sharp = require('sharp');
const [label = 'dash', outDir = '/tmp/b1/dash'] = process.argv.slice(2);
const only = (process.argv.find((a) => a.startsWith('--only=')) || '').split('=')[1];
const PORT = Number(process.env.PORT || 5191); fs.mkdirSync(outDir, { recursive: true });
const user = { id: 'a1', _id: 'a1', name: 'Site Owner', email: 'owner@example.test', role: process.env.AS_ROLE || 'user', status: 'approved', accessState: 'active', emailVerified: true, isEmailVerified: true, permissions: [] };
const listing = { id: 'c1', _id: 'c1', brand: 'Mazda', model: 'CX5', year: 2020, mileage: 124000, price: 1850000, views: 72, status: 'active' };
const cc = { access: { owner: true }, period: { days: 30 }, listings: { total: 2, active: 2, pendingApproval: 0, draft: 0, sold: 0, hidden: 0, reserved: 0 }, leads: { total: 3, new: 1 }, financial: null, auctions: null, team: null, attention: [], topPerformers: [], recentActivity: [], generatedAt: new Date().toISOString() };
const server = spawn('npx', ['vite', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { cwd: path.resolve(import.meta.dirname, '../..'), stdio: 'ignore', detached: true });
const kill = () => { try { process.kill(-server.pid, 'SIGKILL'); } catch {} }; process.on('exit', kill);
for (let i = 0; i < 90; i++) { try { execSync(`curl -sf http://127.0.0.1:${PORT}/ -o /dev/null`); break; } catch { await new Promise((r) => setTimeout(r, 1000)); } }
const browser = await chromium.launch(); const widths = only ? [Number(only)] : [360, 390, 768, 1280]; const report = [];
const json = (route, body) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
const ADMIN_PATHS = (process.env.ADMIN_PATHS || process.env.ADMIN_PATH || '/admin').split(',');
for (const ap of ADMIN_PATHS) for (const w of widths) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: w <= 430 ? 2 : 1, isMobile: w <= 430, hasTouch: w <= 430 });
  const page = await ctx.newPage(); const logs = []; page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text().slice(0, 200)); }); page.on('pageerror', (e) => logs.push('PAGEERR ' + String(e).slice(0, 300)));
  await page.route('**/*', async (route) => {
    const u = new URL(route.request().url()); const p = u.pathname;
    if (u.hostname === 'fixtures.test') return route.fulfill({ status: 200, contentType: 'image/jpeg', body: await sharp({ create: { width: 600, height: 400, channels: 3, background: '#B7283A' } }).jpeg().toBuffer() });
    if (p === '/api/v1/auth/me') return json(route, { success: true, user });
    if (p === '/api/v1/auth/csrf') return json(route, { success: true, csrfToken: 'x' });
    if (p === '/api/admin/stats' || p === '/api/v1/admin/stats') return json(route, { success: true, data: { totalUsers: 120, totalCars: 48, activeListings: 40, verificationQueue: 3, openEscrows: 2, supportQueue: 5, revenue: 0 }, totalUsers: 120, totalCars: 48, verificationQueue: 3, openEscrows: 2, supportQueue: 5 });
    if (p.endsWith('/admin/settings/onboarding')) return json(route, { success: true, canChange: true, policy: { source: 'database', revision: 4, updatedAt: '2026-12-18T05:00:00Z', privateSellerRegistration: 'enabled', privateSellerApprovalMode: 'disabled', privateSellerPackageMode: 'free', dealerOnboardingMode: 'self_onboarding', listingModeration: 'auto_publish', dealerDecisionAuthority: 'owner_only', listingDecisionAuthority: 'owner_only' } });
    if (p.includes('dealer-paperwork')) return json(route, { success: true, revision: 1, canChange: true, items: [{ key: 'id_document', label: 'Government ID', mode: 'optional' }, { key: 'business_licence', label: 'Business licence', mode: 'off' }] });
    if (p.endsWith('/admin/escrow/release-policy')) return json(route, { success: true, data: { releaseDays: 1, releaseOnBuyerConfirmation: false, source: 'default', requiresOwnerConfirmation: true, version: 'escrow-release/v1/default/1' } });
    if (p.endsWith('/admin/personal-auction-grants')) return json(route, { success: true, data: [{ userId: 'u1', name: 'Mary Wanjiku', email: 'mary@example.test', status: 'granted', updatedAt: '2026-12-18T06:00:00Z', reason: 'ID and logbook checked' }] });
    if (p.endsWith('/dealer/personal-auction/status')) return json(route, { success: true, granted: true, fixedRules: { bidIncrement: 5000, commitmentPercent: 5, commitmentHeldBy: 'KAYARD.KE', antiSnipe: true, antiSnipeWindowSeconds: 120, antiSnipeExtensionSeconds: 120, maxExtensions: 3, settlement: 'escrow', paymentDeadlineHours: 48 } });
    if (p.endsWith('/auction/personal-setup')) return json(route, { success: true, setup: null });
    if (p.endsWith('/admin/config')) return json(route, { success: true, data: { platformName: 'KAYARD.KE', dealerCommission: 5, bidCommitmentPct: 10, escrowReleaseDays: 7, maxListingImages: 20 } });
    if (p === '/api/cars/my-listings') return json(route, { success: true, data: [listing] });
    if (p.startsWith('/api/') && p.includes('seller-enquiries')) return json(route, { enquiries: [{ id: 'e1' }, { id: 'e2' }], count: 2, listingCount: 1 });
    if (p.startsWith('/api/') && p.includes('phone')) return json(route, { success: true, verified: false, phone: '+254700000000' });
    if (p.startsWith('/api/')) return json(route, { success: true, data: [], leads: [], enquiries: [] });
    if (u.hostname.includes('google')) return route.abort();
    return route.continue();
  });
  await page.goto(`http://127.0.0.1:${PORT}${ap}`, { waitUntil: 'domcontentloaded', timeout: 150000 }).catch((e) => logs.push('GOTO ' + String(e.message).slice(0, 80)));
  await page.waitForSelector('h1', { timeout: 60000 }).catch(() => {});
  await page.waitForTimeout(3500);
  const typeStats = await page.evaluate(() => {
    const h = {}; let total = 0, small = 0; const worst = {};
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) { const t = w.currentNode; const txt = t.textContent.trim(); const el = t.parentElement; if (!txt || !el) continue; const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || cs.display === 'none' || !el.getClientRects().length) continue; const fs = Math.round(parseFloat(cs.fontSize) * 10) / 10; h[fs] = (h[fs] || 0) + txt.length; total += txt.length; if (fs < 13) { small += txt.length; const k = fs + ':' + (el.className || el.tagName).toString().slice(0, 50) + ':' + txt.slice(0, 18); worst[k] = 1; } }
    const inputs = [...document.querySelectorAll('input,select,textarea')].filter((e) => e.getClientRects().length).map((e) => parseFloat(getComputedStyle(e).fontSize));
    return { total, smallShare: total ? Math.round((small / total) * 100) : 0, hist: h, inputsUnder16: inputs.filter((x) => x < 16).length, inputs: inputs.length, sample: Object.keys(worst).slice(0, 8) };
  });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  const found = await page.evaluate(() => ({ h1: document.querySelector('h1')?.textContent?.trim(), headings: [...document.querySelectorAll('h1,h2,h3')].map((e) => e.textContent.trim().slice(0,40)).slice(0,25), navLinks: document.querySelectorAll('aside a, nav a').length }));
  await page.screenshot({ path: path.join(outDir, `${label}${ap.replace(/[^a-z0-9]+/gi,'_')}-${w}.png`), fullPage: true });
  report.push({ path: ap, width: w, overflow, typeStats, ...found, text: (await page.evaluate(() => document.body.innerText)).slice(0, 200), logs: logs.slice(0, 6) }); await ctx.close();
}
fs.writeFileSync(path.join(outDir, `${label}-report.json`), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report)); await browser.close(); kill();
