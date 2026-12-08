import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(__dirname, '../../components/home/premium-hero-showcase.css'), 'utf8');
const component = readFileSync(resolve(__dirname, '../../components/home/PremiumHero.tsx'), 'utf8');

function rule(selector: string): string {
  const at = css.indexOf(selector + ' {');
  expect(at, `missing ${selector}`).toBeGreaterThanOrEqual(0);
  const end = css.indexOf('}', at);
  return css.slice(at, end + 1);
}

describe('PremiumHero responsive composition', () => {
  it('uses a content-driven phone stack with the photo followed by its details and actions', () => {
    expect(css).toMatch(/grid-template-areas:\s*'copy' 'trust' 'stage' 'actions'/);
    expect(rule('.kk-hero--showcase .kk-hero__stage')).toMatch(/grid-template-areas:\s*'frame' 'panel'/);
    expect(rule('.kk-hero--showcase .kk-hero__inner')).toMatch(/height:\s*auto/);
  });
  it('keeps the promotional message and trust indicators on the left, with the complete vehicle presentation on the right for tablet and desktop', () => {
    expect(css).toMatch(/grid-template-areas:\s*'copy stage' 'trust stage' 'actions actions'/);
    expect(css).toMatch(/@media \(min-width: 600px\)/);
    expect(css).toMatch(/@media \(min-width: 768px\)/);
  });
  it('places the vehicle details rail directly beneath the photograph, not beside or over it', () => {
    expect(rule('.kk-hero--showcase .kk-hero__stage')).toMatch(/grid-template-areas:\s*'frame' 'panel'/);
    expect(rule('.kk-hero--showcase .kk-hero__panel')).toMatch(/grid-area:\s*panel/);
    expect(rule('.kk-hero--showcase .kk-hero__panel')).not.toMatch(/position:\s*absolute/);
  });
  it('shows the complete original photo without crop, mask, filter, transform, frame, or photo-card styling', () => {
    const image = rule('.kk-hero--showcase .kk-hero__img');
    expect(image).toMatch(/object-fit:\s*contain/);
    expect(image).toMatch(/mask-image:\s*none/);
    expect(image).toMatch(/filter:\s*none/);
    expect(image).toMatch(/transform:\s*none/);
    expect(image).not.toMatch(/object-fit:\s*cover/);
    const frame = rule('.kk-hero--showcase .kk-hero__frame');
    expect(frame).toMatch(/background:\s*none/);
    expect(frame).toMatch(/border:\s*0/);
    expect(frame).toMatch(/box-shadow:\s*none/);
    expect(css).not.toMatch(/mask-image:\s*linear-gradient/);
  });
  it('keeps carousel arrows attached to the image and pagination below the details rail', () => {
    expect(rule('.kk-hero--showcase .kk-hero__controls')).toMatch(/position:\s*absolute/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__ctl:first-child[^}]*top:\s*calc\(var\(--kk-photo-h\) \/ 2 - 20px\)/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__dots[^}]*bottom:\s*0/);
  });
  it('hides the larger trust row on narrow phones and restores it on wider screens', () => {
    expect(rule('.kk-hero--showcase .kk-hero__trust')).toMatch(/display:\s*none/);
    expect(css).toMatch(/@media \(min-width: 600px\)[\s\S]*?\.kk-hero--showcase \.kk-hero__trust \{ display: flex/);
  });
  it('keeps quick actions as the same four-column rail from tablet upwards', () => {
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__shortcuts \{ grid-template-columns: repeat\(4,minmax\(0,1fr\)\)/);
  });
  it('keeps source-image metadata out of hero sizing decisions', () => {
    expect(component).not.toMatch(/naturalWidth|naturalHeight|data-photo-shape|--kk-ratio/);
    expect(css).toMatch(/object-fit: contain/);
  });
});

describe('PremiumHero final visual hierarchy polish', () => {
  it('keeps the stacked layout through narrow tablet widths and starts the two-zone split only at 720px', () => {
    expect(css).toMatch(/@media \(min-width: 600px\) and \(max-width: 719\.98px\)[\s\S]*?grid-template-areas: 'copy' 'trust' 'stage' 'actions'/);
    expect(css).toMatch(/@media \(min-width: 720px\)[\s\S]*?grid-template-columns: minmax\(0, 35fr\) minmax\(0, 65fr\)/);
  });
  it('gives long vehicle titles room for two lines without forcing the details rail to overflow', () => {
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__panel-title\s*\{[^}]*-webkit-line-clamp:\s*2/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__panel\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\) auto auto/);
  });
  it('keeps the original photo uncropped and scales the hero rhythm with viewport size', () => {
    expect(css).toMatch(/object-fit:\s*contain\s*!important/);
    expect(css).toMatch(/--kk-photo-h:\s*clamp\(310px, 22vw, 350px\)/);
    expect(css).toMatch(/@media \(max-width: 374\.98px\)/);
  });
});

describe('PremiumHero option-2 final refinement', () => {
  it('keeps portrait tablet widths stacked and reserves the split composition for wide tablet and desktop', () => {
    expect(css).toMatch(/@media \(min-width: 720px\) and \(max-width: 899\.98px\)[\s\S]*?grid-template-areas: 'copy' 'trust' 'stage' 'actions'/);
    expect(css).toMatch(/@media \(min-width: 900px\)[\s\S]*?grid-template-areas: 'copy stage' 'trust stage' 'actions actions'/);
  });
  it('uses one fixed responsive frame for landscape, portrait and standard source images', () => {
    expect(css).not.toMatch(/data-photo-shape/);
    expect(css).toMatch(/grid-template-rows: var\(--kk-photo-h\) auto/);
    expect(css).toMatch(/max-height: var\(--kk-photo-h\)/);
    expect(css).toMatch(/object-fit: contain !important/);
    expect(component).not.toMatch(/naturalWidth|naturalHeight|data-photo-shape/);
  });
  it('keeps the listing information as a compact rail below the photograph, not a second image card', () => {
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__panel\s*\{[\s\S]*?grid-template-columns: minmax\(0, 1fr\) auto auto/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__panel\s*\{[\s\S]*?box-shadow: none/);
    expect(component).toMatch(/grid-area: panel|kk-hero__panel/);
    expect(component).not.toMatch(/featured.*image.*card/i);
  });
  it('does not couple visual refinements to featured campaign administration or slide ownership', () => {
    expect(component).toMatch(/never fetches anything and never decides which vehicle is shown/);
    expect(component).toMatch(/onPrev: \(\) => void/);
    expect(component).toMatch(/onNext: \(\) => void/);
    expect(component).toMatch(/onGo: \(index: number\) => void/);
    expect(component).toMatch(/onTogglePause: \(\) => void/);
  });
});


describe('Approved compact feathered hero refinement (2026-12-08)', () => {
  it('caps the desktop photo stage so the hero does not dominate the first viewport', () => {
    expect(css).toMatch(/@media \(min-width: 900px\)[\s\S]*?--kk-photo-h:\s*clamp\(224px, 19vw, 276px\)/);
    expect(css).toMatch(/@media \(min-width: 1440px\)[\s\S]*?--kk-photo-h:\s*286px/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__inner\s*\{[\s\S]*?padding-bottom:\s*10px/);
  });
  it('reserves a bounded image frame before loading and prevents intrinsic image sizing from expanding it', () => {
    const frame = css.slice(css.lastIndexOf('.kk-hero--showcase .kk-hero__frame {'));
    const stage = css.slice(css.lastIndexOf('.kk-hero--showcase .kk-hero__stage {'));
    expect(frame).toMatch(/height:\s*var\(--kk-photo-h\)/);
    expect(frame).toMatch(/max-height:\s*var\(--kk-photo-h\)/);
    expect(frame).toMatch(/overflow:\s*hidden/);
    expect(stage).toMatch(/min-height:\s*0/);
    expect(stage).toMatch(/grid-template-rows:\s*var\(--kk-photo-h\) auto/);
    expect(css).not.toMatch(/data-photo-shape/);
  });
  it('keeps the image complete and untouched while feathering only a narrow frame-edge layer', () => {
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__frame::after\s*\{[\s\S]*?width:\s*clamp\(18px, 4\.5%, 54px\)/);
    expect(css).toMatch(/\.kk-hero--showcase \.kk-hero__frame::after\s*\{[\s\S]*?pointer-events:\s*none/);
    const lastImageRule = css.slice(css.lastIndexOf('.kk-hero--showcase .kk-hero__img {'));
    expect(lastImageRule).toMatch(/object-fit:\s*contain\s*!important/);
    expect(lastImageRule).toMatch(/filter:\s*none\s*!important/);
    expect(lastImageRule).toMatch(/mask-image:\s*none\s*!important/);
    expect(lastImageRule).toMatch(/transform:\s*none\s*!important/);
  });
  it('removes the boxed featured-vehicle card treatment and keeps details in a slim caption rail below the photo', () => {
    const finalPanel = css.slice(css.lastIndexOf('.kk-hero--showcase .kk-hero__panel {'));
    expect(finalPanel).toMatch(/border:\s*0/);
    expect(finalPanel).toMatch(/border-top:\s*1px solid/);
    expect(finalPanel).toMatch(/background:\s*transparent/);
    expect(finalPanel).toMatch(/box-shadow:\s*none/);
    expect(finalPanel).toMatch(/backdrop-filter:\s*none/);
    expect(css).toMatch(/grid-template-areas:\s*'frame' 'panel'/);
  });
  it('keeps phone layouts compact with two-by-two marketplace shortcuts', () => {
    expect(css).toMatch(/@media \(max-width: 599\.98px\)[\s\S]*?grid-template-columns:\s*repeat\(2, minmax\(0,1fr\)\)/);
    expect(css).toMatch(/@media \(max-width: 599\.98px\)[\s\S]*?--kk-photo-h:\s*clamp\(158px, 47vw, 202px\)/);
  });
  it('retains marketplace ownership of featured selection, carousel controls and administration', () => {
    expect(component).toMatch(/never fetches anything and never decides which vehicle is shown/);
    expect(component).toMatch(/onPrev: \(\) => void/);
    expect(component).toMatch(/onNext: \(\) => void/);
    expect(component).toMatch(/onGo: \(index: number\) => void/);
    expect(component).toMatch(/onTogglePause: \(\) => void/);
  });
});
