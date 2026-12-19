import fs from 'node:fs';
const read = (file) => fs.readFileSync(file, 'utf8');
const app = read('src/App.tsx');
const marketplace = read('src/features/VehicleMarketplace/components/VehicleMarketplace.tsx');
const hero = read('src/components/home/PremiumHero.tsx');
const heroCss = read('src/components/home/premium-hero-showcase.css');
const checks = [
  ['Page journey navigation is suppressed only on public marketplace home', app.includes("{activeNav !== 'marketplace' && activeNav !== 'dealer-dashboard' && <PageJourneyNavigation ")],
  ['Internal routes retain PageJourneyNavigation', app.includes('<PageJourneyNavigation fallbackHref=')],
  ['Four functional marketplace shortcuts keep their existing callbacks', marketplace.includes('shortcuts={[') && hero.includes('onClick={item.onClick}')],
  ['No duplicate standalone quick-action panel is rendered', !marketplace.includes('kayard-home-quick-actions')],
  ['No extra marketplace context strip is placed above the hero', !marketplace.includes('id=\"market-journey\"')],
  ['Desktop uses four action cards with the approved card overlap', /grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/.test(heroCss) && heroCss.includes('--kk-vpcs-card-bottom: 61px')],
  ['Phone and tablet layouts retain a fixed 158–210px vehicle stage and two-column actions', /--kk-vpcs-frame-height:\s*clamp\(158px,\s*43vw,\s*202px\)/.test(heroCss) && /--kk-vpcs-frame-height:\s*210px/.test(heroCss) && /grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/.test(heroCss)],
  ['The complete photograph is contained; only a shallow perimeter alpha fade blends it into the fixed window', /\.kk-hero--showcase \.kk-hero__img--photo\s*\{[^}]*object-fit:\s*contain[^}]*mask-image:\s*[^;]*linear-gradient\(90deg[^;]*linear-gradient\(180deg[^}]*mask-composite:\s*intersect/s.test(heroCss) && /\[data-image-kind='cutout'\] \.kk-hero__img\s*\{[^}]*mask-image:\s*none/.test(heroCss) && !/getImageData\(|analy[sz]eEdge|--kk-photo-fit/.test(hero) && !/object-fit:\s*cover/.test(heroCss)],
  ['Hero background is a continuous navy/teal gradient independent from the vehicle photograph', (() => { const bg = heroCss.match(/\.kk-hero--showcase \.kk-hero__bg\s*\{[^}]*\}/)?.[0] || ''; return bg.includes('radial-gradient') && bg.includes('linear-gradient') && !bg.includes('url('); })()],
  ['Carousel actions remain connected to the marketplace-owned state', hero.includes('onClick={p.onPrev}') && hero.includes('onClick={p.onNext}') && hero.includes('p.onGo(i)') && marketplace.includes('changeHeroPair(heroPairIndex + 1)')],
  ['Admin-selected featured vehicle stays the sole source for rail data and destination', marketplace.includes('heroLeftVehicle') && marketplace.includes('heroCandidateImage') && marketplace.includes('showVehicleInfo={heroPresentation.showVehicleInfoCards}')],
];
let failed = 0;
for (const [label, pass] of checks) { console.log((pass ? 'PASS ' : 'FAIL ') + label); if (!pass) failed++; }
console.log('\n' + (checks.length - failed) + '/' + checks.length + ' homepage compact-layout checks passed.');
if (failed) process.exit(1);
