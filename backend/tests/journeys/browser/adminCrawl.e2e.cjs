// Admin/superadmin page audit: visits every sidebar destination, records page errors, failed API calls, overflow and placeholder text.
// Disposable stack only. Needs creds from seedCore.mjs.
const { chromium } = require('playwright'); const fs = require('fs');
const C = require(process.env.E2E_CREDS || './core_creds.json'); const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const W = Number(process.env.E2E_W || 1280), H = Number(process.env.E2E_H || 900);
(async () => {
  const browser = await chromium.launch(); const out = [];
  for (const [who, email] of [['admin', C.admin], ['superadmin', C.sa]].filter(([w]) => !process.env.E2E_WHO || process.env.E2E_WHO === w)) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H } }); const page = await ctx.newPage();
    await page.goto(`${BASE}/login`); await page.fill('input[type=email]', email); await page.fill('input[type=password]', C.pw); await page.click('button[type=submit]'); await wait(3000);
    await page.goto(`${BASE}/admin`); await wait(2500);
    let links = await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href^="/admin"]')].map((a) => a.getAttribute('href')))]);
    if (!links.includes('/admin')) links.unshift('/admin');
    for (const href of links) {
      const errs = [], bad = [];
      const onerr = (e) => errs.push(String(e).slice(0, 160)); const onresp = (r) => { const u = r.url(); if (u.includes('/api/') && r.status() >= 400 && !/\/api\/v1\/auth\/(me|refresh)/.test(u)) bad.push(`${r.status()} ${r.request().method()} ${u.replace(/^https?:\/\/[^/]+/, '').slice(0, 90)}`); };
      page.on('pageerror', onerr); page.on('response', onresp);
      await page.goto(`${BASE}${href}`, { waitUntil: 'domcontentloaded' }).catch(() => {}); await wait(2200);
      const info = await page.evaluate(() => { const t = document.body.innerText || ''; return { h1: (document.querySelector('h1') || {}).innerText || '', len: t.length, overflow: document.documentElement.scrollWidth > window.innerWidth + 1, notfound: /Page not found|404/.test(t.slice(0, 400)), denied: /not authorized|access denied|forbidden|no permission/i.test(t.slice(0, 600)), placeholder: /coming soon|lorem ipsum|TODO|mock data|sample data|not implemented/i.test(t), spinner: !!document.querySelector('[aria-busy="true"]') }; });
      page.off('pageerror', onerr); page.off('response', onresp);
      const status = info.notfound ? 'NOTFOUND' : info.denied ? 'DENIED' : (errs.length || bad.length || info.placeholder || info.overflow || info.len < 200) ? 'ISSUE' : 'OK';
      out.push({ who, href, status, h1: info.h1.slice(0, 50), len: info.len, overflow: info.overflow, placeholder: info.placeholder, errs: errs.slice(0, 2), bad: [...new Set(bad)].slice(0, 4) });
      console.log(`${status} | ${who} | ${href} | ${info.h1.slice(0, 40)} | len=${info.len}${info.overflow ? ' OVERFLOW' : ''}${info.placeholder ? ' PLACEHOLDER' : ''} ${errs.length ? 'ERR:' + errs[0] : ''} ${bad.length ? 'API:' + [...new Set(bad)].slice(0, 3).join('; ') : ''}`);
    }
    await ctx.close();
  }
  fs.writeFileSync(`./adminCrawl-${W}.json`, JSON.stringify(out, null, 1)); await browser.close();
})();
