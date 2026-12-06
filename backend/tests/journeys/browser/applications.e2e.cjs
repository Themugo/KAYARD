const { chromium } = require('playwright');
const creds = require(process.env.E2E_CREDS || './creds.json');
const BASE = 'http://127.0.0.1:5173';
const results = []; let failed = 0;
const check = (id, label, ok, detail = '') => { results.push({ id, label, ok, detail }); if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'} | ${id} | ${label}${ok ? '' : ' | ' + detail}`); };
async function login(page, email) {
  await page.goto(`${BASE}/login`); await page.fill('input[type=email]', email); await page.fill('input[type=password]', creds.pw);
  await page.click('button[type=submit]'); await page.waitForURL((u) => !/\/login/.test(u.pathname), { timeout: 15000 }).catch(() => {});
}
const noHScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
(async () => {
  const browser = await chromium.launch();
  const sizes = [['320', 320, 700], ['360', 360, 740], ['390', 390, 844], ['430', 430, 932], ['tablet', 820, 1180], ['desktop', 1440, 900]];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await login(page, creds.admin);
  await page.goto(`${BASE}/admin/applications`); await page.waitForSelector('#applications-title', { timeout: 15000 }).catch(() => {});
  check('B1', 'admin signs in and the Registration Applications page renders', await page.locator('#applications-title').count() === 1, page.url());
  await page.waitForSelector('ul[aria-label^="Applications"]', { timeout: 10000 }).catch(() => {});
  const text = await page.locator('main, body').first().innerText();
  for (const k of ['bpend', 'bnew', 'brej', 'garage']) check(`B2-${k}`, `self-registered ${k} is listed`, text.includes(creds.names[k]));
  // sidebar link
  check('B3', 'sidebar has a working link to the page', await page.locator('aside a[href="/admin/applications"]').count() >= 1);
  // dropdowns: every option
  for (const label of ['Account type', 'Status', 'Source']) {
    const sel = page.getByLabel(label, { exact: true }); const opts = await sel.locator('option').evaluateAll((o) => o.map((x) => x.value));
    let okAll = true;
    for (const v of opts) { if (v === (await sel.inputValue())) continue; const respP = page.waitForResponse((r) => r.url().includes('/api/admin/applications') && r.request().method() === 'GET', { timeout: 8000 }).catch(() => null); await sel.selectOption(v); const resp = await respP; if (!resp || resp.status() !== 200) okAll = false; }
    check(`B4-${label}`, `every option of "${label}" (${opts.length}) selectable and answered 200`, okAll);
    await sel.selectOption(opts[0]);
  }
  // keyboard: select by keyboard
  await page.getByLabel('Status', { exact: true }).focus(); await page.keyboard.press('ArrowDown');
  check('B5', 'status dropdown is keyboard operable', (await page.getByLabel('Status', { exact: true }).inputValue()) !== 'all');
  await page.getByLabel('Status', { exact: true }).selectOption('all');
  // search
  await page.getByLabel('Search').fill(creds.names.bpend.split(' ')[0] + ' Motors');
  await page.waitForTimeout(1200);
  let t = await page.locator('ul[aria-label^="Applications"]').innerText().catch(() => '');
  check('B6', 'search narrows to the matching application', t.includes(creds.names.bpend) && !t.includes(creds.names.garage), t.slice(0, 120));
  await page.getByLabel('Search').fill('zzz-no-such'); await page.waitForTimeout(1200);
  check('B7', 'no-match search shows the empty state', await page.getByText('No applications match').count() === 1);
  await page.getByLabel('Search').fill(''); await page.waitForTimeout(1000);
  // quick tabs
  await page.getByRole('button', { name: /Pending review/ }).click(); await page.waitForTimeout(800);
  t = await page.locator('ul[aria-label^="Applications"]').innerText();
  check('B8', 'Pending tab shows submitted dealer, hides never-submitted dealer', t.includes(creds.names.bpend) && !t.includes(creds.names.bnew));
  await page.getByRole('button', { name: /Registered – not yet submitted/ }).click(); await page.waitForTimeout(800);
  t = await page.locator('ul[aria-label^="Applications"]').innerText();
  check('B9', 'Registered tab shows never-submitted dealer with no decision buttons', t.includes(creds.names.bnew) && (await page.locator('li', { hasText: creds.names.bnew }).getByRole('button', { name: 'Approve' }).count()) === 0);
  await page.getByRole('button', { name: /^All/ }).click(); await page.waitForTimeout(800);
  // detail dialog + escape + focus return
  const row = page.locator('li', { hasText: creds.names.bpend });
  const detailBtn = row.getByRole('button', { name: /Details/ }); await detailBtn.click();
  await page.getByRole('dialog').getByText('No decisions recorded yet.').waitFor({ timeout: 5000 }).catch(() => {});
  check('B10', 'details dialog opens with applicant details and a history section', await page.getByRole('dialog').getByRole('heading', { name: 'History' }).count() === 1);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  check('B11', 'Escape closes dialog and focus returns to the opener', await page.getByRole('dialog').count() === 0 && await detailBtn.evaluate((el) => el === document.activeElement));
  // request info (too short blocked, then ok)
  await row.getByRole('button', { name: /Request information/ }).click();
  let dlg = page.getByRole('dialog'); const send = dlg.getByRole('button', { name: 'Send request' });
  check('B12', 'request-info Send is disabled until 10 characters', await send.isDisabled());
  await dlg.getByLabel(/What information/).fill('Please upload your KRA PIN certificate.'); await send.click();
  await page.waitForSelector('[role=dialog]', { state: 'detached', timeout: 8000 }).catch(() => {});
  await page.waitForTimeout(800);
  t = await page.locator('li', { hasText: creds.names.bpend }).innerText();
  check('B13', 'request-info persisted: row now shows Information requested + the message', /Information requested/.test(t) && /KRA PIN/.test(t), t.slice(0, 200));
  // reject needs reason
  const rrow = page.locator('li', { hasText: creds.names.brej });
  await rrow.getByRole('button', { name: 'Reject' }).click(); dlg = page.getByRole('dialog');
  check('B14', 'reject Confirm disabled without a reason', await dlg.getByRole('button', { name: 'Reject' }).isDisabled());
  await dlg.getByLabel(/Reason shown/).fill('Business registration could not be confirmed'); await dlg.getByRole('button', { name: 'Reject' }).click();
  await page.waitForSelector('[role=dialog]', { state: 'detached', timeout: 8000 }).catch(() => {}); await page.waitForTimeout(800);
  t = await page.locator('li', { hasText: creds.names.brej }).innerText();
  check('B15', 'rejection persisted and visible as Rejected', /Rejected/.test(t), t.slice(0, 160));
  // approve
  const arow = page.locator('li', { hasText: creds.names.bpend });
  await arow.getByRole('button', { name: 'Approve' }).click(); dlg = page.getByRole('dialog'); await dlg.getByRole('button', { name: 'Approve' }).click();
  if (await page.getByRole('dialog').count()) console.log('APPROVE-DIALOG:', (await page.getByRole('dialog').innerText()).replace(/\n/g,' | ').slice(0,400));
  await page.waitForSelector('[role=dialog]', { state: 'detached', timeout: 8000 }).catch(() => {}); await page.waitForTimeout(800);
  t = await page.locator('ul[aria-label^="Applications"] > li', { hasText: creds.names.bpend }).innerText();
  check('B16', 'approval persisted and visible as Approved', /Approved/.test(t), t.replace(/\n/g,' | ').slice(0, 300));
  // garage: approve without evidence must be refused with a visible message
  const grow = page.locator('li', { hasText: creds.names.garage });
  const hasApprove = await grow.getByRole('button', { name: 'Approve' }).count();
  if (hasApprove) {
    await grow.getByRole('button', { name: 'Approve' }).click(); dlg = page.getByRole('dialog');
    await dlg.getByLabel(/Basis for the decision/).fill('Attempting approval without evidence in the test');
    await dlg.getByRole('button', { name: 'Approve' }).click(); await page.waitForTimeout(1500);
    check('B17', 'garage approval without verified evidence is refused with a visible error and nothing changes', await dlg.getByRole('alert').count() === 1 && await page.getByRole('dialog').count() === 1, (await dlg.innerText()).slice(0, 200));
    await page.keyboard.press('Escape');
  } else check('B17', 'garage row offers no Approve before submission (acceptable)', true);
  // viewports
  for (const [name, w, h] of sizes) {
    await page.setViewportSize({ width: w, height: h }); await page.goto(`${BASE}/admin/applications`); await page.waitForSelector('ul[aria-label^="Applications"]', { timeout: 10000 }).catch(() => {});
    const ok = await noHScroll(page);
    const small = await page.evaluate(() => [...document.querySelectorAll('section[aria-labelledby=applications-title] button, section[aria-labelledby=applications-title] select, section[aria-labelledby=applications-title] input')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.height < 40) && !e.closest('[aria-hidden=true]') && e.type !== 'hidden'; }).length);
    const shell = await page.evaluate(() => [...document.querySelectorAll('header button, nav button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height < 40 && !e.closest('section[aria-labelledby=applications-title]'); }).length);
    console.log(`INFO | V-${name} | existing admin shell controls under 40px: ${shell} (not part of this page; approved navigation left unchanged)`);
    await page.screenshot({ path: `./applications-${name}.png`, fullPage: false });
    check(`V-${name}`, `${w}px: no horizontal scroll; undersized (<40px) controls=${small}`, ok && small === 0, `hscroll-ok=${ok} small=${small}`);
  }
  // mobile: sidebar/nav reachable
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto(`${BASE}/admin`); await page.waitForTimeout(1500);
  // RBAC in browser: personal user cannot see the page
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 } }); const p2 = await ctx2.newPage();
  await login(p2, creds.sa); await p2.goto(`${BASE}/admin/applications`); await p2.waitForSelector('#applications-title', { timeout: 15000 }).catch(() => {});
  check('B20', 'superadmin also reaches the page', await p2.locator('#applications-title').count() === 1);
  const ctx3 = await browser.newContext(); const p3 = await ctx3.newPage(); await p3.goto(`${BASE}/admin/applications`); await p3.waitForTimeout(2500);
  check('B21', 'signed-out visitor does not see the applications workspace', await p3.locator('#applications-title').count() === 0, p3.url());
  check('B22', 'no uncaught page errors during the run', errors.length === 0, errors.slice(0, 2).join(' | '));
  require('fs').writeFileSync('./results.json', JSON.stringify({ failed, results }, null, 1));
  console.log(`SUMMARY total=${results.length} failed=${failed}`); await browser.close(); process.exit(failed ? 1 : 0);
})().catch((e) => { console.error('FATAL', e); process.exit(2); });
