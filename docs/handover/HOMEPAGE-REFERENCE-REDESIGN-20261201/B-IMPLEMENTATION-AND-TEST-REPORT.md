# B–D. Implementation, visual and test report — homepage reference redesign (2026-12-01)

Nothing was committed, pushed or deployed. No migration, schema, API, selection-logic, auth, payment, auction or escrow file was touched.

## Files changed (presentation only)
| File | Change |
|---|---|
| `src/components/home/premium-hero-showcase.css` | Rewritten to the reference: two-column hero, outlined pill, underlined heading, framed contain-fit photo, `n / N` counter, overlaid arrows, compact teal panel, mint tiles straddling the hero edge, clamp()/grid sizing, breakpoints <360, 400–599, landscape, ≥600, ≥900, ≥1280, ≥1600. |
| `src/components/home/PremiumHero.tsx` | Counter and arrows inside the frame, compact trust list, details panel with a real "View Listing" action (only for real, non-illustrative vehicles), dot collapsing (`data-many` >5, `data-huge` >12). |
| `src/components/Navbar.tsx`, `src/styles/kayard-navigation.css` | Signed-in bell with an unread dot only when unread > 0 (uses the existing notification signal). |
| `src/features/VehicleMarketplace/components/VehicleMarketplace.tsx` | Search + Filters above the inventory panel (same single search field/state), "View All" (clears filters), heading/toolbar wrappers. |
| `src/features/VehicleMarketplace/components/homepage-reference.css` (new) | Chips, search row, white inventory panel, toolbar, compact phone cards (mileage + fuel), 2 columns from 360px. |
| Tests/validators | `PremiumHero.test.tsx`, `PremiumHeroMobileLayout.test.ts`, `VehicleMarketplace.test.tsx`, `validate-homepage-compact-layout.mjs` updated to the new markup (assertions moved, not removed; new assertions added for counter, panel action, trust list, 44px controls). |
| `scripts/browser-certify-homepage-reference-20261201.mjs` (new) | 279-check harness: 10 viewports, 8 photo scenarios × 2 widths, guest + authenticated journeys at 390 and 1440. |
| `scripts/browser-certify-hero-20261201.mjs` | Control measurement now includes the overlaid arrows. |

## Behaviour notes
- Featured vehicle: real listing/campaign only; illustrative fallback is labelled and has no "View Listing". Nothing hardcoded.
- Photos: `object-fit: contain`, no crop, mask, filter, transform or scale; verified for landscape, portrait, square, busy, plain, small and tight subjects.
- Desktop gallery: phone cards show photo thumbnails; desktop cards show the photo itself (existing design, unchanged).
- Bell appears below 1024px only for signed-in users; desktop keeps the existing account menu.

## Evidence (all executed in this sandbox)
| Check | Result |
|---|---|
| `tsc --noEmit` | VERIFIED clean |
| Production build | VERIFIED |
| Frontend vitest (full) | VERIFIED 249 files, 2180 passed, 1 skipped |
| New homepage harness × 3 consecutive | VERIFIED 279/279 each run |
| Legacy hero harness (updated for overlaid arrows) | VERIFIED 1629/1629 |
| Mobile-nav certification | VERIFIED 91/91 |
| Mobile-menu certification | VERIFIED 265/265 |
| Dock-clearance audit | VERIFIED 64 pages pass |
| Accessibility audit (axe) | VERIFIED 26 screens, 0 violations; keyboard 10/10 |
| Validator sweep | 355 pass; 3 environmental failures (`communications-provider-certification`, `live-runtime`, `local-supabase` need live services); `brand-palette-convergence` failure found and fixed (black shadow → brand teal), now PASS |
| Backend suites | NOT RUN — no backend contract touched |

Screenshots: `screenshots/home-{390,768,1440}-{full,hero,catalogue}.png`; pre-change audit in `audit/`.

## Not verified / blocked
- BLOCKED: real-inventory photographs (no production data access) — tested with fixtures only.
- NOT TESTED: physical phones/tablets; only emulated Chromium viewports.
- **Scale targets missed (reported, not hidden):** measured mobile hero height is 662px @320, 741 @360, 747 @390, 782 @430 against the 480–570 target, and the details panel is 120–127px against 100–115. The reference stacks heading, trust row, photo, carousel controls (pause + indicators), panel and tiles; reaching 570 would require dropping the trust row or the pause/indicator controls, which the brief says to keep. Tiles (80–92px), frame (168–224px), chips (≥42px), h1 (28.8–40px) are in range. Needs an owner decision on which element to compress.
- The reference's illustrative Land Cruiser is not hardcoded; the screenshots show fixture vehicles.


## Revision 2 (owner feedback, 2026-12-01 14:30–14:33)
The first hero was too large and pushed the catalogue off the first screen. Changes:
- Desktop frame 330 → 236–256px, tiles 116 → 84–92px, heading ~3.9rem → ≤3.3rem, tighter padding. At 1920×1000 the hero, tiles and the start of the catalogue fit in the first screen.
- Trust indicators are now small outlined cards (16px icons); on tablets the icon stacks over the label so words never break.
- The featured-vehicle details card now sits directly beneath the photograph in the same column (previously a full-width bar under both columns), exactly as wide as the photo. On phones the order is photo → details → carousel controls.
- Photo and details form one sectioned card: shared outline, shared corner radius, no gap, a thin divider between the sections.
- Tablet/phone details card puts the price on its own row so it never collides with "View Listing".
- Tests: new assertions for the unified card, trust-card sizing and compact limits; compact-layout validator updated to the new frame/tile ceilings (frame ≤260px, tile ≤92px).
- Re-verified on the final design: tsc clean; vitest 249 files / 2186 passed / 1 skipped; legacy hero harness 1629/1629; axe 0 violations; dock 64 pages pass; homepage harness 279/279 on three consecutive runs; validators 355+ pass with only the three environmental failures.
- Found by the legacy landscape checks and fixed: the details section left a gap under the photo in short landscape windows (photo section now stretches to the copy beside it), and six-plus carousel dots ran into the details card on narrow split layouts (dots collapse below 900px; the n / N counter carries the position).
- Screenshots in `screenshots/` were regenerated from the final build.
- **Phone hero height is unchanged by revision 2** (measured 680px @320, 757 @360, 750 @390, 784 @430; target 480–570 still missed). The reduction in revision 2 applies to tablet and desktop. Reaching the phone target needs an owner decision on which element to drop (trust row or carousel controls).
