import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const component = read('src/components/home/PremiumHero.tsx');
const css = read('src/components/home/premium-hero-showcase.css');
const marketplace = read('src/features/VehicleMarketplace/components/VehicleMarketplace.tsx');
const base = read('src/components/home/premium-hero.css');
const background = path.join(root, 'public/hero/kayard-estate-environment-20261208.png');
const checks = [
  ['marketplace hero uses one base stylesheet and one responsive presentation authority', component.includes("import './premium-hero.css'") && component.includes("import './premium-hero-showcase.css'") && !component.includes('vehicle-presentation-compliance.css')],
  ['desktop hero remains fixed and compact', /--kk-vpcs-hero-height:\s*424px/.test(css) && /--kk-vpcs-frame-height:\s*286px/.test(css)],
  ['vehicle frame never expands beyond 286px on desktop', /height:\s*var\(--kk-vpcs-frame-height\)/.test(css) && !/--kk-vpcs-frame-height:\s*[^;]*(?:3[0-9]{2}|[4-9][0-9]{2})px/.test(css)],
  ['phone frame stays within 158–202px and tablet frame is fixed at 210px', /--kk-vpcs-frame-height:\s*clamp\(158px,\s*43vw,\s*202px\)/.test(css) && /--kk-vpcs-frame-height:\s*210px/.test(css)],
  ['photos and cutout artwork fit proportionally in a stable stage', /object-fit:\s*contain/.test(css) && /max-width:\s*100%/.test(css) && /max-height:\s*100%/.test(css)],
  ['source listing photographs are never masked, clipped, or edge-faded', /-webkit-mask-image:\s*none/.test(css) && /mask-image:\s*none/.test(css) && /clip-path:\s*none/.test(css) && !/mask-image:\s*linear-gradient|clip-path:\s*inset|\[data-image-kind='photograph'\]::after/.test(css)],
  ['the component replaces unavailable photos with a no-feature board rather than a vehicle placeholder', component.includes('NO FEATURED VEHICLE AT THE MOMENT') && !component.includes('hero-fallback-visual') && !component.includes('hero-desktop-image-fallback')],
  ['loading, genuine empty, and request failure have separate hero states', ['loading', 'featured', 'empty', 'error'].every((state) => component.includes(`'${state}'`)) && marketplace.includes('setFeaturedFeedStatus(\'error\')') && marketplace.includes('setCampaignFeedStatus((status) => status === \'loading\' ? \'error\' : status)')],
  ['landscape is an independent, car-free background asset', css.includes('/hero/kayard-estate-environment-20261208.png') && !css.includes('kayard-red-mazda-cx5-landscaped-reference.png') && fs.existsSync(background)],
  ['photo frame and information rail have no panel surface or exposed shadow', /background:\s*transparent/.test(css) && /border:\s*0/.test(css) && /box-shadow:\s*none/.test(css)],
  ['featured rail and controls stay bounded independently of source image dimensions', /--kk-vpcs-rail-height:\s*64px/.test(css) && /grid-template-rows:\s*14px 24px 15px/.test(css) && /top:\s*calc\(var\(--kk-vpcs-frame-height\) \/ 2/.test(css)],
  ['four desktop action cards switch to a two-column phone layout', /grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/.test(css) && /max-width:\s*599\.98px[\s\S]*?grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/.test(css)],
  ['desktop cards overlap the mint inventory transition', /--kk-vpcs-card-bottom:\s*61px/.test(css) && /padding-top:\s*86px/.test(css) && /background:\s*var\(--kk-vpcs-mint\)/.test(css)],
  ['hero selection, image source, and carousel remain owned by VehicleMarketplace', /heroLeftVehicle/.test(marketplace) && /heroImageForVehicle/.test(marketplace) && /changeHeroPair/.test(marketplace) && /onPrev=/.test(marketplace) && /onNext=/.test(marketplace) && /heroPresentation/.test(marketplace)],
  ['all photo classes inherit fixed stage sizing without hardcoded image ratios', !/data-photo-shape|--kk-ratio|naturalWidth|naturalHeight/.test(css)],
  ['shared styles no longer contain accumulated showcase layout overrides', !/--kk-vpcs-frame-height|\.kk-hero--showcase/.test(base)],
];

let failed = 0;
for (const [label, ok] of checks) {
  console.log((ok ? 'PASS ' : 'FAIL ') + label);
  if (!ok) failed++;
}
console.log('\nVehicle Presentation Compliance: ' + (checks.length - failed) + '/' + checks.length + (failed ? ' FAILED' : ' PASS'));
process.exitCode = failed ? 1 : 0;
