import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Regression: below 600px the shortcut-rail hero is a single-column stack
 * (headline, lead, photograph, information panel, shortcuts, controls). The legacy
 * 04B/04C compact blocks set a fixed `height` on `.kk-hero__inner`; with the hero clipping its
 * overflow that cut the photograph out of view at 390px. The composition now lives in
 * premium-hero-showcase.css (single source). Geometry is verified in Chromium by
 * scripts/browser-certify-hero-20261201.mjs; this guards the rules.
 */
const css = readFileSync(resolve(__dirname, '../../components/home/premium-hero-showcase.css'), 'utf8');

/** Every top-level declaration block for a selector, concatenated (a selector is styled by several rules). */
function rules(selector: string): string {
  const out: string[] = [];
  let from = 0;
  for (;;) {
    const at = css.indexOf(selector + ' {', from);
    if (at < 0) break;
    out.push(css.slice(css.indexOf('{', at), css.indexOf('}', at) + 1));
    from = at + selector.length;
  }
  expect(out.length, `missing ${selector}`).toBeGreaterThan(0);
  return out.join('\n');
}

describe('PremiumHero stacked (phone / tablet) layout', () => {
  it('lets the hero grow instead of using a fixed height, and keeps the stacked grid areas', () => {
    const rule = rules('.kk-hero--showcase .kk-hero__inner');
    expect(rule).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/);
    expect(rule).toMatch(/height:\s*auto/);
    expect(rule).toMatch(/grid-template-areas:\s*'copy'\s*'trust'\s*'frame'\s*'ctl'\s*'actions'/);
  });
  it('gives the photograph layer a controlled height on phones (smaller on 320px)', () => {
    // phone frame height adapts to the measured photograph ratio (never crops), bounded 232-340px
    expect(css).toMatch(/height:\s*clamp\(232px, calc\(100vw \/ var\(--kk-ratio, 1\.5\) \/ var\(--kk-photo-scale\) \+ var\(--kk-reserve\)\), 340px\)/);
    expect(css).toMatch(/--kk-photo-scale:\s*\.94/);
  });
  it('draws the curve with a veil that sits in FRONT of the photograph layer', () => {
    const z = (sel: string) => Number(/z-index:\s*(\d+)/.exec(rules(sel))![1]);
    expect(z('.kk-hero--showcase .kk-hero__veil')).toBeGreaterThan(z('.kk-hero--showcase .kk-hero__frame'));
    expect(css).toMatch(/vector-effect:\s*non-scaling-stroke/);
  });
});

describe('PremiumHero photograph preservation (contain-fit, never altered)', () => {
  it('fits the photograph with object-fit: contain and applies no mask, filter or transform to the <img>', () => {
    const rule = rules('.kk-hero--showcase .kk-hero__img');
    expect(rule).toMatch(/object-fit:\s*contain/);
    expect(rule).toMatch(/mask-image:\s*none/);
    expect(rule).toMatch(/filter:\s*none/);
    expect(rule).toMatch(/transform:\s*none/);
    expect(rule).not.toMatch(/object-fit:\s*cover/);
  });
  it('fills the layer with the SAME photograph blurred (its own environment), never a generic background', () => {
    expect(rules('.kk-hero--showcase .kk-hero__env')).toMatch(/background-size:\s*cover/);
    expect(rules('.kk-hero--showcase .kk-hero__env')).toMatch(/blur\(/);
  });
  it('clips the hero (never a scroll container) so controls cannot shift its content', () => {
    expect(css).toMatch(/\.kk-hero\.kk-hero--showcase \{[^}]*overflow:\s*clip/);
  });
  it('keeps every carousel control at least 44px', () => {
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__ctl, \.kk-hero--showcase \.kk-hero__dot \{ width: 44px; height: 44px; \}/);
    expect(rules('.kk-hero--showcase .kk-hero__arrow')).toMatch(/(width|min-width):\s*44px/);
  });
});

describe('PremiumHero featured details sit directly on the photograph (no card, box, border or panel)', () => {
  it('has no background, border, radius or shadow on the details container', () => {
    const panel = rules('.kk-hero--showcase .kk-hero__panel');
    expect(panel).toMatch(/background:\s*none/);
    expect(panel).toMatch(/border:\s*0/);
    expect(panel).toMatch(/box-shadow:\s*none/);
    expect(panel).toMatch(/position:\s*absolute/);
  });
  it('protects text with a restrained gradient scrim only at the details edge, never an all-over overlay', () => {
    const scrim = rules('.kk-hero--showcase .kk-hero__scrim');
    expect(scrim).toMatch(/linear-gradient\(0deg/);
    expect(scrim).toMatch(/inset:\s*auto 0 0 0/);
  });
  it('does not reintroduce the old framed photo / bordered frame', () => {
    expect(rules('.kk-hero--showcase .kk-hero__frame')).not.toMatch(/border:/);
    expect(rules('.kk-hero--showcase .kk-hero__frame')).not.toMatch(/border-radius/);
    expect(rules('.kk-hero--showcase .kk-hero__frame')).not.toMatch(/box-shadow/);
  });
  it('keeps the quick-action tiles at most 92px', () => {
    for (const m of css.matchAll(/--kk-tile-h:\s*(\d+)px/g)) expect(Number(m[1])).toBeLessThanOrEqual(92);
  });
});

describe('PremiumHero desktop two-segment split (>= 1024px)', () => {
  const split = css.slice(css.indexOf('>= 1024px: the two-segment split'));
  it('makes the photograph layer full-bleed behind the copy and the veil', () => {
    expect(split).toMatch(/\.kk-hero--showcase \.kk-hero__frame \{\s*position: absolute; left: 0; right: 0; top: 0;/);
  });
  it('places the contained photograph to the right of the veil and the details above the tile overlap', () => {
    expect(split).toMatch(/--kk-photo-left:\s*52%/);
    expect(split).toMatch(/\.kk-hero--showcase \.kk-hero__vehicle \{ left: var\(--kk-photo-left\); justify-content: flex-end; align-items: center; \}/);
    expect(split).toMatch(/--kk-photo-scale:\s*\.9/);
    expect(split).toMatch(/bottom: calc\(var\(--kk-tile-h\) \/ 2 \+ 14px\)/);
  });
  it('keeps the left identity a little wider than the visible photograph (veil 52%, photo from 52%)', () => {
    expect(split).toMatch(/width:\s*52%/);
  });
});

describe('PremiumHero promotional fallback', () => {
  it('uses the same layer and the KAYARD navy / teal tokens', () => {
    const promo = rules('.kk-hero--showcase .kk-hero__promo');
    expect(promo).toMatch(/position:\s*absolute/);
    expect(promo).toMatch(/var\(--kk-deep\)/);
    expect(promo).toMatch(/var\(--kk-navy\)/);
  });
});

describe('Showcase artwork fallback is opt-in (no transparent cutouts by default)', () => {
  const read = (p: string) => require('node:fs').readFileSync(require('node:path').join(process.cwd(), p), 'utf8') as string;
  it('defaults showcaseFallbackEnabled to false and only enables it on an explicit true', () => {
    const vm = read('src/features/VehicleMarketplace/components/VehicleMarketplace.tsx');
    expect(vm).toMatch(/showcaseFallbackEnabled:\s*false/);
    expect(vm).toMatch(/showcaseFallbackEnabled:\s*presentation\.showcaseFallbackEnabled === true/);
  });
  it('admin panel does not silently re-enable it on save', () => {
    const ap = read('src/features/VehicleMarketplace/components/HomePageAdminPanel.tsx');
    expect(ap).toMatch(/heroLayout\.showcaseFallbackEnabled === true/);
  });
});
