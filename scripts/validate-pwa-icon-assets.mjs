// Verifies the real PWA/brand icon files and their wiring (dimensions, formats, separate maskable declarations),
// not just that file names exist. Safe-zone geometry is checked by the generator constants (emblem = 62% of canvas, limit 80%).
import fs from 'node:fs';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

const read = (p) => fs.readFileSync(p);
const text = (p) => read(p).toString('utf8');
const png = (p) => { const b = read(p); assert.equal(b.subarray(1, 4).toString(), 'PNG', `${p} is a PNG`); return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), sha: crypto.createHash('sha256').update(b).digest('hex'), bytes: b.length }; };
const checks = [];
const check = (name, fn) => { try { fn(); checks.push([name, true]); console.log(`PASS ${name}`); } catch (e) { checks.push([name, false]); console.log(`FAIL ${name}: ${e.message.split('\n')[0]}`); } };
const manifest = JSON.parse(text('public/manifest.webmanifest'));
const index = text('index.html');

check('standard icons are 192 and 512 PNG, declared purpose "any"', () => {
  for (const s of [192, 512]) {
    const e = manifest.icons.find((i) => i.sizes === `${s}x${s}` && i.purpose === 'any'); assert.ok(e, `any ${s}`);
    const d = png(`public${e.src}`); assert.deepEqual([d.w, d.h], [s, s]); assert.equal(e.type, 'image/png');
  }
});
check('maskable icons are separate files, declared purpose "maskable" only, with correct sizes', () => {
  const seen = new Set();
  for (const s of [192, 512]) {
    const e = manifest.icons.find((i) => i.sizes === `${s}x${s}` && i.purpose === 'maskable'); assert.ok(e, `maskable ${s}`);
    const any = manifest.icons.find((i) => i.sizes === `${s}x${s}` && i.purpose === 'any');
    assert.notEqual(e.src, any.src); assert.notEqual(png(`public${e.src}`).sha, png(`public${any.src}`).sha);
    assert.deepEqual([png(`public${e.src}`).w, png(`public${e.src}`).h], [s, s]); seen.add(e.src);
  }
  assert.ok(!manifest.icons.some((i) => /any\s+maskable|maskable\s+any/.test(i.purpose || '')), 'no combined purpose');
});
check('maskable emblem stays inside the 80% safe zone (generator constant)', () => {
  const g = text('scripts/generate-brand-emblem.py');
  const m = g.match(/maskable\.svg', tile\(full, ([0-9.]+)/); assert.ok(m, 'maskable scale found'); assert.ok(Number(m[1]) <= 0.7, `scale ${m[1]}`);
});
check('Apple touch icon is 180x180 and linked', () => {
  assert.match(index, /rel="apple-touch-icon" sizes="180x180" href="\/icons\/apple-touch-icon-180\.png"/);
  const d = png('public/icons/apple-touch-icon-180.png'); assert.deepEqual([d.w, d.h], [180, 180]);
});
check('favicons 16/32/48 PNG and an SVG favicon are linked and valid', () => {
  for (const s of [16, 32, 48]) { assert.ok(index.includes(`/branding/kayard-ke-favicon-${s}.png`), `link ${s}`); const d = png(`public/branding/kayard-ke-favicon-${s}.png`); assert.deepEqual([d.w, d.h], [s, s]); }
  assert.ok(index.includes('href="/favicon.svg" type="image/svg+xml"'));
});
check('notification badge exists at 72x72', () => { const d = png('public/icons/badge-72.png'); assert.deepEqual([d.w, d.h], [72, 72]); });
check('SVG emblem artwork is clean vector (no embedded raster, no gradients)', () => {
  for (const f of fs.readdirSync('public/branding/emblem').filter((n) => n.endsWith('.svg'))) {
    const s = text(`public/branding/emblem/${f}`); assert.ok(s.startsWith('<svg'), f); assert.ok(!/<image|data:image|Gradient/i.test(s), `${f} raster/gradient`);
  }
});
check('theme colour is identical in manifest and index.html, and orientation is not forced', () => {
  assert.equal(manifest.theme_color, '#0A3340'); assert.ok(index.includes('<meta name="theme-color" content="#0A3340" />')); assert.equal(manifest.orientation, undefined);
});
check('Organization logo is the large square emblem, not a favicon', () => {
  const m = index.match(/"logo":"https:\/\/www\.kayard\.co\.ke(\/[^"]+)"/); assert.ok(m); assert.ok(!/favicon/.test(m[1]));
  const d = png(`public${m[1]}`); assert.ok(d.w >= 512 && d.w === d.h);
});
check('production icons are not heavier than 60 KB each', () => {
  for (const f of ['icon-192', 'icon-512', 'maskable-192', 'maskable-512', 'apple-touch-icon-180']) assert.ok(png(`public/icons/${f}.png`).bytes < 60_000, f);
});
check('manifest shortcuts keep the three existing destinations', () => {
  for (const n of ['nav=marketplace', 'nav=auctions', 'nav=sell']) assert.ok(manifest.shortcuts.some((s) => s.url.includes(n)), n);
});
check('exactly one service worker file and no new registration was added', () => {
  assert.ok(fs.existsSync('public/sw.js')); assert.ok(!fs.existsSync('public/service-worker.js'));
  assert.ok(!/serviceWorker\.register\(/.test(text('src/main.tsx')));
});
const failed = checks.filter(([, ok]) => !ok);
console.log(failed.length ? `\n${failed.length} FAILED` : `\nPWA icon assets: ${checks.length}/${checks.length} PASS`);
process.exit(failed.length ? 1 : 0);
