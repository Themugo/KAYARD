import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const home = resolve(__dirname, '../../components/home');
const css = readFileSync(resolve(home, 'premium-hero-showcase.css'), 'utf8');
const component = readFileSync(resolve(home, 'PremiumHero.tsx'), 'utf8');
const marketplace = readFileSync(resolve(__dirname, '../../features/VehicleMarketplace/components/VehicleMarketplace.tsx'), 'utf8');
const background = resolve(__dirname, '../../../public/hero/kayard-estate-environment-20261208.png');

describe('PremiumHero responsive composition', () => {
  it('uses one fixed compact desktop stage and the approved 286px image cap', () => {
    expect(css).toContain('--kk-vpcs-hero-height: 424px');
    expect(css).toContain('--kk-vpcs-frame-height: 286px');
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__frame\s*\{[^}]*height:\s*var\(--kk-vpcs-frame-height\)/);
    expect(css).not.toMatch(/data-source-shape|data-photo-shape|naturalWidth|naturalHeight/);
  });

  it('fits every source image proportionally inside its reserved stage', () => {
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__img\s*\{[^}]*object-fit:\s*contain/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__img\s*\{[^}]*max-width:\s*100%/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__img\s*\{[^}]*max-height:\s*100%/);
    expect(css).not.toMatch(/\.kk-hero--showcase \.kk-hero__img\s*\{[^}]*object-fit:\s*cover/);
  });

  it('feathers the photo boundary on each edge without masking the cutout variant', () => {
    const photoRule = css.slice(css.indexOf('.kk-hero--showcase .kk-hero__img--photo {'));
    expect(photoRule).toMatch(/-webkit-mask-image:\s*[\s\S]*?linear-gradient\(90deg/);
    expect(photoRule).toMatch(/mask-image:\s*[\s\S]*?linear-gradient\(180deg/);
    expect(photoRule).toMatch(/mask-composite:\s*intersect/);
    expect(css).toMatch(/\[data-image-kind='cutout'\][\s\S]*?mask-image:\s*none/);
    expect(css).not.toMatch(/\.kk-hero--showcase \.kk-hero__img--photo\s*\{[^}]*mask-image:\s*none\s*!important/);
  });

  it('keeps the photo stage transparent and removes the frame, card and rectangular shadow', () => {
    const frame = css.match(/\.kk-hero--showcase \.kk-hero__frame\s*\{[^}]*\}/)?.[0] ?? '';
    expect(frame).toMatch(/background:\s*transparent/);
    expect(frame).toMatch(/border:\s*0/);
    expect(frame).toMatch(/box-shadow:\s*none/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__panel\s*\{[\s\S]*?background:\s*transparent/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__panel\s*\{[\s\S]*?box-shadow:\s*none/);
  });

  it('uses a separate car-free landscaped background asset', () => {
    expect(css).toContain('/hero/kayard-estate-environment-20261208.png');
    expect(css).not.toContain('kayard-red-mazda-cx5-landscaped-reference.png');
    expect(existsSync(background)).toBe(true);
  });

  it('has a non-rectangular fallback for browsers without CSS masks', () => {
    expect(css).toMatch(/@supports not[\s\S]*?\.kk-hero__img--photo[\s\S]*?clip-path:\s*inset/);
    expect(css).toMatch(/@supports not[\s\S]*?\[data-image-kind='photograph'\]::after/);
  });

  it('keeps the featured-information rail fixed and bounded below the image', () => {
    expect(css).toMatch(/--kk-vpcs-rail-height:\s*64px/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__panel\s*\{[^}]*height:\s*var\(--kk-vpcs-rail-height\)/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__panel-title[\s\S]*?text-overflow:\s*ellipsis/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__panel-detail[\s\S]*?white-space:\s*nowrap/);
  });

  it('anchors carousel arrows to the image and indicators below the information rail', () => {
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__ctl\s*\{[^}]*top:\s*calc\(var\(--kk-vpcs-frame-height\) \/ 2/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__dots\s*\{[^}]*bottom:\s*0/);
    expect(component).toContain('onClick={p.onPrev}');
    expect(component).toContain('onClick={p.onNext}');
  });

  it('uses four desktop actions and the same four actions in two columns on narrow screens', () => {
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__shortcuts\s*\{[^}]*grid-template-columns:\s*repeat\(4, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(/@media \(max-width: 599\.98px\)[\s\S]*?grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
    for (const label of ['Find a Car', 'Sell a Car', 'Auctions', 'Verified']) {
      expect(marketplace).toContain("label: '" + label + "'");
    }
  });

  it('overlaps the desktop cards across the hero-to-inventory boundary', () => {
    expect(css).toContain('--kk-vpcs-card-bottom: 61px');
    expect(css).toMatch(/\.kk-hero--showcase \+ \.kayad-home-category-strip\s*\{[\s\S]*?background:\s*var\(--kk-vpcs-mint\)/);
    expect(css).toMatch(/\.kk-hero--showcase \+ \.kayad-home-category-strip[\s\S]*?padding-top:\s*86px/);
  });

  it('keeps the phone stage between 158px and 202px and tablet stage at 210px', () => {
    expect(css).toMatch(/@media \(max-width: 599\.98px\)[\s\S]*?--kk-vpcs-frame-height:\s*clamp\(158px, 43vw, 202px\)/);
    expect(css).toMatch(/@media \(min-width: 600px\) and \(max-width: 899\.98px\)[\s\S]*?--kk-vpcs-frame-height:\s*210px/);
  });

  it('keeps the market-selected listing, admin presentation, and carousel as the only data source', () => {
    expect(component).toContain('never fetches anything and never decides which vehicle is shown');
    expect(marketplace).toContain('heroLeftVehicle');
    expect(marketplace).toContain('heroPresentation');
    expect(marketplace).toContain('changeHeroPair(heroPairIndex + 1)');
    expect(marketplace).toContain('onNext={() => changeHeroPair(heroPairIndex + 1)}');
    expect(marketplace).toMatch(/isPhoto:\s*!showcase/);
  });

  it('retains intrinsic dimensions and eager loading to avoid stage shifts', () => {
    expect(component).toMatch(/width=\{1200\}/);
    expect(component).toMatch(/height=\{720\}/);
    expect(component).toMatch(/loading="eager"/);
    expect(component).toMatch(/fetchPriority="high"/);
  });
});
