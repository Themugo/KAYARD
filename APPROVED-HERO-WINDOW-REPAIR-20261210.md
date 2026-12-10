# KAYARD KE — Approved hero window repair
Date: 2026-12-10

## Approved composition implemented
- Restored a fixed rectangular vehicle viewport in the right-hand hero partition.
- Made the window boundary intentionally subtle: a low-contrast teal outline, rounded rectangular clipping and restrained inner shading.
- The photo is sized within the fixed viewport and uses `object-fit: contain`, preserving the complete source photograph and its original surroundings without crop or distortion.
- Added a shallow four-edge alpha fade to the photograph so its perimeter blends into the window/hero background while the central vehicle remains sharp.
- Kept previous/next, dots, pause control, selected vehicle data and details pairing in the existing PremiumHero component.
- Kept the vehicle information rail as a separate sibling grid row below the window; adjusted its inset to align near the window's left edge as in the approved reference.
- Increased only the right-side viewport and rail dimensions. Left copy/trust layout rules were not edited.

## Source files changed
- `src/components/home/PremiumHero.tsx` (removes obsolete per-image canvas edge sampling; retains source-shape diagnostics only)\n- `src/components/home/premium-hero-showcase.css`
- `package.json` (adds a focused validation command)
- `scripts/validate-approved-hero-window.mjs` (new source-level regression check)

## Important technical note
The photo's full image remains proportionally contained. For portrait or unusually narrow photographs, unused horizontal or vertical viewport space is intentional; the photo is not cropped to fill the rectangle. The mask is a shallow CSS edge fade, not semantic vehicle segmentation.

## Verification status
A source-level validator is included as `npm run validate:approved-hero-window`. This package was prepared from the supplied full project archive. TypeScript, full Vitest suite, production build and live browser screenshot comparison must be run in the user's local environment with the repository's supported Node version and installed dependencies. No claim is made that those environment-dependent checks passed here.

## Scope protection
The left hero partition, marketplace API/data, admin selection, backend, database, listing links and carousel ownership are not intentionally changed. No deployment or Git operation was performed.
