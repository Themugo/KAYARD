import fs from 'node:fs';
const read = (file) => fs.readFileSync(file, 'utf8');
const app = read('src/App.tsx');
const marketplace = read('src/features/VehicleMarketplace/components/VehicleMarketplace.tsx');
const hero = read('src/components/home/PremiumHero.tsx');
const heroCss = read('src/components/home/premium-hero-showcase.css');   // single source for the marketplace (shortcut-rail) hero composition
const checks = [
  ['Page journey navigation is suppressed only on public marketplace home', app.includes("{activeNav !== 'marketplace' && activeNav !== 'dealer-dashboard' && <PageJourneyNavigation ")],
  ['Internal routes retain PageJourneyNavigation', app.includes('<PageJourneyNavigation fallbackHref=')],
  ['Approved functional shortcut rail is wired from existing marketplace callbacks', marketplace.includes('shortcuts={[') && hero.includes('onClick={item.onClick}')],
  ['Duplicate standalone quick-action panel is removed', !marketplace.includes('kayad-home-quick-actions')],
  ['Unrepresented marketplace context strip above hero is removed', !marketplace.includes('id="market-journey"')],
  ['Shortcut rail: 2×2 touch tiles on phones, four columns from 600px', heroCss.includes('grid-template-columns: repeat(4, minmax(0, 1fr))') && /\.kk-hero__shortcut \{[^}]*min-height:\s*var\(--kk-tile-h\)/.test(heroCss) && [...heroCss.matchAll(/--kk-tile-h:\s*(\d+)px/g)].every((m) => Number(m[1]) >= 70 && Number(m[1]) <= 135)],
  ['Phone hero stays a compact stacked composition with the photograph at its own aspect ratio', /grid-template-areas:\s*'copy' 'trust' 'stage' 'actions'/.test(heroCss) && /aspect-ratio:\s*var\(--kk-ratio, 1\.5\)/.test(heroCss) && /--kk-pic-maxh:\s*62vh/.test(heroCss)],
  ['Tablet and desktop hero is a two-zone band (promo | details + original photograph) with no curve or divider', heroCss.includes('@media (min-width: 1024px)') && heroCss.includes('@media (min-width: 768px) and (max-width: 899.98px)') && /grid-template-areas:\s*'panel frame' 'ctl frame'/.test(heroCss) && !heroCss.includes('kk-hero__veil')],
  ['Carousel controls and parent-owned state remain wired', hero.includes('onClick={p.onPrev}') && hero.includes('onClick={p.onNext}') && hero.includes('onTogglePause')],
  ['Single admin-configured featured vehicle source remains canonical', marketplace.includes('heroLeftVehicle') && marketplace.includes('changeHeroPair(heroPairIndex + 1)')],
];
let failed = 0;
for (const [label, pass] of checks) { console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`); if (!pass) failed++; }
console.log(`\n${checks.length - failed}/${checks.length} homepage compact-layout checks passed.`);
if (failed) process.exit(1);
