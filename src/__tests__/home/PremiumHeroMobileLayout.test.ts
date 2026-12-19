import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const home = resolve(__dirname, '../../components/home');
const css = readFileSync(resolve(home, 'premium-hero-showcase.css'), 'utf8');
const component = readFileSync(resolve(home, 'PremiumHero.tsx'), 'utf8');
const marketplace = readFileSync(resolve(__dirname, '../../features/VehicleMarketplace/components/VehicleMarketplace.tsx'), 'utf8');
describe('PremiumHero responsive composition', () => {
  it('uses one fixed desktop composition with distinct left and right content columns', () => {
    expect(css).toContain('--kk-vpcs-hero-height: 456px');
    expect(css).toContain('--kk-vpcs-frame-height: 318px'); // approved fixed rectangular window (20261210)
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__inner\s*\{[^}]*grid-template-columns:\s*minmax\(0, 47%\) minmax\(0, 53%\)/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__trust\s*\{[^}]*grid-column:\s*1;[^}]*grid-row:\s*2/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__stage\s*\{[^}]*grid-column:\s*2;[^}]*grid-row:\s*1 \/ 3/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__frame\s*\{[^}]*height:\s*var\(--kk-vpcs-frame-height\)/);
    expect(css).not.toMatch(/data-source-shape|data-photo-shape|naturalWidth|naturalHeight/);
  });

  it('fits every source image proportionally inside its reserved stage', () => {
    for (const kind of ['kk-hero__img--photo', 'kk-hero__img--cutout']) {
      const rule = css.match(new RegExp(`\\.kk-hero--showcase \\.${kind}\\s*\\{[^}]*\\}`))?.[0] ?? '';
      expect(rule).toMatch(/object-fit:\s*contain/);
      expect(rule).toMatch(/max-width:\s*100%/);
      expect(rule).toMatch(/max-height:\s*100%/);
      expect(rule).not.toMatch(/object-fit:\s*cover/);
    }
  });

  it('keeps the complete listing photograph intact and blends only its edge into the fixed window', () => {
    const photoRule = css.match(/\.kk-hero--showcase \.kk-hero__img--photo\s*\{[^}]*\}/)?.[0] ?? '';
    // Shallow four-edge alpha fade on the photograph only; the centre stays fully opaque and nothing is cropped.
    expect(photoRule).toMatch(/object-fit:\s*contain/);
    expect(photoRule).toMatch(/mask-image:\s*[\s\S]*linear-gradient\(90deg[\s\S]*linear-gradient\(180deg/);
    expect(photoRule).toMatch(/mask-composite:\s*intersect/);
    expect(photoRule).not.toMatch(/clip-path/);
    expect(css).toMatch(/\[data-image-kind='cutout'\] \.kk-hero__img\s*\{[^}]*mask-image:\s*none/);
    expect(component).toContain('className="kk-hero__photo-shell" data-image-kind=');
    // The approved design has no per-image canvas edge sampling and never resizes the window from the photo.
    expect(component).not.toContain('getImageData(');
    expect(component).not.toContain('--kk-photo-fit');
    expect(component).not.toContain('analyseEdge');
  });

  it('draws the approved subtle window boundary and keeps the information rail card-free', () => {
    const frame = css.match(/\.kk-hero--showcase \.kk-hero__frame\s*\{[^}]*\}/)?.[0] ?? '';
    expect(frame).toMatch(/border:\s*1px solid rgba\(18, 214, 203, \.22\)/); // low-contrast teal outline
    expect(frame).toMatch(/overflow:\s*hidden/);
    expect(frame).toMatch(/height:\s*var\(--kk-vpcs-frame-height\)/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__panel\s*\{[\s\S]*?background:\s*transparent/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__panel\s*\{[\s\S]*?box-shadow:\s*none/);
  });

  it('uses one continuous navy and teal gradient with no permanent landscape background', () => {
    const backgroundRule = css.match(/\.kk-hero--showcase \.kk-hero__bg\s*\{[^}]*\}/)?.[0] ?? '';
    expect(backgroundRule).toContain('radial-gradient');
    expect(backgroundRule).toContain('linear-gradient');
    expect(backgroundRule).not.toContain('url(');
    expect(css).not.toContain('kayard-red-mazda-cx5-landscaped-reference.png');
  });

  it('renders a bounded empty, loading and error board inside the same fixed presentation frame', () => {
    expect(component).toContain('NO FEATURED VEHICLE AT THE MOMENT');
    expect(component).toContain('Loading featured vehicles');
    expect(component).toContain('FEATURED VEHICLES TEMPORARILY UNAVAILABLE');
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__promo\s*\{[^}]*position:\s*absolute/);
    expect(css).toMatch(/@media \(max-width: 599\.98px\)[\s\S]*?\.kk-hero--showcase \.kk-hero__promo\s*\{[^}]*inset:\s*5px/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__state-action--primary[\s\S]*?background:\s*var\(--kk-vpcs-cyan\)/);
  });

  it('keeps the featured-information rail fixed and bounded below the image', () => {
    expect(css).toMatch(/--kk-vpcs-rail-height:\s*72px/);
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
    expect(css).toMatch(/\.kk-hero--showcase \+ \.kayard-home-category-strip\s*\{[\s\S]*?background:\s*var\(--kk-vpcs-mint\)/);
    expect(css).toMatch(/\.kk-hero--showcase \+ \.kayard-home-category-strip[\s\S]*?padding-top:\s*86px/);
  });

  it('keeps the phone stage between 158px and 202px and tablet stage at 210px', () => {
    expect(css).toMatch(/@media \(max-width: 599\.98px\)[\s\S]*?--kk-vpcs-frame-height:\s*clamp\(158px, 43vw, 202px\)/);
    expect(css).toMatch(/@media \(min-width: 600px\) and \(max-width: 899\.98px\)[\s\S]*?--kk-vpcs-frame-height:\s*210px/);
    expect(css).toMatch(/@media \(max-width: 599\.98px\)[\s\S]*?grid-template-areas: 'copy' 'trust' 'stage' 'actions'/);
    expect(css).toMatch(/@media \(max-width: 599\.98px\)[\s\S]*?\.kk-hero--showcase \.kk-hero__trust\s*\{[^}]*display:\s*flex/);
    expect(css).not.toMatch(/\.kk-hero--showcase \.kk-hero__trust\s*\{\s*display:\s*none/);
  });

  it('keeps the market-selected listing, admin presentation, and carousel as the only data source', () => {
    expect(component).toContain('never fetches anything and never decides which vehicle is shown');
    expect(marketplace).toContain('heroLeftVehicle');
    expect(marketplace).toContain('heroPresentation');
    expect(marketplace).toContain('changeHeroPair(heroPairIndex + 1)');
    expect(marketplace).toContain('onNext={() => changeHeroPair(heroPairIndex + 1)}');
    expect(marketplace).toMatch(/isPhoto:\s*!showcase/);
    expect(marketplace).toContain("setFeaturedFeedStatus('error')");
    expect(marketplace).toContain("setCampaignFeedStatus((status) => status === 'loading' ? 'error' : status)");
    expect(marketplace).toContain('presentationState={heroPresentationState}');
  });

  it('retains intrinsic dimensions and eager loading to avoid stage shifts', () => {
    expect(component).toMatch(/width=\{1200\}/);
    expect(component).toMatch(/height=\{720\}/);
    expect(component).toMatch(/loading="eager"/);
    expect(component).toMatch(/fetchPriority="high"/);
  });
});
