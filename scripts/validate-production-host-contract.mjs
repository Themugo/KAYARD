import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const pass = (message) => console.log(`PASS ${message}`);
const fail = (message) => { throw new Error(`FAIL ${message}`); };

const vercel = JSON.parse(read('vercel.json'));
const env = read('.env.production.example');
const http = read('src/api/httpClient.ts');
const server = read('backend/server.js');
const verifier = read('scripts/verify-production-deployment.mjs');

if (!env.includes('VITE_PUBLIC_URL=https://www.kayard.co.ke')) fail('canonical public URL');
pass('canonical public URL is www.kayard.co.ke');

if (!env.includes('VITE_API_URL=/api')) fail('production browser API must use the same-origin /api contract');
pass('production browser API uses same-origin /api');

if (!http.includes(": '/api'") || !http.includes('const API_URL')) fail('production API fallback');
pass('production browser API uses same-origin routing with a Vercel rewrite');

if (server.includes('kayard-space.vercel.app') || server.includes('kayard-space-themugos-projects.vercel.app')) fail('legacy Kayard Vercel CORS aliases remain');
if (!server.includes('kayard\\.co\\.ke')) fail('canonical KAYARD production CORS host pattern');
if (server.includes('kayard-motors.vercel.app') || server.includes('kayard-motors-themugos-projects.vercel.app')) fail('obsolete Vercel CORS aliases');
pass('backend and Socket.IO CORS use canonical KAYARD host only');

if (vercel.rewrites?.find(r=>r.source==='/api/:path*')?.source !== '/api/:path*' || vercel.rewrites?.find(r=>r.source==='/api/:path*')?.destination !== 'https://api.kayard.co.ke/api/:path*') fail('Vercel API compatibility rewrite');
// uploads/ is proxied to the API (stored media), so the SPA fallback must not capture it.
if (vercel.rewrites?.find(r=>r.source==='/((?!api/|assets/|uploads/).*)')?.source !== '/((?!api/|assets/|uploads/).*)' || vercel.rewrites?.find(r=>r.source==='/((?!api/|assets/|uploads/).*)')?.destination !== '/index.html') fail('Vercel SPA fallback');
if (vercel.rewrites?.find(r=>r.source==='/uploads/:path*')?.source !== '/uploads/:path*' || vercel.rewrites?.find(r=>r.source==='/uploads/:path*')?.destination !== 'https://api.kayard.co.ke/uploads/:path*') fail('Vercel uploads proxy');
if (vercel.rewrites.filter(r=>/^https?:/.test(r.destination)).some(r=>r.has?.length!==1 || r.has[0].type!=='host' || r.has[0].value!=='www.kayard.co.ke')) fail('external proxies restricted to production www host');
pass('Vercel retains API-before-SPA compatibility routing and host isolation');

if (!verifier.includes('https://www.kayard.co.ke') || !verifier.includes('https://kayard.co.ke') || !verifier.includes('https://api.kayard.co.ke')) fail('production verifier canonical endpoints');
pass('production verifier targets canonical public and API endpoints');

console.log('Production host contract: PASS');
