# KAYARD KE — Homepage Hero Redesign: Implementation Handover and Certification

Date: 2026-12-07 · Scope: homepage hero only (desktop + mobile). Status: **IMPLEMENTED AND LOCALLY VERIFIED — NOT PRODUCTION-CERTIFIED** (see §11).
Evidence tiers used below: **UNIT** (Vitest/jsdom) · **LOCAL-LIVE** (real app + local PostgreSQL stack in Chromium) · **FIXTURE** (Chromium harness with synthetic test photographs) · **NOT TESTED**.

## 1. Baseline audit (Phase A)
- Entry point: `VehicleMarketplace.tsx` renders `PremiumHero` (single hero component). `PremiumHero` is presentation-only; the marketplace owns the featured-vehicle data, admin hero configuration, eligibility policy and carousel state (`selectHeroVehicles`, `heroCurrentPair`, `changeHeroPair`, campaign source `featured_vehicle_campaigns`, admin screen `/admin/featured-vehicles`, `HeroEditorPanel`). **No parallel featured system was created.**
- Previous design (replaced): the photograph sat in a bordered, rounded, fixed-height frame with a separate bordered details card underneath ("one unified card") — exactly what the approved design forbids.
- Existing tests/validators that encoded the old card layout (updated, see §9): `PremiumHeroMobileLayout.test.ts`, `validate-homepage-compact-layout.mjs`, `validate-home-hero-premium.mjs`. Historical `browser-certify-hero-20261201.mjs` and `browser-certify-homepage-reference-20261201.mjs` assert the old geometry, are **not wired into package.json / CI**, were **not run**, and are superseded by `backend/tests/journeys/browser/heroTwoSegment.e2e.cjs`.
- Git baseline of the working copy at the start of this task: HEAD `f2119c165` = `origin/main` (previous task); no uncommitted user work in the files touched.

## 2. Files inspected
`PremiumHero.tsx`, `premium-hero.css`, `premium-hero-showcase.css`, `VehicleMarketplace.tsx` (hero wiring, `heroSelection`, `heroImageFor`, `emptyNote`), `types/heroPresentation.ts`, `InventoryCardMedia.tsx`, `src/index.css` (`.kayard-public-hero`), `package.json`, the two validators and the two historical browser scripts, existing tests `PremiumHero.test.tsx`, `PremiumHeroMobileLayout.test.ts`, `featured.e2e.cjs`.

## 3. Files modified / added
| File | Change |
|---|---|
| `src/components/home/PremiumHero.tsx` | Two-segment structure: SVG veil, photographic layer with the vehicle's own blurred environment, details moved onto the photograph, scrim, promo fallback, photo aspect-ratio measurement, counter moved into controls; React 19 `fetchPriority` |
| `src/components/home/premium-hero-showcase.css` | Rewritten (single source for the layout); tokens defined once at the top |
| `src/features/VehicleMarketplace/components/VehicleMarketplace.tsx` | Default headline now `Drive Your <accent>Dream</accent> Today` (text unchanged) |
| `src/features/VehicleMarketplace/components/InventoryCardMedia.tsx` | `fetchpriority` → `fetchPriority` (removes a React console error on the homepage) |
| `src/__tests__/components/PremiumHero.test.tsx`, `src/__tests__/home/PremiumHeroMobileLayout.test.ts` | Updated/added for the new composition |
| `scripts/validate-homepage-compact-layout.mjs`, `scripts/validate-home-hero-premium.mjs` | Two checks rewritten to enforce the approved design |
| `backend/tests/journeys/browser/heroTwoSegment.e2e.cjs` | New real-browser certification (13 widths × 10 checks + 4 behaviour checks × 2 widths) |
| `docs/handover/HOMEPAGE-HERO-REDESIGN-CERTIFICATION.md`, `docs/handover/hero-evidence/*.jpg`, `CHANGES.md` | This record and screenshots |
No backend, API, database, auth, RBAC or admin code was changed. No migration.

## 4. Desktop implementation (≥ 1024px)
- **Left segment (in front):** an SVG veil (navy → deep teal gradient) whose right edge is the curve, with a teal rim line (`vector-effect: non-scaling-stroke`, so the line weight is identical at every width). It covers ≈ 52% of the hero at its widest and carries the badge, "Drive Your **Dream** Today", support copy, three trust indicators and the carousel counter/pause/dots. The curve is pure CSS/SVG; no JavaScript layout.
- **Right segment (behind):** a full-bleed photographic layer. The vehicle's own photograph is shown with `object-fit: contain` (never cropped, scaled, filtered or transformed) in a wrapper sized to the photograph's measured aspect ratio, starting right of the curve (`--kk-photo-left: 52%`). The **same photograph, blurred, fills the rest of the layer**, so each vehicle keeps its own environment and nothing generic is substituted; a short feather on the wrapper dissolves the photo's outer edges into it. A navy/teal tint keeps the blurred area beside the curve in the KAYARD family.
- **Details:** `FEATURED VEHICLE` label, title, specification line (+ price only when the record carries a valid one) and the "View Listing" action sit **directly on the photograph**: no card, border, background or shadow (enforced by tests). They occupy a strip reserved under the photograph, above the tile overlap, so they never cover the vehicle.
- Hero composition height `clamp(400px, 31vw, 540px)` + tile overlap; the four quick-action tiles straddle the lower edge as before; category strip, search and inventory follow unchanged.

## 5. Mobile / tablet implementation (< 1024px)
Deliberately a different composition (not a shrunken desktop): identity first (badge, headline, copy, trust), the curve falls across the top edge of the photograph, then the photograph with its own background, details on the photograph over the scrim, counter/pause/dots, the four tiles, then the unchanged approved bottom navigation. Phones: photograph layer `clamp(250px, 76vw, 340px)` (232–260px at ≤ 359px); tablets `clamp(260px, 38vw, 320px)`. Touch/keyboard behaviour is the existing marketplace handlers.

## 6. Contrast
Text never depends on the photograph: a gradient scrim exists only at the details edge (`rgba(3,24,33,.95→0)`), the badge has its own dark pill, and the left segment is solid navy/teal. **Measured** (Chromium, harness, six photographs: white car/bright sky, dark car/city, silver/indoor wall, green vegetation, wide and tall formats; background = 95th-percentile luminance under each text box with the text hidden) worst-case WCAG contrast: 390px — badge 7.9, title 15.0, spec line 15.5, price 15.9; 1440px — badge 7.2, title 15.5, spec line 16.4, price 12.9 (all ≥ AAA 7:1). An earlier, weaker scrim measured as low as 2.0 and was strengthened before certification. Arrow discs use a dark translucent fill with a white ring.

## 7. Featured-vehicle workflow and admin / fallback verification
| Check | Evidence |
|---|---|
| Existing featured source used; campaign vehicle appears with the FEATURED VEHICLE badge; pausing removes it | LOCAL-LIVE `featured.e2e.cjs` 9/9 pass (marketing role, create, pause) |
| Next / previous arrows change vehicle and title+photo come from the same record; pause/resume; keyboard focus ring | LOCAL-LIVE `heroTwoSegment.e2e.cjs` B1–B4 at 390 and 1440 |
| Featured listing link opens the same destination as the photograph | UNIT |
| No featured vehicle → existing showroom artwork (illustrative, labelled "not a listing") | LOCAL-LIVE (screenshot) |
| No featured vehicle and no showroom artwork → **branded promotional fallback** in the same layer (navy/teal texture, headline, copy, action; same hero dimensions, curve, left identity, tiles) | UNIT + FIXTURE (`harness-*-promo-fallback.jpg`); promo copy/action overridable through the new `promo` prop |
| Missing/failed photograph → teal silhouette fallback, details retained, no broken-image icon | UNIT + LOCAL-LIVE (a seeded campaign car without a loadable image rendered the fallback) + FIXTURE |
| Admin authorization | Unchanged (no admin/backend code touched); existing role tests were re-run in the full suite |
**Gap (documented, not invented):** the existing admin screens select/remove featured vehicles and configure the hero presentation, but there is no admin field for the *text and action of the promotional fallback*; it uses the code default ("Find your next vehicle on KAYARD"). Making it admin-editable requires a content field plus an admin write endpoint — left for a decision (record in the decision register; smallest secure extension would be one `hero_promo` row in the existing hero-configuration store behind the existing admin permission).

## 8. Responsive results (LOCAL-LIVE, real homepage, Chromium)
`heroTwoSegment.e2e.cjs`: **138 / 138 PASS**. At each of 320, 360, 375, 390, 430, 768, 820, 1024, 1280, 1366, 1440, 1600, 1920 px: no horizontal overflow; veil + own-photo environment present; photograph loaded, `object-fit: contain`, no filter; whole photograph inside the viewport and hero; details have no box (transparent background, 0 border, no shadow); details do not collide with the quick-action tiles; headline within the viewport, exactly one `h1`, four shortcuts, trust items not clipped; every control ≥ 44px; hero height within bounds (desktop ≤ 640px, tablet/phone ≤ 760px); no console errors or uncaught exceptions. Screenshots: `docs/handover/hero-evidence/` (`hero-*-featured-listing.jpg` = real app; `harness-*` = fixture photographs: facing right/left, bright sky, dark vehicle, indoor wall, wide, tall, promo and broken-photo states).

## 9. Test execution summary
| Command (in the stack tree with `node_modules`) | Result |
|---|---|
| `npx tsc --noEmit` | exit 0 |
| `npx eslint` on the changed TS/TSX | 0 errors (84 pre-existing warnings, mostly `VehicleMarketplace.tsx`) |
| `npx vitest run` (full) | 253 files, 2236 passed, 1 skipped, 0 failed |
| `node scripts/validate-homepage-compact-layout.mjs` | 10/10 |
| `node scripts/validate-home-hero-premium.mjs` | 13/13 |
| `npm run build` | success |
| `node backend/tests/journeys/browser/featured.e2e.cjs` | 9/9 |
| `node backend/tests/journeys/browser/heroTwoSegment.e2e.cjs` | 138/138 |
Backend tests were not re-run (no backend change). The CI `validate` chain was not re-run in full; only the two hero validators and build were.

## 10. Known outstanding issues / limitations
1. Facing-direction and background coverage used **synthetic fixture photographs** (generated silhouettes), not real vehicle photographs; the real-app run used local seed data. Please review the hero with several real uploaded listing photographs before launch.
2. Chromium only. Safari/iOS (CSS `mask-composite`, `aspect-ratio`) and Firefox were **NOT TESTED**; no real-device test.
3. A photograph with the vehicle touching its extreme left/right edge loses ≤ 5% of that edge to the feather (the `<img>` itself is untouched). Portrait photographs are shown contained with blurred side fill.
4. The photograph is placed from the measured ratio after load; until then a 3:2 wrapper is assumed (the layer is absolutely positioned, so there is no layout shift, but the feather may adjust once).
5. The promotional fallback copy is code-default (gap in §7).
6. Autoplay timing, reduced-motion handling and touch-swipe logic were not modified and were not re-tested beyond the existing suite.
7. Hosted site (Vercel/Render, real inventory) **NOT TESTED**.
8. The homepage ticker shows seeded test strings in the local database; that is local data, not product content.

## 11. Git status and release position
Nothing was staged, committed, pushed or deployed. Changed paths are listed in `CHANGED-FILES-HERO-20261207.txt`. This change does not alter the launch verdict (`docs/launch/LAUNCH-VERDICT-20261207.md`): pushing to `main` deploys to production once the Vercel secrets exist. Recommendation: **READY FOR FURTHER VALIDATION** — review on real devices and real listing photos, then controlled release review.

## 12. Round 2 — final photography and visual refinement (2026-12-07)

**Image-source inspection (not assumed).** `public/hero/kayard-mercedes-gle-cutout.png` (27% transparent), `-gle.png` (63%), `-gle-clean.png` (30%), `-gle-mobile.webp` (27%) and `kayard-land-cruiser-*` (23–54%) are **transparent cutouts / generated showroom artwork**. `kayard-prado.png` is opaque artwork 380x185; `kayard-nairobi-kicc.jpg` is a photo with no vehicle. They were only reachable through the admin "showcase fallback" and are never used for real listings.

**Changes.**
- Each featured vehicle shows its **own complete photograph** (`object-fit: contain`, no crop, no mask/filter/transform on the `<img>`), with its real background. The blurred copy of the same photo (opacity .55) only fills unused side areas; it is never the primary view.
- Displayed scale reduced via sizing (`--kk-photo-scale` .9 desktop, .94 phone), not transforms. Desktop photo is right-aligned; details sit directly over the photo with a bottom navy/teal scrim only; no card, border or shadow.
- Phone frame height adapts to the measured photo ratio (232–340px) so wide photos get no dark bars.
- `showcaseFallbackEnabled` now defaults to **false** (VehicleMarketplace and HomePageAdminPanel). With no featured vehicle the promotional fallback shows ("Find your next vehicle on KAYARD"), same frame dimensions, no gap. **If the hosted homepage config explicitly has it ON, an admin must switch it off.** Admin toggle remains.
- Not touched: backend, database, auth, permissions, marketplace logic.

**Evidence tiers.**
- UNIT: tsc clean; full vitest 2236 pass (2234 + 2 updated + new default-OFF tests); both hero validators pass (10/10, 13/13).
- LOCAL-LIVE: `heroTwoSegment.e2e.cjs` 138/138 (13 widths); production `npm run build` OK; contrast measured 8.6–17.1 at 1440 (eyebrow lowest, 8.6).
- FIXTURE: promo fallback measured via harness (frame 390x340, 820x312, 1440x446, same as vehicle state).
- **NOT TESTED: genuine uploaded listing photographs.** None were available (project holds none; network download blocked). Used crops of the approved concept imagery (incl. a mirrored copy for the opposite facing) plus 6 synthetic fixtures. **Final visual approval requires real uploaded photos.**

**Remaining limitations.**
1. Phone hero height varies with photo ratio (clamped, 0.25s transition) — minor CLS risk until the image loads.
2. 600–1023px uses a fixed frame; non-matching ratios show side areas filled by the blurred same photo.
3. Harness empty state still shows carousel arrows; the real app hides them with no vehicles (unverified live).
4. Local campaign cars use test photos; hosted data untouched.

Screenshots: `docs/handover/hero-evidence/r2-*.jpg`.
