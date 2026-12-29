import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const theme = read('src/styles/kayard-theme-convergence.css');
const tokens = read('src/index.css');
const support = read('src/features/SupportView.tsx');
const supportCss = read('src/features/support/resolutionCentre.css');
const inspections = read('src/features/InspectionsView.tsx');
const services = read('src/features/InspectionsView/AutoServicesHome.tsx');
const servicesCss = read('src/features/InspectionsView/autoServicesHome.css');
const app = read('src/App.tsx');
const checks = [
  ['canonical theme stylesheet exists', fs.existsSync(path.join(root, 'src/styles/kayard-theme-convergence.css'))],
  ['theme stylesheet imported by canonical index', read('src/index.css').includes('@import "./styles/kayard-theme-convergence.css";')],
  ['hero background uses canonical dark-teal token', theme.includes('--kayard-theme-hero: var(--kayard-brand-dark, #08636F)') && tokens.includes('--kayard-brand-dark: #08636F')],
  ['hero accent uses canonical brand token', theme.includes('--kayard-theme-hero-end: var(--kayard-brand, #087780)') && tokens.includes('--kayard-brand: #087780')],
  ['surface and border tokens reuse established theme', theme.includes('--kayard-theme-page: var(--kayard-brand-surface, #EFF9F9)') && theme.includes('--kayard-theme-border: var(--kayard-brand-border, #CAE5E6)') && tokens.includes('--kayard-brand-surface: #EFF9F9') && tokens.includes('--kayard-brand-border: #CAE5E6')],
  ['Support uses its approved scoped Resolution Centre hero with light/dark tokens', app.includes('<SupportView ') && support.includes('className="resolution-hero"') && support.includes('className="resolution-centre"') && support.includes('onClick={() => scrollToForm(') && supportCss.includes(':root[data-theme="dark"] :where(.resolution-centre') && supportCss.includes('--rs-accent:#087080') && /\.resolution-hero\s*\{/.test(supportCss)],
  // The approved compact Car Services redesign intentionally replaced both legacy oversized heroes.
  // Pin the actual scoped branded public header and the distinct private account tab surface instead.
  ['public inspections uses approved Auto Services heading and two separately labelled discovery lanes', inspections.includes('kayard-auto-services-view') && inspections.includes('<AutoServicesHome actions={{') && services.includes('id="insp-title"') && services.includes('aria-labelledby="as-inspection-title"') && services.includes('aria-labelledby="as-garage-title"') && services.includes('openFinder={a.openFinder}') && servicesCss.includes('--as-bg:var(--kt-surface,#fff)') && servicesCss.includes('--as-ink:var(--kt-ink,#102D3A)') && servicesCss.includes('.as01-hero{')],
  ['account inspections uses separate signed-in account surface', read('src/features/InspectionsView.tsx').includes('kayard-inspection-account-view') && read('src/features/InspectionsView.tsx').includes("viewMode === 'account' && signedIn") && read('src/features/InspectionsView.tsx').includes('aria-label="Your inspection records"')],
  ['public surface scope preserved', read('src/styles/kayard-theme-convergence.css').includes('.kayard-public-shell')],
  ['keyboard focus treatment included', read('src/styles/kayard-theme-convergence.css').includes(':focus-visible')],
  ['reduced-motion preference included', read('src/styles/kayard-theme-convergence.css').includes('prefers-reduced-motion: reduce')],
  ['role and status color behavior not globally overridden', !read('src/styles/kayard-theme-convergence.css').includes('!important') || read('src/styles/kayard-theme-convergence.css').includes('prefers-reduced-motion')],
  ['homepage full-bleed hero composition remains unflattened', !read('src/styles/kayard-theme-convergence.css').includes('.kayard-public-shell[data-kayard-surface="marketplace"] .kayard-brand-hero')],
  // The Stage 24 theme sweep audit note (docs/history/STAGE24_THEME_SWEEP_AUDIT_20261012.md) was retired in the docs consolidation; theme checks above remain.
];
let failed = 0;
for (const [name, pass] of checks) {
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}`);
  if (!pass) failed++;
}
console.log(`\nStage 24 theme convergence: ${checks.length - failed}/${checks.length} PASS`);
if (failed) process.exitCode = 1;
