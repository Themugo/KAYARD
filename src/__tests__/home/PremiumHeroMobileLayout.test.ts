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

describe('PremiumHero stacked (phone) layout', () => {
  it('lets the hero grow instead of using a fixed height, and keeps the stacked grid areas', () => {
    const rule = rules('.kk-hero--showcase .kk-hero__inner');
    expect(rule).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/);
    expect(rule).toMatch(/height:\s*auto/);
    expect(rule).toMatch(/grid-template-areas:\s*'copy'\s*'trust'\s*'stage'\s*'actions'/);
  });
  it('sizes the photograph box from the photograph\'s OWN aspect ratio (never a fixed passenger-car box) with a viewport-height cap', () => {
    const pic = rules('.kk-hero--showcase .kk-hero__vehicle picture');
    expect(pic).toMatch(/aspect-ratio:\s*var\(--kk-ratio, 1\.5\)/);
    expect(pic).toMatch(/width:\s*min\(100%, calc\(var\(--kk-pic-maxh\) \* var\(--kk-ratio, 1\.5\)\)\)/);
    expect(css).toMatch(/--kk-pic-maxh:\s*62vh/);
  });
  it('shows no large trust blocks on phones (they stay on tablet and desktop)', () => {
    expect(rules('.kk-hero--showcase .kk-hero__trust')).toMatch(/display:\s*none/);
    expect(css).toMatch(/@media \(min-width: 600px\)[\s\S]*\.kk-hero__trust \{ display: flex/);
  });
});

describe('PremiumHero approved seamless composition (no curve, no divider)', () => {
  it('has no veil, curve stroke or SVG divider in the stylesheet', () => {
    expect(css).not.toMatch(/kk-hero__veil/);
    expect(css).not.toMatch(/vector-effect/);
    expect(css).not.toMatch(/border-radius:\s*50%[^;]*;[^}]*border-left/);
  });
  it('hides the legacy arcs and fade layers', () => {
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__arc[^{]*\{ display: none; \}/);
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
  it('never blurs, masks, crops or replaces the photograph (no blurred environment layer, no object-fit: cover)', () => {
    expect(css).not.toMatch(/kk-hero__env/);
    expect(css).not.toMatch(/blur\(/);
    expect(css).not.toMatch(/object-fit:\s*cover/);
    expect(rules('.kk-hero--showcase .kk-hero__img')).not.toMatch(/mask-image:\s*linear/);
  });
  it('leaves NO visible box: no border, panel, card, shadow or background behind or around the photograph, and its own edge dissolves into the hero', () => {
    for (const sel of ['.kk-hero--showcase .kk-hero__frame', '.kk-hero--showcase .kk-hero__vehicle', '.kk-hero--showcase .kk-hero__vehicle picture', '.kk-hero--showcase .kk-hero__img']) {
      const r = rules(sel);
      expect(r, sel).not.toMatch(/(^|[;{\s])border(-[a-z]+)?:\s*[^0n;\s]/);
      expect(r, sel).not.toMatch(/box-shadow:\s*[^n;\s]/);
      expect(r, sel).not.toMatch(/outline:\s*[^n;\s]/);
      expect(r, sel).not.toMatch(/background:\s*[^n;\s]/);
    }
    expect(rules('.kk-hero--showcase .kk-hero__vehicle picture')).toMatch(/mask-image:\s*linear-gradient/);
    expect(css).toMatch(/--kk-feather:\s*12%/);
    expect(css).not.toMatch(/kk-edge-blend/);
  });
  it('clips the hero (never a scroll container) so controls cannot shift its content', () => {
    expect(css).toMatch(/\.kk-hero\.kk-hero--showcase \{[^}]*overflow:\s*clip/);
  });
  it('keeps every carousel control at least 44px', () => {
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__ctl, \.kk-hero--showcase \.kk-hero__dot \{ width: 44px; height: 44px; \}/);
  });
});

describe('PremiumHero featured details (controlled content, never overlapping the photograph)', () => {
  it('has no background, border, radius or shadow on the details container and is not absolutely positioned over the photo', () => {
    const panel = rules('.kk-hero--showcase .kk-hero__panel');
    expect(panel).toMatch(/background:\s*none/);
    expect(panel).toMatch(/border:\s*0/);
    expect(panel).toMatch(/box-shadow:\s*none/);
    expect(panel).not.toMatch(/position:\s*absolute/);
  });
  it('has no scrim over the photograph', () => {
    expect(css).not.toMatch(/kk-hero__scrim/);
  });
  it('clamps long titles (2 lines) and dealer names (1 line) without altering stored values', () => {
    expect(rules('.kk-hero--showcase .kk-hero__panel-title')).toMatch(/-webkit-line-clamp:\s*2/);
    expect(rules('.kk-hero--showcase .kk-hero__panel-detail')).toMatch(/-webkit-line-clamp:\s*1/);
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

describe('PremiumHero tablet / desktop two-zone band', () => {
  it('places promo | details + photograph on tablet and desktop, with the photograph bleeding to the right edge', () => {
    // two zones: promo left; details + photograph + controls ONE composition on the right
    expect(css).toMatch(/grid-template-areas:\s*'\. stage' 'copy stage' 'trust stage' '\. stage' 'actions actions'/);
    expect(css).toMatch(/grid-template-areas:\s*'panel frame' 'ctl frame'/);
  });
  it('gives very wide photographs (buses, lorries) more of the band instead of shrinking them', () => {
    expect(css).toMatch(/data-photo-shape='wide'\] \.kk-hero__stage \{ grid-template-columns: minmax\(170px, 26fr\) minmax\(0, 74fr\)/);
  });
  it('has a tablet-specific rule set, not just a scaled desktop', () => {
    expect(css).toMatch(/@media \(min-width: 768px\) and \(max-width: 899\.98px\)/);
  });
});

describe('PremiumHero promotional fallback', () => {
  it('sits on the hero gradient itself: no contrasting panel, no tall empty frame', () => {
    const promo = rules('.kk-hero--showcase .kk-hero__promo');
    expect(promo).toMatch(/background:\s*none/);
    expect(promo).not.toMatch(/gradient/);
    expect(css).toMatch(/\.kk-hero__frame:has\(\.kk-hero__promo\) \{ grid-area: auto; grid-column: 1 \/ -1;/);
  });
  it('reserves the tallest photograph height seen so rotation never shifts the page', () => {
    const src = readFileSync(resolve(__dirname, '../../components/home/PremiumHero.tsx'), 'utf8');
    expect(src).toMatch(/minHeight: reserve\.h/);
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
