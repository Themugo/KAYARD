import fs from 'node:fs';

const verifier = fs.readFileSync('scripts/verify-production-deployment.mjs', 'utf8');
const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8'));
const failures = [];
const pass = (name) => console.log(`PASS ${name}`);
const fail = (name) => failures.push(name);

if (verifier.includes("'/api/health'")) pass('Production verifier checks browser-facing /api/health');
else fail('Production verifier browser-facing /api/health check');

if (verifier.includes("'/api/cars?limit=1'")) pass('Production verifier checks canonical /api/cars inventory');
else fail('Production verifier /api/cars inventory check');

if (verifier.includes("validateCarsPayload")) pass('Production verifier validates inventory response contract');
else fail('Production verifier inventory response validation');

if (verifier.includes("checkDeploymentIsolation('/api/cars?limit=1')") && verifier.includes('Public production /api/cars') && verifier.includes('checkApexRedirect()') && verifier.includes('Public production readiness')) pass('Production verifier checks raw-host isolation, canonical inventory, redirect and readiness');
else fail('Production verifier isolation/public inventory/redirect/readiness coverage');

if (vercel.rewrites?.find(r=>r.source==='/api/:path*')?.source === '/api/:path*' && vercel.rewrites?.find(r=>r.source==='/api/:path*')?.destination === 'https://api.kayard.co.ke/api/:path*' && vercel.rewrites.filter(r=>/^https?:/.test(r.destination)).every(r=>r.has?.length===1&&r.has[0].type==='host'&&r.has[0].value==='www.kayard.co.ke')) pass('Vercel canonical API rewrite remains explicit');
else fail('Vercel canonical API rewrite');

// The SPA fallback must stay second (after the API rewrite) and must serve application routes
// only: /api/* and missing /assets/* must never be answered with index.html.
if (vercel.rewrites.findIndex(r=>r.source==='/api/:path*') < vercel.rewrites.findIndex(r=>r.source==='/((?!api/|assets/|uploads/).*)')) pass('API rewrite is evaluated before the SPA fallback'); else fail('API rewrite must precede the SPA fallback');
const spaRule = vercel.rewrites?.find(r=>r.source==='/((?!api/|assets/|uploads/).*)');
const spaRe = spaRule?.source ? new RegExp(`^${spaRule.source}$`) : null;
if (
  spaRule?.destination === '/index.html' &&
  spaRe &&
  ['/', '/marketplace', '/auctions/123'].every((p) => spaRe.test(p)) &&
  !['/api/cars', '/api/v1/auth/csrf', '/assets/index-abc123.js'].some((p) => spaRe.test(p))
) pass('SPA fallback remains after API rewrite and excludes /api and /assets');
else fail('SPA fallback ordering');

if (failures.length) {
  for (const failure of failures) console.error(`FAIL ${failure}`);
  process.exit(1);
}

console.log('Production verifier contract validation: PASS');
