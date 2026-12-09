# KAYARD KE homepage hero reconstruction

Updated 9 December 2026 to match the approved continuous navy/teal hero reference.

## Implementation

- Replaced the default estate-scene background with one full-width navy-to-teal gradient. Admin-selected custom backgrounds remain supported by the existing configuration.
- Kept the featured vehicle as the complete image selected from the existing listing record. A wrapper sized to the rendered image now blends only the photo's outer presentation boundary; the entire photo stage no longer receives that gradient.
- Arranged the desktop hero with coordinated 47/53 content columns. The trust indicators remain on the left, the selected photo and detail rail stay on the right, and browser measurements show at least 110px between the trust row and detail text at desktop widths from 1024px through 1600px.
- Retained the existing selected listing's title, dealer, price, destination, empty/loading/error states, carousel controls, rotation settings, admin selection, header, shortcuts, and categories. The trust indicators also remain visible in a compact horizontal group on mobile.

No inventory service, API contract, database, admin workflow, catalogue, or business logic was changed. No commit, push, or deployment was performed.

## Files changed

- `src/components/home/PremiumHero.tsx`
- `src/components/home/premium-hero-showcase.css`
- `src/__tests__/home/PremiumHeroMobileLayout.test.ts`
- `scripts/validate-home-hero-premium.mjs`
- `scripts/validate-homepage-compact-layout.mjs`
- `scripts/validate-stage35-home-hero-pair.mjs`
- `scripts/validate-stage4-single-vehicle-hero.mjs`
- `scripts/validate-vehicle-presentation-compliance.mjs`

## Verification

- TypeScript: `npm run typecheck` passed.
- Production build: `npm run build` passed. Vite reported its existing advisory that the main JavaScript chunk exceeds 500 kB.
- Focused tests: PremiumHero component and responsive suites passed, 35/35 tests.
- Hero validators: 65/65 checks passed across the five hero and presentation validators.
- Real-browser layout check: the built app was opened in Chromium with a local fixture API. The browser matrix passed at 1920, 1600, 1440, 1366, 1280, 1024, 768, 375, 390, 414, and 430 CSS pixels. It confirmed no horizontal document overflow, loaded photo bounds, the detail CTA inside the viewport, four action shortcuts, desktop trust/detail separation, and the visible mobile trust row.
- Browser screenshots were captured at 1440×900, 1024×900, and 390×844, along with a 1440×900 no-inventory view. They are separate output files and are not inside the project ZIP.

The browser checks used the repository's synthetic SVG QA inventory fixtures with a local API stub, not live inventory or original production listing photos. The fixture intentionally draws a red edge guide to reveal crop or clipping. Live backend photo selection and navigation were preserved in code but were not exercised against production data.

## Clean ZIP

The updated ZIP is based on the supplied clean project archive and contains the source, tests, scripts, documentation, and required runtime assets. It excludes `.git`, `node_modules`, build output, and the browser screenshots captured for this review. The estate asset remains in the archive for compatibility, but the default hero CSS no longer references it.
