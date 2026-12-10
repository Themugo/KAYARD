import fs from 'node:fs';
import assert from 'node:assert/strict';

const css = fs.readFileSync('src/components/home/premium-hero-showcase.css', 'utf8');
const tsx = fs.readFileSync('src/components/home/PremiumHero.tsx', 'utf8');

const checks = [
  ['fixed rectangular frame', /\.kk-hero--showcase \.kk-hero__frame\s*\{[^}]*height:\s*var\(--kk-vpcs-frame-height\)[^}]*overflow:\s*hidden/s.test(css)],
  ['subtle window boundary', /\.kk-hero--showcase \.kk-hero__frame\s*\{[^}]*border:\s*1px solid rgba\(18, 214, 203, \.22\)/s.test(css)],
  ['photograph contained without crop', /\.kk-hero--showcase \.kk-hero__img--photo\s*\{[^}]*object-fit:\s*contain/s.test(css)],
  ['photo perimeter feathering', /\.kk-hero--showcase \.kk-hero__img--photo\s*\{[^}]*mask-image:/s.test(css)],
  ['separate foreground details rail', /\.kk-hero--showcase \.kk-hero__panel\s*\{[^}]*position:\s*relative/s.test(css) && tsx.includes('data-testid="hero-caption"')],
  ['existing carousel controls retained', tsx.includes('Previous featured vehicle') && tsx.includes('Next featured vehicle') && tsx.includes('Choose featured vehicle')],
  ['existing marketplace data pairing retained', tsx.includes('key={`details-${v.key}`}') && tsx.includes('key={`photo-${v.key}`}')],
  ['no canvas edge sampling or image-sized viewport', !tsx.includes('getImageData(') && !tsx.includes('--kk-photo-fit')],
  ['no new carousel owner', !tsx.includes('setInterval(') && !tsx.includes('setTimeout(')],
];
for (const [label, passed] of checks) {
  console.log(`${passed ? 'PASS' : 'FAIL'} ${label}`);
  assert.ok(passed, label);
}
console.log(`Approved hero window checks: ${checks.length}/${checks.length} passed.`);
