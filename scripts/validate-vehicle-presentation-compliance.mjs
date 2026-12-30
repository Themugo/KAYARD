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
  ['desktop trust and vehicle details occupy distinct coordinated columns', /grid-template-columns:\s*minmax\(0, 40%\) minmax\(0, 60%\)/.test(css) && /grid-column:\s*1;[^}]*grid-row:\s*2/.test(css) && /grid-column:\s*2;[^}]*grid-row:\s*1 \/ 3/.test(css)],
  ['full-bleed vehicle frame never increases the existing desktop hero budget', /\.kk-hero__stage\s*\{[^}]*height:\s*var\(--kk-vpcs-hero-height\)/.test(css) && /\.kk-hero__frame\s*\{[^}]*inset:\s*0;[^}]*height:\s*100%/.test(css)],
  ['phone frame stays within 158–202px and tablet frame is fixed at 210px', /--kk-vpcs-frame-height:\s*clamp\(158px,\s*43vw,\s*202px\)/.test(css) && /--kk-vpcs-frame-height:\s*210px/.test(css)],
  ['photos and cutout artwork fit proportionally in a stable stage', /object-fit:\s*contain/.test(css) && /max-width:\s*100%/.test(css) && /max-height:\s*100%/.test(css)],
  ['proportional cover, safe contain for unusual photos, and same-source fill; no canvas sampling', /\.kk-hero__img--photo\s*\{[^}]*object-fit:\s*cover/s.test(css) && /data-image-fit="contain"[^}]*object-fit:\s*contain/s.test(css) && fs.readFileSync('src/components/home/heroPhotoFit.ts', 'utf8').includes('cropFraction > HERO_MAX_CROP_FRACTION') && css.includes('background-image: var(--kk-photo-mobile)') && !/getImageData\(|analy[sz]eEdge|--kk-photo-fit/.test(component)],
  ['empty artwork is not a fake listing; unavailable photos show a separate error', component.includes('state === "empty" && showcase') && component.includes('Your next spotlight') && component.includes('FEATURED VEHICLES TEMPORARILY UNAVAILABLE') && !component.includes('hero-fallback-visual')],
  ['loading, genuine empty, and request failure have separate hero states', ['loading', 'featured', 'empty', 'error'].every((state) => component.includes(`'${state}'`)) && marketplace.includes('setFeaturedFeedStatus(\'error\')') && marketplace.includes('setCampaignFeedStatus((status) => status === \'loading\' ? \'error\' : status)')],
  ['background stays continuous navy/teal without a permanent photograph', background.includes('radial-gradient') && background.includes('linear-gradient') && !background.includes('url(')],
  ['photo frame and information overlay have no enclosing panel', /\.kk-hero__frame\s*\{[^}]*border:\s*0;[^}]*border-radius:\s*0/.test(css) && /\.kk-hero__panel\s*\{[^}]*position:\s*absolute/.test(css)],
  ['caption and controls stay bounded independently of source image dimensions', /\.kk-hero__panel\s*\{[^}]*position:\s*absolute/.test(css) && /\.kk-hero__ctl\s*\{[^}]*width:\s*44px;\s*height:\s*44px/.test(css) && /\.kk-hero__dots\s*\{[^}]*overflow-x:\s*auto/.test(css)],
  ['four desktop action cards switch to a two-column phone layout', /grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/.test(css) && /max-width:\s*899\.98px[\s\S]*?grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/.test(css)],
  ['compact four-action strip occupies less of the inventory transition', /--kk-vpcs-card-height:\s*62px/.test(css) && /padding-top:\s*69px/.test(css)],
  ['hero selection, image source, and carousel remain owned by VehicleMarketplace', /heroLeftVehicle/.test(marketplace) && /heroImageForVehicle/.test(marketplace) && /changeHeroPair/.test(marketplace) && /onPrev=/.test(marketplace) && /onNext=/.test(marketplace) && /heroPresentation/.test(marketplace)],
  ['all photo classes inherit fixed stage sizing without hardcoded image ratios', !/data-photo-shape|--kk-ratio|naturalWidth|naturalHeight/.test(css)],
  ['every vehicle image fills the same stable viewport without source-ratio sizing', /\.kk-hero__photo-shell\s*\{[^}]*width:\s*100%[^}]*height:\s*100%/s.test(css) && /\.kk-hero__img\s*\{[^}]*width:\s*100%[^}]*height:\s*100%/s.test(css) && /\.kk-hero__img--photo\s*\{[^}]*object-fit:\s*cover/s.test(css)],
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
