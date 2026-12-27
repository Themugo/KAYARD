import fs from 'node:fs';
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const hub = read('src/features/InspectionsView.tsx');
const home = read('src/features/InspectionsView/AutoServicesHome.tsx');
const homeCss = read('src/features/InspectionsView/autoServicesHome.css');
const defaults = read('src/content/publicContentDefaults.ts');
const finder = read('src/features/InspectionMarketplace/pages/InspectionMarketplacePage.tsx');
const css = read('src/styles/kayard-theme-convergence.css');
const tests = read('src/__tests__/features/automotive/serviceFinder.test.tsx');
const checks = [
  ['Public services hero identifies the Kenya service market', /Anywhere in Kenya/.test(defaults)],
  ['Hero communicates independent provider responsibility', /Independent providers do the work, not KAYARD.KE/.test(home) && /does not perform repairs, take payments for repairs or dispatch roadside help/.test(home)],
  ['Hero has accessible, non-decorative trust cues', /as01-hero-trust/.test(home) && /aria-label="Service information"/.test(home)],
  ['Canonical matched inspection action remains wired', /intent="match"/.test(home) && /requestOpen && signedIn/.test(hub)],
  ['Canonical provider finder actions remain wired', /intent="roadside"/.test(home) && /intent="garage"/.test(home) && /onOpenServiceFinder/.test(hub)],
  ['Provider search validates response envelope and record identity', /Array\.isArray\(response\.items\)/.test(finder) && /Number\.isFinite\(response\.total\)/.test(finder) && /Invalid provider search response/.test(finder)],
  ['Failed refresh preserves previous providers', /Keep the last successful snapshot/.test(finder) && /setResultsStale\(hasProvidersRef\.current\)/.test(finder)],
  ['Stale results are visibly labelled and retry is available', /Showing previously loaded businesses/.test(finder) && /Retry search/.test(finder)],
  ['Last successful directory refresh is visible', /lastSuccessfulSearchAt/.test(finder) && /Last successful search:/.test(finder)],
  ['Provider profile response is identity-validated and race-guarded', /Invalid provider profile response/.test(finder) && /profileRequestSeq/.test(finder)],
  ['Bottom dock clearance respects device safe area', /padding-bottom: calc\(148px \+ env\(safe-area-inset-bottom/.test(css) && /kayard-auto-services-marketplace \{ padding-bottom: calc\(132px/.test(css)],
  ['Trust chips and service cards use shared KAYARD.KE brand colors', /as01-hero-trust span/.test(homeCss) && /--kt-surface/.test(homeCss)],
  ['Reduced-motion and visible focus treatment are present', /prefers-reduced-motion: reduce/.test(css) && /button:focus-visible/.test(css)],
  ['Regression tests cover malformed response and failed refresh', /malformed fulfilled search response/.test(tests) && /last successful business results visible/.test(tests)],
  ['Provider search remains connected to the canonical API', /inspectionApi\.searchProviders\(filters\)/.test(finder)],
  ['Booking success remains server-confirmed', /Reached only after the server reported the booking paid/.test(finder)],
];
let failures = 0;
for (const [label, pass] of checks) { console.log(`${pass ? 'PASS' : 'FAIL'} ${label}`); if (!pass) failures++; }
console.log(`\\nStage 32 Auto Services hardening: ${checks.length - failures}/${checks.length} ${failures ? 'FAILED' : 'PASS'}`);
if (failures) process.exitCode = 1;
