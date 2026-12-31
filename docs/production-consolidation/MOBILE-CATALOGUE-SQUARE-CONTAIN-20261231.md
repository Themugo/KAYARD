# Mobile catalogue: square windows with the whole photograph visible (2026-12-31)

Baseline: `16275d7df` (main after #391). Scope: public phone catalogue below 768 CSS px. Desktop, tablet, heroes, navigation, details page, auctions, backend and filters are untouched.

## Audit
- #391 already delivered the square window (about 38–42% of the row), side-by-side layout and the integrated contact control. The one conflicting rule was `object-fit: cover !important` on every phone catalogue photo, which crops roofs, bumpers and wheels (the audit fixtures carry corner markers; with cover they were cut off).
- Image delivery is not the cause: `vehicleImageSources.ts` rewrites Cloudinary URLs with `c_limit,w_N,q_auto:good,f_auto` only (never crops, never upscales), srcset widths 320–1280, original URLs untouched. No crop or focal-point metadata exists anywhere in the frontend or backend, so there is no basis for a safe `cover`.
- Conflicting declarations found: `VehicleImage` default `cover` with `object-position:50% 58%`; the shared list-media `max-width:148px` rule in `index.css` (already neutralised for the phone window); the desktop `data-natural-photo` rules (not applied to phone cards).

## Change
- `InventoryCardMedia`: phone catalogue uses `contain` (`data-fit="contain"`); `cover` is no longer reachable there.
- CSS (`homepage-classic-teal.css`, phone catalogue block only): window stays `aspect-ratio:1/1`, now 39% of the row; `object-fit: contain` centred, no padding or transform; neutral stage colour via `--kayard-photo-stage` (`#EEF1F2` light, `#1B272C` dark) with a hairline border; card padding 7px, gap 8px, card gap 5px; price 16–18px, title 14–15px with a details chevron, specs 11.5px; contact button keeps 44px height, shows the "Contact" label from 375px up and is icon-only below.
- Tests: `InventoryCardMedia` and `VehicleMarketplace` tests, `catalogue_photo_fit_audit.cjs` and `compare_catalogue_photo_fit.cjs` now assert the contain contract; `catalogue_fixed_frame_audit.py` is the real-browser audit (widths 320–767, light and dark).

## Measured (headless Chrome, fixture API, 11 listings)
| Width | Window before → after | Mean card height before → after | Total, 11 cards |
|---|---|---|---|
| 320 | 111 → 111 | 145 → 144 | -0.8% |
| 360 | 135 → 126 | 158 → 148 | -6.2% |
| 390 | 148 → 138 | 168 → 157 | -6.6% |
| 430 | 165 → 154 | 184 → 171 | -6.8% |
| 767 | 306 → 285 | 324 → 301 | -7.1% |

Every card at one width has an identical square window; windows are 37–39% of the card; no horizontal overflow; no page errors; contact target at least 44×44 and clear of seller text; photo loading changes no window or card size.

## Limits (be honest)
- The brief asks for about four cards in the space of three (about 25% shorter). With a window of at least 36% of the row the card can never be shorter than window + padding (152px at 390), so the measured gain is about 7%. Reaching 4-in-3 would need smaller windows, which the same brief forbids.
- Wide and panoramic photos are fully visible but occupy part of the square; this is the stated cost of never cropping.
- Fixtures only; no live dealer photographs, no real phone. Real photographs should be spot-checked after deployment.
