# KAYARD KE homepage hero - independent release-readiness audit (2026-12-07/08)

Scope: local only. No hosted DB access, no deploy, no commit/push. Device repo HEAD read once: `feat/dealer-onboarding-governance-20261207` @ `2539425d8` (a full `git status` timed out on the device, so the device working tree was NOT inspected; nothing was written to it).

## Verdict: CONDITIONAL PASS - not market-ready

Release-critical items still open are listed under "Conditions". Defects found during the audit and fixed (concrete, evidenced): see section 2.

## 1. Verified (label: LOCAL-RUN unless stated)
| # | Requirement | Result |
|---|---|---|
| 1 | Implementation matches two-zone desktop/tablet and compact mobile design | PASS - promo left; label/price/title/dealer/button/position/arrows grouped with the photo on the right (>=768); phone: promo, photo, details directly under it, 2x2 tiles; trust hidden on phones |
| 2 | All 14 widths inspected (320,360,375,390,414,430,768,820,1024,1280,1366,1440,1600,1920) | PASS - screenshots viewed in grouped sheets; evidence in docs/testing/evidence/hero-final (14 widths x real / synthetic bus / synthetic portrait / promo-no-vehicle) |
| 3 | Photograph whole, no crop/distortion/box | PASS - object-fit: contain, no filter/transform, measured image box = natural aspect; 364-case matrix 364/364 |
| 4 | Hard rectangular boundary | FOUND + FIXED: right edge of the photo was a hard vertical edge on tablet/desktop (step ~51 RGB levels at 820/1440/1920). After fix: 2-5 levels (L 0.2, R 2-5, T 3-8) |
| 5 | Fade subtle | PASS - fraction of vehicle (red) pixels visibly altered by the fade: 0.5% (390), 2.1% (820), 1.7% (1440/1920); mean change on those pixels 1.7-5.1 levels |
| 6 | Admin campaign lifecycle through the real admin UI (browser) | PASS - create (2 campaigns), pause, resume, edit order, public `/current` reflects each; rotation summary panel shows mode/duration/counts |
| 6b | Same via API incl. scheduling | PASS 22/22 once the invalid assumption was corrected: create x3, upcoming not in /current, pause/resume, reschedule upcoming->current, end-before-start rejected, end needs confirm, ended removed, history recorded, unauthenticated 401, delete; display order range is 1-99 (0 correctly rejected) |
| 7 | Admin-controlled order and duration | PASS - order edits change /current order and homepage slide order; homepage rotation interval measured 6.7 s vs 6.5 s configured |
| 8 | Real browser rotation | PASS - auto-rotation 1/3->2/3->3/3->1/3 with wrap, next/prev, pause holds for 9 s; at 1440 and 390 |
| 8b | Vehicle routing | PASS - View Listing on each of the 3 slides routes to that slide's vehicleId |
| 9 | Regression | PASS - full frontend suite 255 files / 2263 tests passed (1 skipped); typecheck exit 0; validators 13/13 and 10/10; tiles: Find a Car stays on / (opens inventory focus), Sell a Car -> /login (anonymous), Auctions -> auctions view, Verified -> inspections, at 1440/820/390 |
| 10a | Accessibility | PASS (automated only) - axe-core wcag2a/aa/21aa + best-practice on the hero: 0 violations at 1440/820/390; no hero control smaller than 24 px |
| 10b | Image performance | PASS (partial) - hero image loading=eager, fetchpriority=high, decoding=async, intrinsic width/height set; real-photo test file 116 KB |
| 10c | Layout stability | FOUND + FIXED (see below); residual open |

## 2. Defects found and fixed during the audit
1. Hard right edge of the photo (tablet/desktop). Fix: right-edge alpha feather (9%).
2. Hero height changed when rotating between photos of different proportions (measured +77 px at 390, +63 at 320, +41 at 1024, +8 at 1440), shifting everything below. Fix: the frame keeps the tallest photograph height seen at the current width (no visible box). Re-measured: height constant across all slides at 1440/1024/820/390/320.
3. Promotional / no-vehicle state was a 596-845 px tall hero with a contrasting dark panel (a visible box). Fix: panel removed, silhouette hidden, compact two-zone (368/352/577 px).
4. Title wrapped as "CX-" / "5" at 360 px. Fix: smaller title below 375 px.
Tests updated: promo rule and the new stability rule are pinned in PremiumHeroMobileLayout.test.ts.

## 3. Conditions / unverified / open (release-critical unless stated)
- REAL PHOTOGRAPHS: only two real photographs exist (Mazda CX-5, 692x325, landscape). No real photographs of van, bus, lorry, pickup, tractor, portrait or square were available. Those categories were tested with synthetic fixtures only. NOT market-ready on that basis.
- Local seeded vehicle images are 70-byte stub PNGs; the live-homepage real-photo screenshots were produced by intercepting image requests in the browser (no DB change). Slide 1 (example.test image) renders the illustrative placeholder.
- Phone first-load layout shift: the hero is in a compact promo/empty state for ~250 ms before vehicle data arrives, then grows to its full height. Production build (vite preview) CLS: 1440 0.0995 (0.0665 is the site header, 0.033 hero/category strip), 820 0.0002, 390 0.17. The 390 value exceeds the 0.1 "good" threshold. A loading skeleton that reserves the vehicle height is the fix; not done (would be a design change). NOT PASS for phone first load.
- Reserving the tallest photo height leaves a modest blank band above/below wider photos on phones (visible as ~50 px between lead text and photo when a 1.5-ratio slide exists). Judgement call for the owner.
- Live homepage button reads "View Listing" (existing `listingLabel` default); your latest brief says "View Vehicle". The harness screenshots say "View Vehicle". Decide the wording; no change made.
- Not tested: real-device phones/tablets and Safari/Firefox (Chromium only); screen reader and keyboard-only walk-through beyond axe and tab order; prefers-reduced-motion behaviour; slow-network/Lighthouse performance; unauthorised non-admin user hitting admin routes in the browser (API returns 401 unauthenticated; non-admin role not exercised); campaign scheduling by time passing (only reschedule); admin Homepage -> Hero settings save round trip (the rotation checkbox/mode UI is covered by unit tests only); hosted environment (HOSTED-VERIFIED: none); backend jest suite (only heroPresentationValidation earlier, 12/12).
- Device repo `git status` not obtained (timed out); unrelated staged changes not inspected.

## 4. Protection rules
No hosted DB touched; local Postgres test campaigns created during the audit were deleted afterwards (the pre-existing FC1/FC3 test campaigns and the two UI-created campaigns for the Subaru and Nissan fixtures remain in the LOCAL database only). The three differing dealer test files (DealerTeamRolesPanel, DealerWorkflowWrites, StaffEmployment) are NOT in the ZIP.
