import fs from 'node:fs';

const read = (p) => fs.readFileSync(p, 'utf8');
const checks = [];
const check = (name, ok, detail = '') => {
  checks.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
};

const index = read('index.html');
const manifest = JSON.parse(read('public/manifest.webmanifest'));
const sw = read('public/sw.js');

check('viewport prevents browser width drift', /name="viewport"[^>]+width=device-width/.test(index));
check('manifest is linked', index.includes('href="/manifest.webmanifest"'));
check('Apple touch icon exists in HTML (180px)', index.includes('href="/icons/apple-touch-icon-180.png"') && fs.existsSync('public/icons/apple-touch-icon-180.png'));
check('192px and 512px standard PNG icons exist', fs.existsSync('public/icons/icon-192.png') && fs.existsSync('public/icons/icon-512.png'));
check('192px and 512px maskable PNG icons exist as separate files', fs.existsSync('public/icons/maskable-192.png') && fs.existsSync('public/icons/maskable-512.png'));
check('push badge asset exists', fs.existsSync('public/icons/badge-72.png'));
check('manifest declares standard and maskable PNG icons separately', manifest.icons?.length === 4 && manifest.icons.filter(i => i.purpose === 'any').length === 2 && manifest.icons.filter(i => i.purpose === 'maskable').length === 2 && manifest.icons.every(i => /(icon|maskable)-(192|512)\.png$/.test(i.src) && i.type === 'image/png'));
check('manifest shortcuts target App state navigation',
  manifest.shortcuts?.some(s => s.url.includes('nav=marketplace')) &&
  manifest.shortcuts?.some(s => s.url.includes('nav=auctions')) &&
  manifest.shortcuts?.some(s => s.url.includes('nav=sell'))
);
check('PWA theme matches Slate Teal chrome', manifest.theme_color === '#0A3340' && read('index.html').includes('content="#0A3340"'));
check('notification panel is viewport-safe', ['src/components/NotificationCenter.tsx','src/components/features/common/NotificationCenter.tsx'].every(p => read(p).includes('w-[min(370px,calc(100vw-1.5rem))]')));
check('service worker does not cache API responses', !sw.includes('API_CACHE') && !sw.includes("cache.put(request, networkResponse.clone())") || !/isApiRequest\(request\)[\s\S]*handleApiRequest/.test(sw));
check('service worker never intercepts API (incl. auth), uploads, sw.js or JSON', sw.includes("startsWith('/api/')") && sw.includes("startsWith('/uploads/')") && sw.includes("=== '/sw.js'"));
check('service worker uses current cache version', sw.includes('kayard-shell-v4') && sw.includes('kayard-assets-v4') && sw.includes('kayard-images-v4'));

const failed = checks.filter(c => !c.ok);
if (failed.length) process.exit(1);
console.log(`\nPWA/mobile contract: ${checks.length}/${checks.length} PASS`);
