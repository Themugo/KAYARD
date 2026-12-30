import fs from 'node:fs';

const marketplace = fs.readFileSync('src/features/VehicleMarketplace/components/VehicleMarketplace.tsx', 'utf8');
const hero = fs.readFileSync('src/components/home/PremiumHero.tsx', 'utf8');
const css = fs.readFileSync('src/components/home/premium-hero-showcase.css', 'utf8');
const checks = [
  ['vehicle presentation remains a continuous hero composition', hero.includes('w-screen') && marketplace.includes('heroBackgroundStyle')],
  ['administrator-selected environmental images remain supported', marketplace.includes('backgroundUrl') && marketplace.includes('backgroundPositionX')],
  ['default headline and truthful marketplace copy stay canonical', marketplace.includes('Drive Your Dream Today') && marketplace.includes('Find, compare and buy vehicles from sellers across Kenya.') && !marketplace.includes('Find, compare and buy verified vehicles from trusted sellers across Kenya.') && marketplace.includes('Dream Today')],
  ['featured vehicles and images remain data-driven single-vehicle slides', marketplace.includes('heroImageForVehicle(heroLeftVehicle)') && marketplace.includes('heroSourceVehicles.map((vehicle) => [vehicle])')],
  ['vehicle photo uses adaptive fit in a borderless stage without a nested card', /\.kk-hero__img--photo\s*\{[^}]*object-fit:\s*cover/s.test(css) && /data-image-fit="contain"[^}]*object-fit:\s*contain/s.test(css) && fs.readFileSync('src/components/home/heroPhotoFit.ts', 'utf8').includes('cropFraction > HERO_MAX_CROP_FRACTION') && /\.kk-hero__frame\s*\{[^}]*border:\s*0;[^}]*border-radius:\s*0/.test(css)],
  ['empty, loading, and request-error states are explicit and distinct', ['Your next spotlight', 'Loading featured vehicles', 'FEATURED VEHICLES TEMPORARILY UNAVAILABLE'].every((text) => hero.includes(text)) && marketplace.includes('presentationState={heroPresentationState}')],
  ['hero background is one continuous navy and teal gradient with no permanent scene image', (() => { const bg = css.match(/\.kk-hero--showcase \.kk-hero__bg\s*\{[^}]*\}/)?.[0] || ''; return bg.includes('radial-gradient') && bg.includes('linear-gradient') && !bg.includes('url('); })()],
  ['desktop and mobile stage sizes stay bounded', /--kk-vpcs-hero-height:\s*456px/.test(css) && /--kk-vpcs-frame-height:\s*318px/.test(css)],
  ['admin-controlled vehicle information stays in the caption overlay', hero.includes('kk-hero__panel') && hero.includes('data-testid=\"hero-caption\"') && marketplace.includes('showVehicleInfo={heroPresentation.showVehicleInfoCards}')],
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
