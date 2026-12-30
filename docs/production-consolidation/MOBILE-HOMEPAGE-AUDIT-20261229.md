# Mobile homepage audit and completion — 2026-12-29

Baseline: `origin/main` ef840b9a5 (identical to the supplied KAYARD-main_10.zip). No schema, auth, payment, escrow or auction changes.

## Audit against the approved mobile direction

| Requirement | State on main | Evidence |
|---|---|---|
| Compact mobile hero, no embedded featured card | Done (#368) | `PremiumHero.tsx`, `premium-hero-showcase.css` |
| Featured Vehicles carousel directly under hero | Done (#368) | `FeaturedVehicleRail.tsx`; PremiumHero orders `['featured','shortcuts']` below 900px |
| One featured source, hero vehicle excluded from rail | Done | `additionalFeatured` in `VehicleMarketplace.tsx` filters `heroLeftVehicle.id` |
| Rail: photo, title, location, price, favourite, image count, View Details, dots, swipe | Done | scroll-snap track, dots, arrows |
| Four quick actions under the rail | Partly: 2x2 grid, 4th item "Verified" | **changed here** |
| Bottom nav Home / Buy-Sell / Auctions / Services / Account | Done, safe-area padding, no duplicate nav | `MobileBottomNav.tsx` |
| Desktop unchanged | Held | changes are phone-only (see below) |

## Changes in this branch

- `PremiumHero`: shortcut items accept an optional `phone` override, applied only below 600px. `VehicleMarketplace` supplies "Auto Services" (wrench) for the existing inspections/services destination. Desktop and tablet keep "Verified".
- `premium-hero-showcase.css`: one phone-only block (max-width 599.98px) makes the shortcuts a four-column icon-over-label row; descriptions and arrows are hidden there. Rules above 600px are untouched.
- Test: new `PremiumHero` test covers phone label swap, same handler, and desktop retaining "Verified".
- Validators aligned with current code (behaviour verified, assertion updated): `marketplace-ui-convergence` (InventoryCardMedia), `marketplace-convergence` (final schema view import), `admin-dealer-page-journey-navigation` (`<AdminLayout key=…>`).

## Verification actually run

tsc clean; `vite build` OK; vitest 284 files / 2529 passed / 1 skipped; `validate-release` PASS; `validate-marketplace-release-gate` 14/14; PremiumHero + VehicleMarketplace tests pass.

## Not verified (no browser in this environment)

Screenshots, touch-swipe on a device, and the 360/375/390/430px and desktop before/after comparisons were not captured. Layout was verified from CSS and jsdom tests only. Please check the five widths on a real device or Vercel preview before merging.

## Known issue

`VehicleCard.tsx` is still used by Gallery, Dashboard and DealerProfile while the marketplace renders cards inline via `InventoryCardMedia` (two card sources).

## Correction (2026-12-30)
The four-column phone CSS block added in #371 was dead code: Classic Teal's more specific rule keeps a two-column shortcut grid on phones, and existing tests assert two columns. The block was removed; only the phone label swap to "Auto Services" remains. Real-device verification of the phone shortcut layout is still **untested**.
