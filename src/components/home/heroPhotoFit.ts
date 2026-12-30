/**
 * Fit a real photograph inside its existing pane. Cover is geometrically
 * possible for any ratio, but the missing source area grows with the mismatch.
 * Never remove more than 22% of the source merely to fill the rectangle.
 * This is a geometric guard, not vehicle/subject detection.
 */
export const HERO_MAX_CROP_FRACTION = 0.22;

export function getHeroPhotoFit(
  sourceWidth: number, sourceHeight: number, paneWidth: number, paneHeight: number,
): { fit: 'cover' | 'contain'; position: string; cropFraction: number } {
  if (![sourceWidth, sourceHeight, paneWidth, paneHeight].every(n => Number.isFinite(n) && n > 0)) {
    return { fit: 'contain', position: '50% 50%', cropFraction: 0 };
  }
  const sourceRatio = sourceWidth / sourceHeight;
  const paneRatio = paneWidth / paneHeight;
  const retained = Math.min(sourceRatio / paneRatio, paneRatio / sourceRatio);
  const cropFraction = 1 - retained;
  if (cropFraction > HERO_MAX_CROP_FRACTION + 1e-8) {
    return { fit: 'contain', position: '50% 50%', cropFraction };
  }
  // With vertical trimming, retain a little more of the lower scene (wheels
  // and bumpers). With horizontal trimming, protect both ends equally.
  // Never apply a single off-centre crop to all source aspect ratios.
  return { fit: 'cover', position: sourceRatio < paneRatio ? '50% 56%' : '50% 50%', cropFraction };
}

/** Re-evaluate the exact replaced-element box at each responsive size. */
export function applyHeroPhotoFit(image: HTMLImageElement, pane: HTMLElement = image) {
  if (!image.naturalWidth || !image.naturalHeight || !pane.clientWidth || !pane.clientHeight) return;
  const result = getHeroPhotoFit(image.naturalWidth, image.naturalHeight, pane.clientWidth, pane.clientHeight);
  image.dataset.heroPhotoFit = result.fit;
  image.style.setProperty('--hero-photo-focus', result.position);
  return result;
}
