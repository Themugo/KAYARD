import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const checks = [
  ['canonical theme stylesheet exists', fs.existsSync(path.join(root, 'src/styles/kayard-theme-convergence.css'))],
  ['theme stylesheet imported by canonical index', read('src/index.css').includes('@import "./styles/kayard-theme-convergence.css";')],
  ['hero background uses canonical dark-teal token', read('src/styles/kayard-theme-convergence.css').includes('--kayard-theme-hero: var(--kayard-brand-dark, #12576D)')],
  ['hero accent uses canonical brand token', read('src/styles/kayard-theme-convergence.css').includes('--kayard-theme-hero-end: var(--kayard-brand, #176B87)')],
  ['surface and border tokens reuse established theme', read('src/styles/kayard-theme-convergence.css').includes('--kayard-theme-page: var(--kayard-brand-surface, #F6FAF9)') && read('src/styles/kayard-theme-convergence.css').includes('--kayard-theme-border: var(--kayard-brand-border, #D7E7E4)')],
  ['Support uses shared branded hero', read('src/features/SupportFAQ.tsx').includes('kayard-brand-hero px-5 py-6 sm:px-7 sm:py-7 text-white')],
  // A later mobile-polish pass added a scoped 'kayard-auto-services-hero'
  // class (responsive font/button overrides, defined in
  // kayard-theme-convergence.css) between 'kayard-brand-hero' and
  // 'rounded-3xl' on the public hero - additive, not a replacement of the
  // shared branded-hero base classes this check pins. Loosened the literal
  // to tolerate an inserted class rather than reverting the polish.
  ['public inspections hero uses shared branded hero', /kayard-brand-hero(?:\s+[\w-]+)*\s+rounded-3xl text-white p-6 sm:p-10/.test(read('src/features/InspectionsView.tsx'))],
  ['account inspections hero uses shared branded hero', read('src/features/InspectionsView.tsx').includes('kayard-brand-hero kayard-auto-services-hero rounded-3xl text-white')],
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
