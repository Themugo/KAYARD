// R18: How It Works and About KAYARD.KE are real, single-defined, linked destinations (no duplicate route definitions).
import fs from 'node:fs';
import assert from 'node:assert/strict';
const app = fs.readFileSync('src/App.tsx', 'utf8');
const known = fs.readFileSync('src/utils/knownRoutes.ts', 'utf8');
const navbar = fs.readFileSync('src/components/Navbar.tsx', 'utf8');
const pages = fs.readFileSync('src/pages/InfoPages.tsx', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const titles = fs.readFileSync('src/utils/pageTitle.ts', 'utf8');
const css = fs.readFileSync('src/styles/kayard-mobile-menu.css', 'utf8');
const count = (src, re) => (src.match(re) || []).length;

assert.equal(count(app, /path === '\/how-it-works'/g), 1, '/how-it-works defined exactly once');
assert.equal(count(app, /path === '\/about'/g), 1, '/about defined exactly once');
assert.ok(known.includes("'/how-it-works'") && known.includes("'/about'"), 'both routes are known paths (no 404)');
assert.ok(/how-it-works/.test(titles) && /\\\/about/.test(titles), 'both routes have page titles');
assert.match(navbar, /href="\/how-it-works"[\s\S]{0,200}navigate\('\/how-it-works'\)/, 'drawer How It Works navigates to the real route');
assert.match(navbar, /href="\/about"[\s\S]{0,200}navigate\('\/about'\)/, 'drawer About navigates to the real route');
// Phase B: the public footer is rendered by the canonical PublicFooter from the managed footer config (default in publicContentDefaults.ts).
const footerDefaults = fs.readFileSync('src/content/publicContentDefaults.ts', 'utf8');
assert.ok(app.includes('PublicFooter') && /L\('how', 'How It Works', '\/how-it-works'\)/.test(footerDefaults) && /L\('about', 'About KAYARD\.KE', '\/about'\)/.test(footerDefaults), 'public footer links both pages');
assert.ok(css.includes('.kmm-secondary__btn') && /min-height:\s*52px/.test(css), 'secondary buttons are >=44px');
assert.ok(navbar.includes('<b>VEHICLE MARKETPLACE</b>'), 'exact approved tagline');
assert.ok(!navbar.includes('kayard-drawer-quick-access'), 'Quick Access removed');
for (const banned of [/registration (no|number)/i, /\baward/i, /partnered with/i, /\bover \d[\d,]* (customers|users)/i]) assert.doesNotMatch(pages, banned, `no invented claim: ${banned}`);
console.log('PASS: How It Works / About routes, titles, drawer + footer links, tagline, no Quick Access, no invented claims.');
