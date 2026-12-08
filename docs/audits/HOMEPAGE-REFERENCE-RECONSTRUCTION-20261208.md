# KAYARD KE — Homepage Reference Reconstruction

**Date:** 2026-12-08
**Visual authority:** `docs/visual-references/kayard-homepage-approved-reference-20261208.webp`

## Work completed

- Preserved the existing admin-controlled featured-vehicle feed, carousel state, listing destination, vehicle title, dealer detail and price.
- Preserved the image-frame stability correction: the responsive frame owns its dimensions; image intrinsic dimensions do not size the hero.
- Reworked the showcase photo presentation with a broad progressive left-edge mask so the active listing photograph dissolves into the navy hero instead of reading as a hard rectangular card.
- Refined the featured-vehicle information rail to a lighter integrated strip.
- Rebuilt the four shortcut tiles with the reference's two-line hierarchy, icon, and directional affordance while retaining their original callbacks.
- Added a generated landscaped red Mazda CX-5 image as a visual reference asset at `public/hero/kayard-red-mazda-cx5-landscaped-reference.png`.

## Data-integrity decision

The generated Mazda image is retained as a design-reference asset, not automatically substituted for a live listing photograph. The marketplace's active vehicle image and its matching listing metadata continue to come from the same admin-governed vehicle record. This avoids displaying a Mazda photograph beside a different vehicle's title, price, dealer or listing destination.

## Reference files

- Approved full desktop/mobile mockup: `docs/visual-references/kayard-homepage-approved-reference-20261208.webp`
- Generated standalone vehicle visual reference: `public/hero/kayard-red-mazda-cx5-landscaped-reference.png`

## Verification status

Source-level implementation has been updated. Runtime tests, browser screenshots at matching desktop/mobile viewport sizes, typecheck and production build must be run in the project's supported Node.js environment before this reconstruction can be certified. No pixel-perfect claim is made without those rendered comparisons.
