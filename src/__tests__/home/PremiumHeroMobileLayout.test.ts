import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const home = resolve(__dirname, '../../components/home');
const css = readFileSync(resolve(home, 'premium-hero-showcase.css'), 'utf8');
const component = readFileSync(resolve(home, 'PremiumHero.tsx'), 'utf8');
const marketplace = readFileSync(resolve(__dirname, '../../features/VehicleMarketplace/components/VehicleMarketplace.tsx'), 'utf8');
describe('PremiumHero responsive composition', () => {
  it('uses the existing 456px height and coordinated 40/60 desktop split', () => {
    expect(css).toContain('--kk-vpcs-hero-height: 456px');
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__inner\s*\{[^}]*grid-template-columns:\s*minmax\(0, 40%\) minmax\(0, 60%\)[^}]*height:\s*var\(--kk-vpcs-hero-height\)/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__stage\s*\{[^}]*grid-column:\s*2;[^}]*grid-row:\s*1 \/ 3[^}]*height:\s*var\(--kk-vpcs-hero-height\)/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__frame\s*\{[^}]*position:\s*absolute;[^}]*inset:\s*0;[^}]*height:\s*100%[^}]*contain:\s*layout paint size[^}]*border:\s*0;[^}]*border-radius:\s*0/);
  });

  it('fills the stage without stretching; protects unusual photo proportions with a same-source decorative fill', () => {
    expect(css).toMatch(/\.kk-hero__img--photo\s*\{[^}]*object-fit:\s*cover/);
    expect(css).toMatch(/\.kk-hero__img--cutout\s*\{[^}]*object-fit:\s*contain/);
    expect(css).toMatch(/\[data-image-fit="contain"\][^}]*\.kk-hero__img--photo\s*\{[^}]*object-fit:\s*contain/);
    expect(css).toMatch(/\[data-image-fit="contain"\][^}]*\.kk-hero__photo-backdrop\s*\{[^}]*background-image:\s*var\(--kk-photo-desktop\)/);
    expect(css).toMatch(/@media \(max-width: 1023\.98px\)[\s\S]*?background-image:\s*var\(--kk-photo-mobile\)/);
    expect(component).toContain('cssUrl(v.mobileSrc || v.imageSrc)');
    expect(component).toContain("applyHeroPhotoFit(image, pane, 'complete')");
    expect(readFileSync(resolve(home, 'heroPhotoFit.ts'), 'utf8')).toContain('cropFraction > HERO_MAX_CROP_FRACTION');
    expect(component).not.toContain('getImageData(');
    expect(css).not.toMatch(/data-photo-shape|--kk-photo-fit|--kk-ratio|naturalWidth|naturalHeight/);
  });

  it('uses a card-free caption overlay with a separate scrim and an actionable listing button', () => {
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__panel\s*\{[^}]*position:\s*absolute[^}]*pointer-events:\s*none/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__panel-cta\s*\{[^}]*min-height:\s*44px[^}]*pointer-events:\s*auto/);
    expect(css).toMatch(/\.kk-hero__panel-title\s*\{[^}]*text-overflow:\s*ellipsis/);
    expect(css).toMatch(/\.kk-hero__panel-detail\s*\{[^}]*white-space:\s*nowrap/);
    expect(css).toMatch(/data-show-info="true"[^}]*\.kk-hero__frame::after\s*\{[^}]*linear-gradient/);
    expect(component).toContain('onClick={p.onVehicleSelect}');
  });

  it('uses an optimized promotional background only on the genuine empty state, with independent loading and error states', () => {
    expect(css).toContain("url('/hero/kayard-dealer-spotlight.webp')");
    expect(existsSync(resolve(home, '../../../public/hero/kayard-dealer-spotlight.webp'))).toBe(true);
    expect(component).toContain('state === "empty" && showcase');
    expect(component).toContain('Your next spotlight');
    expect(component).toContain('Loading featured vehicles');
    expect(component).toContain('FEATURED VEHICLES TEMPORARILY UNAVAILABLE');
    expect(component).toContain('onClick={p.onRequestFeaturing}');
    const bg = css.match(/\.kk-hero--showcase \.kk-hero__bg\s*\{[^}]*\}/)?.[0] ?? '';
    expect(bg).toContain('linear-gradient');
    expect(bg).not.toContain('url(');
  });

  it('retains prior phone and tablet stage budgets and does not add height to the mobile copy', () => {
    expect(css).toMatch(/@media \(max-width: 899\.98px\)[\s\S]*?--kk-vpcs-frame-height:\s*210px;\s*--kk-vpcs-rail-height:\s*58px;\s*--kk-vpcs-control-space:\s*22px/);
    expect(css).toMatch(/@media \(max-width: 599\.98px\)[\s\S]*?--kk-vpcs-frame-height:\s*clamp\(158px, 43vw, 202px\);\s*--kk-vpcs-rail-height:\s*66px;\s*--kk-vpcs-control-space:\s*20px/);
    expect(css).toContain('height: calc(var(--kk-vpcs-frame-height) + var(--kk-vpcs-rail-height) + var(--kk-vpcs-control-space))');
    expect(css).toContain("grid-template-areas: 'copy' 'trust' 'stage' 'actions'");
    expect(css).toMatch(/@media \(max-width: 899\.98px\)[\s\S]*?\.kk-hero__ctas\s*\{\s*display:\s*none/);
    expect(css).not.toMatch(/\.kk-hero__trust\s*\{\s*display:\s*none/);
  });

  it('keeps all four shortcuts in a shorter desktop strip and two-column mobile grid', () => {
    expect(css).toContain('--kk-vpcs-card-height: 62px');
    expect(css).toContain('--kk-vpcs-card-height: 52px');
    expect(css).toMatch(/\.kk-hero__shortcuts\s*\{[^}]*grid-template-columns:\s*repeat\(4, minmax\(0, 1fr\)\)/);
    expect(css).toMatch(/@media \(max-width: 899\.98px\)[\s\S]*?grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
    for (const label of ['Find a Car', 'Sell a Car', 'Auctions', 'Verified']) expect(marketplace).toContain("label: '" + label + "'");
  });

  it('retains 44px carousel targets in the stage with scrollable dots and reduced-motion support', () => {
    expect(css).toMatch(/\.kk-hero__ctl\s*\{[^}]*width:\s*44px;\s*height:\s*44px/);
    expect(css).toMatch(/\.kk-hero__dots\s*\{[^}]*max-width:[^}]*overflow-x:\s*auto/);
    expect(component).toContain('onClick={p.onPrev}');
    expect(component).toContain('onClick={p.onNext}');
    expect(css).toContain('prefers-reduced-motion: no-preference');
  });

  it('keeps the market-selected listing, admin presentation, and carousel as the only data source', () => {
    expect(component).toContain('never fetches anything and never decides which vehicle is shown');
    expect(marketplace).toContain('heroLeftVehicle');
    expect(marketplace).toContain('heroPresentation');
    expect(marketplace).toContain('onNext={() => changeHeroPair(heroPairIndex + 1)}');
    expect(marketplace).toMatch(/isPhoto:\s*!showcase/);
    expect(marketplace).toContain("setFeaturedFeedStatus('error')");
    expect(marketplace).toContain("setCampaignVehicles([]); setCampaignFeedStatus('error')");
    expect(marketplace).toContain('...campaignVehicles, ...selected, ...featuredVehicles');
    expect(marketplace).toContain('matchingFeaturedIds.has(v.id)');
    expect(marketplace).not.toContain('<FeaturedVehicleRail');
    expect(marketplace).toContain('presentationState={heroPresentationState}');
  });

  it('uses a distinct side-by-side tablet composition without changing the desktop height contract', () => {
    expect(css).toMatch(/@media \(min-width: 600px\) and \(max-width: 899\.98px\)[\s\S]*?--kk-vpcs-hero-height:\s*420px/);
    expect(css).toMatch(/@media \(min-width: 600px\) and \(max-width: 899\.98px\)[\s\S]*?grid-template-columns:\s*minmax\(0, 42%\) minmax\(0, 58%\)/);
    expect(css).toContain("grid-template-areas: 'copy' 'trust' 'stage' 'actions'");
    expect(css).toContain('--kk-vpcs-hero-height: 456px');
  });

  it('uses each active real listing image as its own soft ambient backdrop', () => {
    expect(css).toMatch(/\.kk-hero__photo-backdrop\s*\{[^}]*display:\s*block/);
    expect(css).toMatch(/\.kk-hero__img--photo\s*\{[^}]*object-fit:\s*contain/);
    expect(component).toContain('"--kk-photo-desktop": cssUrl(v.imageSrc)');
    expect(component).toContain('"--kk-photo-mobile": cssUrl(v.mobileSrc || v.imageSrc)');
  });

  it('retains intrinsic dimensions and eager loading to avoid stage shifts', () => {
    expect(component).toMatch(/width=\{1200\}/);
    expect(component).toMatch(/height=\{720\}/);
    expect(component).toMatch(/loading="eager"/);
    expect(component).toMatch(/fetchPriority="high"/);
  });
});
