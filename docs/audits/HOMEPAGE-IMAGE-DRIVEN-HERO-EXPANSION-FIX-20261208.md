# KAYARD KE — Homepage Image-Driven Hero Expansion Fix

**Date:** 2026-12-08  
**Source:** `KAYARD-KE-APPROVED-COMPACT-FEATHERED-HOMEPAGE-20261208.zip`

## Root cause

`PremiumHero.tsx` measured each loaded image's `naturalWidth / naturalHeight`, stored that ratio in React state, and exposed the resulting `data-photo-shape` attribute on the hero. `premium-hero-showcase.css` then used image-shape selectors to change `--kk-photo-h`. In particular, portrait images increased the photo stage height at tablet and desktop breakpoints (up to 370px). Thus, the loaded image changed the hero's reserved dimensions after initial render.

## Changes

1. Removed image natural-dimension measurement, ratio state, `data-photo-shape`, and ratio-derived inline styling from `PremiumHero.tsx`.
2. Removed all CSS rules that changed the photo stage height according to the loaded image's aspect ratio.
3. Made the responsive `--kk-photo-h` breakpoints the only photo-frame sizing authority.
4. Explicitly bounded the stage, frame, vehicle button, picture and image with zero minimum dimensions and frame-relative maximum dimensions.
5. Set the frame to `overflow: hidden` and the image to `object-fit: contain`, preserving the complete source image without crop, stretch, mask, filter or transform.
6. Retained the original intrinsic width/height hints on the image so the browser can reserve an initial ratio, while the fixed frame and CSS sizing prevent those hints from controlling hero layout.
7. Updated responsive-layout and component regression tests to cover the absence of image-driven sizing and simulated landscape/portrait load events.

## Files changed

- `src/components/home/PremiumHero.tsx`
- `src/components/home/premium-hero-showcase.css`
- `src/__tests__/home/PremiumHeroMobileLayout.test.ts`
- `src/__tests__/components/PremiumHero.test.tsx`
- `docs/audits/HOMEPAGE-IMAGE-DRIVEN-HERO-EXPANSION-FIX-20261208.md`

## Verification results

### Passed

- Static source invariants: **9/9**
- `node scripts/validate-homepage-compact-layout.mjs`: **10/10 passed**
- `node scripts/validate-stage35-home-hero-pair.mjs`: **12/12 passed**
- `node scripts/validate-homepage-responsive-polish-20261114.mjs`: **9/9 passed**

### Blocked by execution environment

- Repository requires Node.js `>=22.22.2`; available runtime was `v22.16.0`.
- `npm ci` rejected the engine requirement. A retry with engine enforcement disabled stalled before dependencies were installed.
- Targeted Vitest run could not start: `vitest: not found`.
- Production build could not start: `vite: not found`.
- Typecheck could not complete because installed type definitions were unavailable in the incomplete dependency tree.
- Browser-level image-load/viewport testing was not run because project dependencies and the Vite dev server could not be installed/launched in this environment.

No claim is made that Vitest, TypeScript typecheck, production build, or browser-level verification passed.

## Scope and safety

This is a presentation-only correction. No APIs, database schemas, vehicle records, featured-vehicle selection, admin campaign controls, routes, or business logic were changed. No Git commit, push, or merge was performed.

## Acceptance status

The image-to-layout feedback loop has been removed from the source, and the available static validators pass. Full runtime acceptance remains pending execution under the repository's required Node version with dependencies installed, followed by browser verification across desktop, tablet and mobile viewports and image loading/failure/replacement states.
