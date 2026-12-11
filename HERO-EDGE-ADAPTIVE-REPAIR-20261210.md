# KAYARD KE — Adaptive vehicle photo edge treatment
Date: 2026-12-10

## Scope
This is a presentation-only repair. It changes the featured vehicle image fitting and edge treatment in the existing PremiumHero. It does not change VehicleMarketplace selection, admin configuration, API, database, listing data, carousel ownership, hero dimensions, information rail, navigation, actions, or other page sections.

## What changed
- The original listing photograph remains the image source and is rendered with `object-fit: contain`; the complete source frame is preserved.
- The photo wrapper is constrained to the existing right-hand image viewport using the image's natural aspect ratio. The hero/frame/rail dimensions are not derived from source dimensions.
- On image load, the browser samples a small downscaled copy of the four outer image bands.
- Each edge is evaluated independently for local luminance variation, edge gradients, and colour change between the outer boundary and inner band.
- Only a visually quiet edge receives a subtle 10–32px alpha fade. Edges with texture, contrast, or a likely silhouette boundary receive zero feather.
- If canvas inspection is unavailable (for example, a remote image blocks pixel access through CORS), the system fails closed and displays the full photograph without feathering.
- The image itself is not blurred, clipped, cropped, or assigned an image-level mask. The conditional mask is applied to the photo wrapper only.
- Legacy duplicate image sizing and overlay rules were consolidated into one authoritative responsive rule block.
- Existing carousel transitions and reduced-motion behaviour were retained.

## Changed files
- `src/components/home/PremiumHero.tsx`\n- `src/components/home/premium-hero-showcase.css`\n- `src/__tests__/components/PremiumHero.test.tsx`\n- `src/__tests__/home/PremiumHeroMobileLayout.test.ts`\n- `scripts/validate-homepage-compact-layout.mjs`\n- `scripts/validate-home-hero-premium.mjs`\n- `scripts/validate-stage4-single-vehicle-hero.mjs`\n- `scripts/validate-stage35-home-hero-pair.mjs`\n- `scripts/validate-vehicle-presentation-compliance.mjs`\n
## Verification performed
- `node --check` passed for all five modified `.mjs` validation scripts.
- `validate:homepage-compact-layout`: 11/11 passed.
- `validate-home-hero-premium`: 13/13 passed.
- `validate-stage4-single-vehicle-hero`: 12/12 passed.
- `validate-stage35-home-hero-pair`: 12/12 passed.
- `validate-vehicle-presentation-compliance`: 19/19 passed.
- `validate-hero-admin-control`: passed.

## Not verified in this environment
- Vitest, TypeScript, and production build were not run. The archive requires Node >=22.22.2, while this environment has Node 22.16.0. An offline install was also blocked because an npm package tarball was not cached.
- No live browser matrix or live listing CDN test was run.
- Canvas-based edge analysis is intentionally conservative, but it is a visual heuristic, not a semantic vehicle-segmentation model. It cannot mathematically guarantee that every low-texture border pixel is background. When the edge is uncertain or pixel access is blocked, it disables feathering for that edge rather than risk fading details.

## Git provenance warning
The source ZIP has no `.git` directory. Its own `README-ZIP.txt` identifies a different branch (`feat/dealer-onboarding-governance-20261207`) and a different base commit (`3164bf15a`) from the user's previously reported local branch (`publish/homepage-final-polish-20261208`). Therefore, do not replace the entire working repository with this ZIP and do not run `git add -A` from an extracted copy. Transfer only the nine changed files listed above into the real working tree, review the diff, run the full project checks with the repository's required Node version, then commit and push the feature branch.
