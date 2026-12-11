import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const component = read('src/components/home/PremiumHero.tsx');
const css = read('src/components/home/premium-hero-showcase.css');
const marketplace = read('src/features/VehicleMarketplace/components/VehicleMarketplace.tsx');
const base = read('src/components/home/premium-hero.css');
const background = read('src/components/home/premium-hero-showcase.css').match(/\.kk-hero--showcase \.kk-hero__bg\s*\{[^}]*\}/)?.[0] ?? '';
const checks = [
  ['marketplace hero uses one base stylesheet and one responsive presentation authority', component.includes("import './premium-hero.css'") && component.includes("import './premium-hero-showcase.css'") && !component.includes('vehicle-presentation-compliance.css')],
  ['desktop hero remains fixed and compact', /--kk-vpcs-hero-height:\s*456px/.test(css) && /--kk-vpcs-frame-height:\s*318px/.test(css)],
  ['desktop trust and vehicle details occupy distinct coordinated columns', /grid-template-columns:\s*minmax\(0, 47%\) minmax\(0, 53%\)/.test(css) && /grid-column:\s*1;\s*grid-row:\s*2/.test(css) && /grid-column:\s*2;\s*grid-row:\s*1 \/ 3/.test(css)],
  ['vehicle frame never expands beyond 318px on desktop', /height:\s*var\(--kk-vpcs-frame-height\)/.test(css) && !/--kk-vpcs-frame-height:\s*[^;]*(?:3[2-9][0-9]|[4-9][0-9]{2})px/.test(css)],
  ['phone frame stays within 158–202px and tablet frame is fixed at 210px', /--kk-vpcs-frame-height:\s*clamp\(158px,\s*43vw,\s*202px\)/.test(css) && /--kk-vpcs-frame-height:\s*210px/.test(css)],
  ['photos and cutout artwork fit proportionally in a stable stage', /object-fit:\s*contain/.test(css) && /max-width:\s*100%/.test(css) && /max-height:\s*100%/.test(css)],
  ['photograph edges blend with a shallow alpha fade only; cutouts unmasked; no canvas sampling', /\.kk-hero--showcase \.kk-hero__img--photo\s*\{[^}]*object-fit:\s*contain[^}]*mask-image:\s*[^;]*linear-gradient\(90deg[^;]*linear-gradient\(180deg[^}]*mask-composite:\s*intersect/s.test(css) && /\[data-image-kind='cutout'\] \.kk-hero__img\s*\{[^}]*mask-image:\s*none/.test(css) && !/getImageData\(|analy[sz]eEdge|--kk-photo-fit/.test(component)],
  ['the component replaces unavailable photos with a no-feature board rather than a vehicle placeholder', component.includes('NO FEATURED VEHICLE AT THE MOMENT') && !component.includes('hero-fallback-visual') && !component.includes('hero-desktop-image-fallback')],
  ['loading, genuine empty, and request failure have separate hero states', ['loading', 'featured', 'empty', 'error'].every((state) => component.includes(`'${state}'`)) && marketplace.includes('setFeaturedFeedStatus(\'error\')') && marketplace.includes('setCampaignFeedStatus((status) => status === \'loading\' ? \'error\' : status)')],
  ['background stays continuous navy/teal without a permanent photograph', background.includes('radial-gradient') && background.includes('linear-gradient') && !background.includes('url(')],
  ['photo frame and information rail have no panel surface or exposed shadow', /background:\s*transparent/.test(css) && /border:\s*0/.test(css) && /box-shadow:\s*none/.test(css)],
  ['featured rail and controls stay bounded independently of source image dimensions', /--kk-vpcs-rail-height:\s*72px/.test(css) && /grid-template-rows:\s*14px 24px 15px/.test(css) && /top:\s*calc\(var\(--kk-vpcs-frame-height\) \/ 2/.test(css)],
  ['four desktop action cards switch to a two-column phone layout', /grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/.test(css) && /max-width:\s*599\.98px[\s\S]*?grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/.test(css)],
  ['desktop cards overlap the mint inventory transition', /--kk-vpcs-card-bottom:\s*61px/.test(css) && /padding-top:\s*86px/.test(css) && /background:\s*var\(--kk-vpcs-mint\)/.test(css)],
  ['hero selection, image source, and carousel remain owned by VehicleMarketplace', /heroLeftVehicle/.test(marketplace) && /heroImageForVehicle/.test(marketplace) && /changeHeroPair/.test(marketplace) && /onPrev=/.test(marketplace) && /onNext=/.test(marketplace) && /heroPresentation/.test(marketplace)],
  ['all photo classes inherit fixed stage sizing without hardcoded image ratios', !/data-photo-shape|--kk-ratio|naturalWidth|naturalHeight/.test(css)],
  ['every vehicle image fills the same responsive viewport and uses contain without source-ratio sizing', /\.kk-hero--showcase \.kk-hero__photo-shell\s*\{[^}]*width:\s*100%[^}]*height:\s*100%/s.test(css) && /\.kk-hero--showcase \.kk-hero__photo-shell picture\s*\{[^}]*width:\s*100%[^}]*height:\s*100%/s.test(css) && /\.kk-hero--showcase \.kk-hero__img--photo\s*\{[^}]*width:\s*100%[^}]*height:\s*100%[^}]*object-fit:\s*contain/s.test(css)],
  ['photograph and matching details rail transition together while respecting reduced motion', /key=\{`photo-\$\{v\.key\}`\}/.test(component) && /key=\{`details-\$\{v\.key\}`\}/.test(component) && /kk-hero-showcase-slide-in/.test(css) && /prefers-reduced-motion:\s*reduce[\s\S]*?animation:\s*none/.test(css)],
  ['shared styles no longer contain accumulated showcase layout overrides', !/--kk-vpcs-frame-height|\.kk-hero--showcase/.test(base)],
];

let failed = 0;
for (const [label, ok] of checks) {
  console.log((ok ? 'PASS ' : 'FAIL ') + label);
  if (!ok) failed++;
}
console.log('\nVehicle Presentation Compliance: ' + (checks.length - failed) + '/' + checks.length + (failed ? ' FAILED' : ' PASS'));
process.exitCode = failed ? 1 : 0;
