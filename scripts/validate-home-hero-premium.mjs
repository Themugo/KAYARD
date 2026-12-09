import fs from 'node:fs';

const marketplace = fs.readFileSync('src/features/VehicleMarketplace/components/VehicleMarketplace.tsx', 'utf8');
const hero = fs.readFileSync('src/components/home/PremiumHero.tsx', 'utf8');
const css = fs.readFileSync('src/components/home/premium-hero-showcase.css', 'utf8');
const checks = [
  ['vehicle presentation remains a continuous hero composition', hero.includes('w-screen') && marketplace.includes('heroBackgroundStyle')],
  ['administrator-selected environmental images remain supported', marketplace.includes('backgroundUrl') && marketplace.includes('backgroundPositionX')],
  ['default headline and exact marketplace copy stay canonical', marketplace.includes('Drive Your Dream Today') && marketplace.includes('Find, compare and buy verified vehicles from trusted sellers across Kenya.') && marketplace.includes('Dream Today')],
  ['featured vehicles and images remain data-driven single-vehicle slides', marketplace.includes('heroImageForVehicle(heroLeftVehicle)') && marketplace.includes('heroSourceVehicles.map((vehicle) => [vehicle])')],
  ['vehicle photograph is contained, unboxed, and preserved without masks or clipping', /object-fit:\s*contain/.test(css) && /mask-image:\s*none/.test(css) && /clip-path:\s*none/.test(css) && !/mask-image:\s*linear-gradient|clip-path:\s*inset/.test(css) && /background:\s*transparent/.test(css) && /box-shadow:\s*none/.test(css)],
  ['empty, loading, and request-error states are explicit and distinct', ['NO FEATURED VEHICLE AT THE MOMENT', 'Loading featured vehicles', 'FEATURED VEHICLES TEMPORARILY UNAVAILABLE'].every((text) => hero.includes(text)) && marketplace.includes('presentationState={heroPresentationState}')],
  ['environment uses its own car-free scene asset', css.includes('/hero/kayard-estate-environment-20261208.png') && !css.includes('kayard-red-mazda-cx5-landscaped-reference.png')],
  ['desktop and mobile stage sizes stay bounded', /--kk-vpcs-frame-height:\s*286px/.test(css) && /clamp\(158px,\s*43vw,\s*202px\)/.test(css)],
  ['admin-controlled vehicle information stays in the rail under the photo', hero.includes('kk-hero__panel') && hero.includes('data-testid=\"hero-caption\"') && marketplace.includes('showVehicleInfo={heroPresentation.showVehicleInfoCards}')],
  ['listing CTA colors remain admin-configurable', marketplace.includes('primaryColor={heroPresentation.primaryButtonColor}')],
  ['PremiumHero remains the only homepage hero component', marketplace.includes('<PremiumHero')],
  ['previous, next, pagination, and pause controls retain their owner callbacks', hero.includes('Previous featured vehicle') && hero.includes('Next featured vehicle') && hero.includes('p.onGo(i)') && hero.includes('p.onTogglePause')],
  ['the four approved marketplace actions remain wired from the page', ['Find a Car', 'Sell a Car', 'Auctions', 'Verified'].every((label) => marketplace.includes("label: '" + label + "'")) && hero.includes('kk-hero__shortcuts')],
];
let passed = 0;
for (const [name, ok] of checks) {
  console.log((ok ? 'PASS ' : 'FAIL ') + name);
  if (ok) passed++;
}
console.log('\nPremium homepage hero validation: ' + passed + '/' + checks.length + (passed === checks.length ? ' PASS' : ' FAIL'));
process.exitCode = passed === checks.length ? 0 : 1;
