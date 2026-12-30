import fs from 'node:fs';
const read = (file) => fs.readFileSync(file, 'utf8');
const app = read('src/App.tsx');
const marketplace = read('src/features/VehicleMarketplace/components/VehicleMarketplace.tsx');
const hero = read('src/components/home/PremiumHero.tsx');
const heroCss = read('src/components/home/premium-hero-showcase.css');
const classicCss = read('src/features/VehicleMarketplace/components/homepage-classic-teal.css');
const checks = [
  ['Page journey navigation is suppressed only on the approved self-contained surfaces (marketplace, dealer dashboard, support, inspections, and the redesigned auctions/discovery page from PR #377)', app.includes("{activeNav !== 'marketplace' && activeNav !== 'dealer-dashboard' && activeNav !== 'support' && activeNav !== 'inspections' && activeNav !== 'auctions' && activeNav !== 'discovery' && <PageJourneyNavigation ") && app.includes("{activeNav === 'discovery' && (") && app.includes('<AuctionsView user={user} onOpenAuth={handleOpenAuth} />')],
  ['Internal routes retain PageJourneyNavigation', app.includes('<PageJourneyNavigation fallbackHref=')],
  ['Four functional marketplace shortcuts keep their existing callbacks', marketplace.includes('shortcuts={[') && hero.includes('onClick={item.onClick}')],
  ['No duplicate standalone quick-action panel is rendered', !marketplace.includes('kayard-home-quick-actions')],
  ['No extra marketplace context strip is placed above the hero', !marketplace.includes('id=\"market-journey\"')],
  ['Desktop uses a compact four-action strip below the original 456px hero', /grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/.test(heroCss) && heroCss.includes('--kk-vpcs-card-height: 62px') && heroCss.includes('--kk-vpcs-hero-height: 456px')],
  ['Compact phone hero is a bounded single-column composition with two-column shortcuts (Classic Teal owns the phone grid)', heroCss.includes('--kk-vpcs-frame-height: clamp(158px, 43vw, 202px)') && heroCss.includes("grid-template-areas: 'copy' 'trust' 'stage' 'actions'") && /\.kayard-homepage \.kk-home-discovery \.kk-hero__shortcuts\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/.test(classicCss)],
  ['Proportional photo fitting with same-photo fill for extreme shapes', /\.kk-hero__img--photo\s*\{[^}]*object-fit:\s*cover/s.test(heroCss) && /data-image-fit="contain"[^}]*object-fit:\s*contain/s.test(heroCss) && fs.readFileSync('src/components/home/heroPhotoFit.ts', 'utf8').includes('cropFraction > HERO_MAX_CROP_FRACTION') && heroCss.includes('background-image: var(--kk-photo-mobile)') && !/getImageData\(|analy[sz]eEdge|--kk-photo-fit/.test(hero)],
  ['Hero background is a continuous navy/teal gradient independent from the vehicle photograph', (() => { const bg = heroCss.match(/\.kk-hero--showcase \.kk-hero__bg\s*\{[^}]*\}/)?.[0] || ''; return bg.includes('radial-gradient') && bg.includes('linear-gradient') && !bg.includes('url('); })()],
  ['Carousel actions remain connected to the marketplace-owned state', hero.includes('onClick={p.onPrev}') && hero.includes('onClick={p.onNext}') && hero.includes('p.onGo(i)') && marketplace.includes('changeHeroPair(heroPairIndex + 1)')],
  ['Admin-selected featured vehicle stays the sole source for rail data and destination', marketplace.includes('heroLeftVehicle') && marketplace.includes('heroCandidateImage') && marketplace.includes('showVehicleInfo={heroPresentation.showVehicleInfoCards}')],
];
let failed = 0;
for (const [label, pass] of checks) { console.log((pass ? 'PASS ' : 'FAIL ') + label); if (!pass) failed++; }
console.log('\n' + (checks.length - failed) + '/' + checks.length + ' homepage compact-layout checks passed.');
if (failed) process.exit(1);
