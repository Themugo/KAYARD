import { describe, expect, it } from 'vitest';
import { getHeroPhotoFit, applyHeroPhotoFit } from '../../components/home/heroPhotoFit';

describe('hero photo fitting (fixed pane)', () => {
  it.each([
    [1600, 900, 640, 360, 'cover'],
    [1600, 900, 720, 360, 'cover'],
    [1600, 900, 540, 360, 'cover'],
    [1200, 1200, 640, 360, 'contain'],
    [600, 1200, 640, 360, 'contain'],
    [2400, 600, 640, 360, 'contain'],
    [1200, 1200, 440, 360, 'cover'],
    [3000, 1000, 960, 360, 'cover'],
    [2400, 900, 420, 360, 'contain'],
  ] as const)('fits %i × %i into %i × %i with %s', (sw, sh, pw, ph, fit) => {
    expect(getHeroPhotoFit(sw, sh, pw, ph).fit).toBe(fit);
  });
  it.each([
    [1600, 900, 1872, 900, 'contain'], // previous 17% expansion
    [1200, 900, 640, 360, 'contain'],
    [900, 1600, 640, 360, 'contain'],
    [1200, 1200, 640, 360, 'contain'],
    [2400, 900, 800, 360, 'contain'],
    [1600, 900, 640, 360, 'cover'],
  ] as const)('marketplace retains the complete %i × %i photograph in %i × %i', (sw, sh, pw, ph, fit) => {
    const result = getHeroPhotoFit(sw, sh, pw, ph, 'complete');
    expect(result.fit).toBe(fit);
    expect(result.position).toBe('50% 50%');
  });
  it('only biases vertical cropping toward the wheels', () => {
    expect(getHeroPhotoFit(1600, 900, 720, 360).position).toBe('50% 56%');
    expect(getHeroPhotoFit(1600, 900, 540, 360).position).toBe('50% 50%');
    expect(getHeroPhotoFit(600, 1200, 640, 360).position).toBe('50% 50%');
  });
  it('does not fit or resize unloaded or unmeasurable images', () => {
    expect(getHeroPhotoFit(0, 900, 640, 360).fit).toBe('contain');
    const image = document.createElement('img');
    expect(applyHeroPhotoFit(image)).toBeUndefined();
    expect(image.getAttribute('style')).toBeNull();
  });
  it('measures the provided photo pane and never changes image dimensions or source', () => {
    const image = document.createElement('img');
    const pane = document.createElement('div');
    image.src = '/hero/original.jpg'; image.alt = 'Vehicle photo';
    Object.defineProperties(image, { naturalWidth: { value: 1600 }, naturalHeight: { value: 900 } });
    Object.defineProperties(pane, { clientWidth: { value: 640 }, clientHeight: { value: 360 } });
    expect(applyHeroPhotoFit(image, pane)?.fit).toBe('cover');
    expect(image.dataset.heroPhotoFit).toBe('cover');
    expect(image.style.width).toBe('');
    expect(image.style.height).toBe('');
    expect(image.alt).toBe('Vehicle photo');
    expect(image.getAttribute('src')).toBe('/hero/original.jpg');
  });
});
