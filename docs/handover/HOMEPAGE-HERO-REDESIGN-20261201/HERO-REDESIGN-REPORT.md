# KAYARD KE — Homepage Hero Redesign: Implementation & Certification Report (2026-12-01)

**Decision: CONDITIONAL PASS.** Implementation complete and certified on controlled fixtures, repo raster assets, and the full regression set. One required check is **BLOCKED**: certification against *real featured-inventory photographs* (the hosted API is unreachable from this environment and the repo contains no inventory photographs). Physical-device testing was not performed. Nothing was committed, pushed, merged or deployed.

## 1. Original audit findings
Live hero = `PremiumHero` (presentation only) + `premium-hero.css` carrying five stacked override layers; `VehicleMarketplace.tsx` feeds a single `heroLeftVehicle`/`heroPairIndex` to desktop and mobile. Featured data: `getCars({featured:true})` + `getCurrentFeaturedCampaignCarIds`; selection policy in `heroSelection.ts` (unchanged). `HeroDesktopVehicle.tsx` (scale/absolute positioning) is legacy and unused.

## 2. Root cause of the oversized / floating vehicle
Transparent *cutout* PNG artwork (illustrative fallback) filling ~54% of the stage, fixed heights, an absolutely-positioned caption overlay and a radial `mask-image` on photographs — stacked across five CSS layers.

## 3. Final design changes
Grid composition (`copy / frame / panel / actions / controls`): fixed-height **photograph frame** with `object-fit: contain` (no mask, filter, transform or scale) on a neutral plate; a dedicated **featured-vehicle information panel** (label, year/make/model, description, price only when the record has a valid one); the **4-item shortcut rail**; a **controls row** of its own. Desktop frame width is capped from its controlled height (≈1.68:1) and centred so a typical landscape photograph is not surrounded by wide empty plates; portrait/square photographs letterbox symmetrically and never make the frame taller.
Bugs found *by this certification* and fixed: (a) carousel dots were 24px wide → 44px; (b) frame height followed a portrait/square photograph's intrinsic size (500–700px) → photo layers are absolutely positioned inside a fixed-height frame; (c) decorative arcs overflowed the hero so activating a control **scrolled the hero's contents ~60px** → hero uses `overflow: clip`; (d) with many featured vehicles the 44px dots pushed **Next off the screen** (x=399 on a 390px phone) → a compact "n / N" counter replaces dots on phones when >3 vehicles (and at any width when >8).

## 4. Files modified (hero scope only)
`src/components/home/PremiumHero.tsx` (rewritten), `src/components/home/premium-hero-showcase.css` (new, single source, scoped `.kk-hero--showcase`), `src/components/home/premium-hero.css` (superseded shortcut-rail blocks removed; legacy non-showcase layers retained), `src/features/VehicleMarketplace/components/VehicleMarketplace.tsx` (two hero-only edits: optional `price` passed to the hero, default eyebrow "FEATURED VEHICLE"). Tests/validators: `PremiumHero.test.tsx` (+4 tests), `PremiumHeroMobileLayout.test.ts` (re-pointed + 4 new contain/frame/clip/44px guards), `validate-home-hero-premium.mjs`, `validate-homepage-compact-layout.mjs` (re-pointed, coverage retained). New: `scripts/browser-certify-hero-20261201.mjs`, `scripts/fixtures/hero/*.svg` (8). No backend, schema, selection-rule, header, nav, inventory or other-section files changed. (This workspace is not a git repository, so scope was verified from the edit list above, not `git diff` — please run `git diff --stat` locally before committing.)

## 5. Real photograph testing — **BLOCKED**
`api.kayad.space` is refused by the environment's egress proxy and no inventory photographs exist in the repo. Not claimed. Additional evidence with **real raster files shipped in the repo** (not inventory): `kayard-nairobi-kicc.jpg` (1672×941 photograph with background), `kayard-land-cruiser-cutout.png`, `kayard-mercedes-gle-mobile.webp` at 390/768/1440 — full image visible, no distortion, all layout checks pass. **Action for owner:** run `node scripts/browser-certify-hero-20261201.mjs` against staging, or provide 8 representative inventory photos.

## 6–7. Generated fixtures & image-fitting behaviour
8 fixtures (wide busy, portrait, square, busy pickup, small subject, large subject, 4:3 hatchback, 21:9 sedan), each with red border/corner markers so any crop is visible. All 8 × 13 widths pass: complete photo inside frame, `contain`, no transform/mask/filter, frame height 150–370px, no overflow. Screenshots: `screenshots/fixture-*-390.png` and `-1440.png`.
Honest limits: the illustrative fallback still uses transparent cutouts (padded inside the plate); portrait photos leave wide symmetric side plates by design.

## 8–10. Desktop / tablet / mobile
Widths 320, 360, 375, 390, 414, 430, 768, 820, 900, 1024, 1280, 1440, 1750 plus 667×375, 844×390, 1024×600, 390×600, 360×560: no horizontal overflow, no overlaps (copy/frame/panel/controls/shortcuts), headline unclipped, shortcuts 4 × ≥44px, controls ≥44px. Landscape phones: hero is taller than the viewport (header + stack) but fully usable by scrolling; no clipping.

## 11. Carousel synchronisation
At 390 and 1440, stepping Next through all 8 records and wrapping, then Previous: image, title and price agree with the same record at every step. No new autoplay (slide unchanged for 6.5s). Pause/resume labelled. Clicking the featured photo opens that same record (`?vehicleId=h0`, dialog titled with its name) — stubbed API record. The single parent-owned index is unchanged. 24-vehicle carousel: controls stay inside the viewport at 320–1024.

## 12. Accessibility
axe: 26 screens, 0 violation groups; keyboard 10 checks, 0 failing; visible focus indicators; skip link. Photo button is the single focusable control (labelled, `aria-describedby` to the panel detail); panel is a mouse-only duplicate (`aria-hidden`, `tabindex=-1`); carousel section has `aria-roledescription`/label; reduced-motion rules present.

## 13. Test totals
Hero browser certification, **three consecutive full runs: 1629/1629, 1629/1629, 1629/1629** (0 failed). After those runs I strengthened one assertion (the listing-destination check previously could pass vacuously); the non-matrix sections were re-run on the final harness: 173/173. The width×fixture matrix is unchanged since the three runs. Vitest: **249 files, 2180 passed, 1 skipped**. Legacy mobile-nav 91/91; mobile-menu 265/265; dock clearance 64/64.

## 14. Validators
356 pass, 3 fail — all **environmental**, none hero-related: `validate-communications-provider-certification` (email/SMS credentials), `validate-live-runtime` (Supabase keys), `validate-local-supabase` (Docker). Two hero validators were stale and re-pointed to the new stylesheet with coverage retained. Not reconciled: legacy `scripts/browser-audit-hero.mjs` (old selectors; superseded by the new certification).

## 15. Build / type-check
`tsc --noEmit` clean; `vite build` succeeds.

## 16. Screenshots
`screenshots/`: 390, 430, 768, 820, 900, 1024, 1440, 1750 compositions; fixture gallery; raster-asset shots; image-error and no-inventory states; landscape and short-height. Real-inventory vehicle/listing screenshot: BLOCKED (see §5).

## 17. Outstanding
Real-inventory certification (BLOCKED); physical devices (not performed); legacy non-showcase `PremiumHero` layout now exercised only by unit tests; stale `browser-audit-hero.mjs`; commit/PR left to you.
