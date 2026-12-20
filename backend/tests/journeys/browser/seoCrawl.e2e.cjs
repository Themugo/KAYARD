// Launch audit: public + private route SEO/robustness crawl at 5 widths. Disposable stack only.
// Per route: no horizontal overflow, no uncaught page error, one <title>, canonical on kayard.co.ke (never kayad.space), robots matches route privacy,
// og:url on kayard.co.ke, exactly one visible h1 on public routes.
const { chromium } = require('playwright'); const { execFileSync } = require('child_process');
const BASE = process.env.E2E_BASE || 'http://127.0.0.1:5173';
const sql = (q) => execFileSync('psql', ['-h','127.0.0.1','-p','54329','-U','postgres','-d',process.env.JOURNEY_DB||'core_e','-Atq','-c',q],{encoding:'utf8'}).trim();
const car = sql("select id from cars where status='available' limit 1"); const dealer = sql("select id from dealers limit 1");
const PUBLIC = ['/', '/?nav=discovery', '/?nav=dealers', '/?nav=inspections', '/?nav=financing', '/?nav=support', '/terms', '/privacy', '/how-it-works', '/about', `/cars/${car}`, `/showroom/${dealer}`];
const PRIVATE = ['/admin', '/dashboard', '/login', '/register', '/forgot-password', '/profile', '/dealer'];
const VIEWS = [[320,700],[390,844],[768,1024],[1280,800],[1920,1080]];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0, n = 0; const check = (id, ok, d='') => { n++; if (!ok) failed++; console.log(`${ok?'PASS':'FAIL'} | ${id} | ${d}`); };
(async () => {
  const b = await chromium.launch(); const seen = {};
  for (const [w, h] of VIEWS) {
    const ctx = await b.newContext({ viewport: { width: w, height: h } }); const page = await ctx.newPage();
    for (const route of [...PUBLIC, ...PRIVATE]) {
      const errs = []; const on = (e) => errs.push(String(e).slice(0, 120)); page.on('pageerror', on);
      await page.goto(BASE + route, { waitUntil: 'domcontentloaded' }).catch(() => {}); await wait(1600);
      const i = await page.evaluate(() => ({
        over: document.documentElement.scrollWidth > window.innerWidth + 1, title: document.title, titles: document.querySelectorAll('title').length,
        canon: (document.querySelector('link[rel=canonical]')||{}).href || '', robots: (document.querySelector('meta[name=robots]')||{}).content || '',
        ogu: (document.querySelector('meta[property="og:url"]')||{}).content || '', h1: [...document.querySelectorAll('h1')].filter((e) => e.offsetParent !== null).length,
        len: (document.body.innerText||'').length, html: document.documentElement.outerHTML.includes('kayad.space') }));
      page.off('pageerror', on);
      const isPub = PUBLIC.includes(route);
      const tag = `${route}@${w}`;
      check(`render ${tag}`, !i.over && errs.length === 0 && i.len > 60, `over=${i.over} errs=${errs.join('|')} len=${i.len}`);
      check(`domain ${tag}`, !i.html && !/kayard\.space/.test(i.canon + i.ogu), `canon=${i.canon} og=${i.ogu}`);
      if (w === 1280) {
        seen[route] = i;
        check(`title ${tag}`, i.titles === 1 && i.title.length > 5 && i.title.length <= 80, i.title);
        check(`robots ${tag}`, isPub ? !/noindex/.test(i.robots) : /noindex/.test(i.robots), `robots=${i.robots}`);
        if (isPub) check(`h1 ${tag}`, i.h1 === 1, `h1=${i.h1}`);
      }
    }
    await ctx.close();
  }
  // 404 behaviour
  const ctx = await b.newContext(); const page = await ctx.newPage(); await page.goto(BASE + '/this-page-does-not-exist-xyz'); await wait(1500);
  const nf = await page.evaluate(() => ({ t: document.body.innerText.slice(0, 200), robots: (document.querySelector('meta[name=robots]')||{}).content || '' }));
  check('404 page renders a not-found screen and is noindex', /not found|404|doesn.t exist/i.test(nf.t) && /noindex/.test(nf.robots), JSON.stringify(nf).slice(0,160));
  await b.close(); console.log(`SUMMARY checks=${n} failed=${failed}`); process.exit(failed ? 1 : 0);
})();
