import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const component = read('src/components/home/PremiumHero.tsx');
const compliance = read('src/components/home/vehicle-presentation-compliance.css');
const marketplace = read('src/features/VehicleMarketplace/components/VehicleMarketplace.tsx');
const tests = read('src/__tests__/components/PremiumHero.test.tsx');
const checks = [
  ['dedicated compliance stylesheet is imported after legacy showcase styles', component.indexOf("import './vehicle-presentation-compliance.css'") > component.indexOf("import './premium-hero-showcase.css'")],
  ['fixed frame uses a bounded responsive height token', /--kk-vpcs-frame-height:\s*clamp\(/.test(compliance)],
  ['desktop vehicle frame never exceeds the approved 286px cap', /--kk-vpcs-frame-height:\s*clamp\(240px,\s*20vw,\s*286px\)/.test(compliance) && !/--kk-vpcs-frame-height:\s*[^;]*(?:3[0-9]{2}|[4-9][0-9]{2})px/.test(compliance)],
  ['mobile vehicle frame stays within the approved 158–202px range', /max-width:\s*599\.98px[\s\S]*?--kk-vpcs-frame-height:\s*clamp\(158px,\s*43vw,\s*202px\)/.test(compliance)],
  ['stage reserves fixed image and information-rail rows', /grid-template-rows:\s*var\(--kk-vpcs-frame-height\)\s+var\(--kk-vpcs-rail-height\)/.test(compliance)],
  ['frame uses layout, paint and size containment', /contain:\s*layout paint size/.test(compliance)],
  ['all image types use contain without transforms or filters', /object-fit:\s*contain\s*!important/.test(compliance) && /transform:\s*none\s*!important/.test(compliance) && /filter:\s*none\s*!important/.test(compliance)],
  ['source image masks are explicitly disabled', /-webkit-mask-image:\s*none\s*!important/.test(compliance) && /mask-image:\s*none\s*!important/.test(compliance)],
  ['photograph feathering is a separate canvas pseudo-element', /\[data-image-kind='photograph'\]::after/.test(compliance)],
  ['cutout artwork is treated separately from listing photographs', /\[data-image-kind='cutout'\]/.test(compliance)],
  ['information rail has fixed height and bounded overflow', /height:\s*var\(--kk-vpcs-rail-height\)\s*!important/.test(compliance) && /overflow:\s*hidden/.test(compliance)],
  ['title and detail fields are single-line constrained', /\.kk-hero__panel-title[\s\S]*?white-space:\s*nowrap/.test(compliance) && /\.kk-hero__panel-detail[\s\S]*?white-space:\s*nowrap/.test(compliance)],
  ['desktop, tablet and mobile frame breakpoints are defined', /max-width:\s*599\.98px/.test(compliance) && /min-width:\s*600px/.test(compliance) && /min-width:\s*900px/.test(compliance) && /min-width:\s*1200px/.test(compliance)],
  ['desktop action rail uses four cards and mobile uses a two-by-two grid', /grid-template-columns:\s*repeat\(4,\s*minmax\(0,\s*1fr\)\)/.test(compliance) && /max-width:\s*599\.98px[\s\S]*?grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/.test(compliance)],
  ['hero data, admin selection and carousel ownership remain in the existing marketplace component', /heroLeftVehicle/.test(marketplace) && /changeHeroPair/.test(marketplace) && /heroPresentation/.test(marketplace) && /onPrev=/.test(marketplace) && /onNext=/.test(marketplace)],
  ['mobile alternate images do not reclassify real listings as cutout art', /isPhoto:\s*!showcase/.test(marketplace)],
  ['component exposes the dedicated presentation canvas and image-kind semantics', /data-testid="vehicle-presentation-canvas"/.test(component) && /data-image-kind=/.test(component)],
  ['source orientation is classified for diagnostics without controlling frame geometry', /naturalWidth/.test(component) && /naturalHeight/.test(component) && /data-source-shape/.test(component) && /frame\.getAttribute\('style'\)/.test(tests)],
  ['regression tests cover mobile alternates and long information-rail content', /classifies mobile alternates as real photos/.test(tests) && /source orientation for photo handling/.test(tests) && /long vehicle titles and dealer details/.test(tests)],
];
let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (!ok) failed++;
}
console.log(`\nVehicle Presentation Compliance: ${checks.length - failed}/${checks.length} ${failed ? 'FAILED' : 'PASS'}`);
process.exitCode = failed ? 1 : 0;
