import fs from 'node:fs';
import assert from 'node:assert/strict';

const css = fs.readFileSync('src/components/home/premium-hero-showcase.css', 'utf8');
const tsx = fs.readFileSync('src/components/home/PremiumHero.tsx', 'utf8');

const checks = [
  ['fixed 456px desktop hero with full-bleed stage', css.includes('--kk-vpcs-hero-height: 456px') && /\.kk-hero__stage\s*\{[^}]*height:\s*var\(--kk-vpcs-hero-height\)/s.test(css) && /\.kk-hero__frame\s*\{[^}]*position:\s*absolute;[^}]*inset:\s*0;[^}]*height:\s*100%/s.test(css)],
  ['borderless stage with no enclosing card', /\.kk-hero__frame\s*\{[^}]*border:\s*0;[^}]*border-radius:\s*0/s.test(css)],
  ['adaptive proportional photo fit', /\.kk-hero__img--photo\s*\{[^}]*object-fit:\s*cover/s.test(css) && /data-image-fit="contain"[^}]*object-fit:\s*contain/s.test(css) && fs.readFileSync('src/components/home/heroPhotoFit.ts', 'utf8').includes('cropFraction > HERO_MAX_CROP_FRACTION') && css.includes('background-image: var(--kk-photo-mobile)')],
  ['promotional artwork only for a genuine empty result', tsx.includes('state === "empty" && showcase') && css.includes('/hero/kayard-dealer-spotlight.webp') && fs.existsSync('public/hero/kayard-dealer-spotlight.webp')],
  ['card-free information overlay', /\.kk-hero__panel\s*\{[^}]*position:\s*absolute/s.test(css) && tsx.includes('data-testid="hero-caption"') && /data-show-info="true"[^}]*linear-gradient/s.test(css)],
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
