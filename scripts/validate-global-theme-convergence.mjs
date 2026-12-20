import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const css = read('src/styles/kayard-theme-convergence.css');
const auctionCss = read('src/styles/auction-premium.css');
const support = read('src/features/SupportView.tsx');
const index = read('src/index.css');
const app = read('src/App.tsx');
const checks = [
  ['canonical theme stylesheet is imported after Tailwind utilities', index.indexOf('@import "tailwindcss";') < index.indexOf('@import "./styles/kayard-theme-convergence.css";')],
  ['reference palette retains Automotive Services hero token', css.includes('--kayard-theme-hero: var(--kayard-brand-dark, #12576D)')],
  ['reference palette retains mint CTA token', css.includes('--kayard-theme-accent: var(--kayard-brand-accent, #13B8A6)')],
  ['Support command hero consumes canonical brand hero class', support.includes('className="kayard-brand-hero px-5 py-7 sm:px-8 sm:py-8 text-white relative overflow-hidden"')],
  ['Marketplace theme scope is route-specific', css.includes('.kayard-public-shell[data-kayard-surface="marketplace"]')],
  ['Marketplace heading colors map to KAYARD semantic tokens', css.includes('.text-navy-900, .text-navy-800') && css.includes('color: var(--kayard-theme-ink)')],
  ['Marketplace accent controls map to brand token', css.includes('.bg-navy-900, .bg-navy-800, .bg-navy-700, .bg-navy-600') && css.includes('background-color: var(--kayard-brand)')],
  ['Auction base palette consumes shared KAYARD tokens', auctionCss.includes('--ap-ink:var(--kayard-theme-ink,#0A3340)')],
  ['Auction header uses the same hero gradient tokens', auctionCss.includes('linear-gradient(112deg,var(--kayard-theme-hero,#12576D) 0%,var(--kayard-theme-hero-end,#176B87) 100%)')],
  ['Auction route overrides its active segment with canonical mint', css.includes('.kayard-public-shell[data-kayard-surface="auctions"] .auction-segment.is-active')],
  ['Semantic status and role accents are explicitly preserved', css.includes('preserving the homepage image-led composition, auction lifecycle semantics,') && css.includes('role accents and semantic success/warning/error states')],
  ['Homepage hero remains image-led and unflattened', !css.includes('.kayard-public-shell[data-kayard-surface="marketplace"] .kayard-brand-hero')],
  ['Main app continues using canonical route-scoped public shell', app.includes('data-kayard-surface={activeNav}') && app.includes('kayard-public-shell')],
  ['Focus treatment remains in shared theme layer', css.includes(':focus-visible')],
  ['Reduced-motion support remains in shared theme layer', css.includes('prefers-reduced-motion: reduce')],
];
let failed = 0;
for (const [name, ok] of checks) { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed++; }
console.log(`RESULT ${checks.length - failed}/${checks.length} PASS`);
if (failed) process.exitCode = 1;
