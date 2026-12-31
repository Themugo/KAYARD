# Mobile catalogue square previews — correction of #390

Baseline: `9b6861b7082a6441ecd0d44a9bc97bc81487cc9d`. The approved reference concerns composition and information density, not a third-party skin. Keep KAYARD's existing brand, card surface, typography and functional controls.

## Findings

The fixed 3:2 contain frame in #390 left large empty bands on extreme vertical and panoramic dealer photos. The phone article inherited a 100% height and the old list's layout constraints. Details and full-width actions occupied oversized rows, especially on sparse listings.

## Change

Only the public phone list below 768 CSS px: square image (approximately 40–42% of row), cover at centre, no padding, top alignment, natural-height detail flow, price first, existing metadata, verified status, actual seller when supplied and a full-photo details target, interactive model title and compact contact icon integrated with the seller row rather than a separate action bar. No arbitrary cropping of the source asset, new images in production, image duplication, distortion, backend, hero, navigation, desktop, tablet or detail page changes. The full original remains accessible via the existing Details action. A square thumbnail necessarily crops some source edges at extreme ratios; this tradeoff is explicitly approved for previews.

## Verification

The browser workflow runs the current exact baseline and candidate with identical fixtures, including sparse listings, a 416×900 portrait and a 1400×646 wide dealer-photo geometry fixture. Checks validate square coverage, zero padding, no text/metadata overflow, compact natural-height rows, touch targets and unchanged non-phone surfaces. Real live dealer photos still merit post-deployment checking because subject placement varies.
