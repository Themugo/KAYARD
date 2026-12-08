# KAYARD KE — Vehicle Presentation Compliance System

**Date:** 2026-12-08  
**Scope:** Featured-vehicle presentation only  
**Status:** Implemented in source; browser and production certification pending

## Objective

Make the featured-vehicle presentation a fixed responsive slot. Vehicle image dimensions, orientation, source resolution, dealer image variants and long listing metadata must not enlarge the hero, image frame, information rail or surrounding homepage sections.

## Audit findings

1. The showcase stylesheet contained multiple generations of responsive declarations for the same frame and stage selectors. Later media rules could override earlier dimensions, making the effective frame rules difficult to reason about.
2. The final image treatment applied a CSS mask directly to the actual listing photograph. That made the feathering dependent on image content and could fade vehicle pixels if the vehicle extended into the masked region.
3. `VehicleMarketplace.tsx` classified a real listing image as cutout artwork whenever a mobile alternate image existed (`!v.heroMobileImage`). A mobile alternate is still a photograph and must not change the image treatment category.
4. The information rail already truncated some content, but its final height and child shrink constraints were not authoritative across the accumulated responsive rules.

## Implementation

### Fixed presentation frame

- Added `vehicle-presentation-compliance.css`, imported after the legacy hero styles so it is the final presentation authority.
- Added responsive frame-height tokens for phone, tablet, small desktop and wide desktop.
- Reserved the stage's image and information-rail rows explicitly.
- Applied `min-width: 0`, `min-height: 0`, maximum dimensions, overflow clipping and CSS containment to prevent intrinsic image sizing from affecting layout.
- Kept `object-fit: contain`, original orientation and unmodified image proportions.
- No image natural dimension is used to calculate or set the hero frame dimensions.

### Image type and orientation handling

- Added a dedicated presentation canvas with `data-image-kind` classification for photographs, transparent cutouts and placeholders.
- Real listing photographs remain photographs even when a separate mobile image source is provided.
- Cutout artwork is centred and does not receive the photograph edge treatment.
- Source aspect shape (landscape, portrait or square) is recorded as diagnostic metadata only; it does not change the frame dimensions or crop/scale the image.

### Independent feathering

- Removed the photo-element mask in the final authoritative rules.
- Added a separate canvas pseudo-element for the left environmental fade on real photographs.
- The image element itself has no mask, filter or transform.
- The feather layer is constrained to the left edge and is not used for cutout assets.

**Limitation:** CSS cannot semantically identify the vehicle silhouette inside an arbitrary dealer photograph. The independent fade is therefore confined to a reserved left environmental margin, with the photo right-weighted. A photograph with the vehicle itself extending into that margin may still receive some overlay there. Perfect subject-aware feathering would require a verified transparent cutout or a separately prepared mask/asset, neither of which is inferred from the listing image.

### Information rail

- Fixed the rail's responsive height and constrained its maximum height.
- Applied shrink-safe grid columns and overflow clipping.
- Long titles, dealer details and prices truncate rather than expanding the rail.
- Kept the existing listing action and same-record vehicle information wiring.

### Preserved behaviour

- Existing featured-vehicle selection and carousel state remain parent-owned.
- Existing admin configuration and campaign selection are untouched.
- Existing image source selection, listing destination, price formatting and vehicle data are preserved.
- No API, database schema, payment, authentication or business logic changes were made.

## Files changed

1. `src/components/home/PremiumHero.tsx`
2. `src/components/home/vehicle-presentation-compliance.css` (new)
3. `src/features/VehicleMarketplace/components/VehicleMarketplace.tsx`
4. `src/__tests__/components/PremiumHero.test.tsx`
5. `scripts/validate-vehicle-presentation-compliance.mjs` (new)
6. `package.json` (new validator script)

## Verification

Executed successfully:

- `node scripts/validate-vehicle-presentation-compliance.mjs` — 15/15.
- `node scripts/validate-homepage-compact-layout.mjs` — 10/10.
- `node scripts/validate-stage35-home-hero-pair.mjs` — 12/12.
- `node scripts/validate-homepage-responsive-polish-20261114.mjs` — 9/9.
- `node --check scripts/validate-vehicle-presentation-compliance.mjs` — passed.

Not executed / not certified:

- Vitest component suite.
- TypeScript project typecheck.
- Production build.
- Browser screenshot comparisons at desktop, tablet and mobile sizes.
- Real image loading tests against a representative vehicle image corpus.

The available runtime is Node `v22.16.0`; this project declares Node `>=22.22.2`. The supplied source archive does not include `node_modules`, so runtime tests/build have not been represented as passing.

## Remaining acceptance work

1. Install dependencies under the required Node version.
2. Run the focused `PremiumHero` component tests and complete typecheck/build.
3. Run browser tests with landscape, portrait, square, ultra-wide and low-resolution photographs, plus transparent cutout assets.
4. Capture desktop, tablet and phone screenshots and compare the rendered results with the approved reference.
5. Specifically inspect any photo where the vehicle occupies the left environmental fade margin; provide a transparent cutout or approved image treatment if subject pixels overlap the fade zone.

## Release decision

The source implementation now has an explicit fixed-frame compliance layer and the static validators pass. It is **not yet browser-certified or production-certified**. Do not claim universal visual fit until the cross-vehicle browser matrix has been run.
