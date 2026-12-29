# KAYARD.KE Premium Automotive Hero Redesign

## Scope
Responsive presentation update for the homepage hero across desktop, tablet, and mobile. Existing catalogue selection, hero configuration, carousel state, route handlers, CTA handlers, listing information, and separate Featured Vehicles rail remain owned by the existing marketplace implementation.

## Changes
- Preserved the desktop 456px hero height and 40/60 copy-to-vehicle-stage composition.
- Added a dedicated tablet layout for 600–899px: 420px hero, 42/58 copy-to-stage split, compact but visible primary actions, and a full-height vehicle stage.
- Refined the mobile layout below 600px into a single-column composition with compact copy, visible CTAs, trust indicators, and a larger full-width vehicle image stage.
- Added a soft, image-derived ambient backdrop for each active real listing photograph. The backdrop changes with the selected vehicle and uses that same vehicle's source image; no additional image feed or hardcoded vehicle was introduced.
- Improved foreground vehicle containment, image shadow, stage edge blending, typography, CTA sizing, and shortcut-strip surfaces.
- Preserved reduced-motion handling and existing carousel controls.
- Added source-contract tests for the tablet composition and per-slide image-derived backdrop.

## Data and workflow preservation
No changes were made to vehicle eligibility, featured-vehicle selection, listing price/detail derivation, carousel ordering, admin configuration, route destinations, user permissions, or transaction flows. `PremiumHero` remains a presentation-only component. The existing Featured Vehicles rail remains a separate discovery component.

## Verification
- CSS structural check: passed (balanced braces).
- Static responsive contract checks: passed for desktop height, tablet breakpoint and split, mobile breakpoint, per-image backdrop, and reduced-motion support.
- Full TypeScript, Vitest, and production build checks: **not run**. The supplied environment is Node v22.16.0 while the repository requires Node >=22.22.2 <23. `npm ci` was attempted with engine strictness disabled but did not complete within the available execution window. The partial dependency directory was removed from the deliverable.
- Browser-based visual checks at desktop/tablet/mobile widths: **not run** in this environment.

## Required next verification
Use the repository-pinned Node 22.22.2 runtime, run `npm ci`, `npm run typecheck`, `npm test -- --run` (or `npm test`), and `npm run build`. Then inspect the homepage at 1440px+, 768px, 390px, and 320px widths, including featured-feed loading, empty, and error states and a selection of portrait, landscape, and panoramic vehicle photographs.
