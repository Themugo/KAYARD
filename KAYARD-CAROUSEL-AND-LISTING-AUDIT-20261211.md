# Carousel flow and dealer listing audit — 2026-12-11

## Dealer listing 500 (root cause found by testing against the real cars table)
- The app allowed a dealer to publish when verification was approved even if users.status was still "pending". The database guard (gov__cars_publish_guard / gov__dealer_may_publish) requires users.status='approved' AND access_state='active'. The insert was refused (42501) and fell into the generic 500 "server problem".
- Fix (backend/controllers/carController.js): the same rule is checked before choosing a status; an account the guard would refuse is saved as a private draft (allowed by governance) with savedAsDraft:true instead of failing. Governance is not loosened.
- Database governance errors now return clear 4xx codes, not 500. Real 500s carry a reference (matches the CREATE ERROR log line), shown to the dealer.
- Tests added in backend/tests/regression/listingAuditHardening.test.js (18/18).
- Multipart: the explicit multipart declaration is restored (axios 1.20 clears it in browsers; Node/jsdom need it). Fixes 3 tests that failed on the supplied zip.

## Carousel not flowing
- Hover/keyboard-focus pause no longer sticks after a mouse click (focus pause only for keyboard focus).
- Reduced-motion visitors still rotate (slide change is instant; pause control always present).
- Rotation on/off is the admin switch + mode; time per car is per car (fallback: global, then 6.5 s). A global value of 0 still means no rotation unless a car has its own time.
- Admin: new "Screen time per car (seconds)" list for every car in the hero (HomePageAdminPanel), saved with Save hero presentation; backend already stores displaySeconds per car (3–60 s).
- Tests: two cars advance on their own timer; per-car time keeps rotation on when global=0; admin switch still stops it.

## Remaining items closed (2026-12-11, second pass)
- Hero tests/validators: they asserted the earlier design (286px frame, no frame, unmasked image, canvas edge analysis). The approved window design (318px frame, 72px rail, 1px teal outline, shallow four-edge alpha fade on photographs, no canvas sampling) is now what they assert; each updated check still asserts a concrete rule. PremiumHero.test, PremiumHeroMobileLayout, hero-admin-control, homepage-compact-layout, stage35-home-hero-pair, vehicle-presentation-compliance all pass.
- The car-to-car fade/slide transition (kk-hero-showcase-slide-in, opacity + 14px offset, off under reduced motion) was missing from the approved CSS and is restored inside the fixed frame (no size change).
- validate-hero-admin-control: the "heroRotationMs appears 6 times" count heuristic replaced by a semantic check (admin switch, global seconds, per-car displaySeconds).
- validate-listing-submission-reliability: 2 checks updated to the verified multipart contract (8/8).
- Multipart declaration restored in httpClient/vehicleApi (axios 1.20 clears it in browsers).

## Checks run (final)
- tsc 0 errors; vitest 256/256 files, 2266 passed, 1 skipped; build OK.
- Validators passing: approved-hero-window, hero-admin-control, homepage-compact-layout, stage35-home-hero-pair, vehicle-presentation-compliance, listing-submission-reliability, homepage-*, hero-mobile-assets, frontend-runtime-contracts, code-splitting, dealer-modal-convergence, supabase-migrations.
- Backend jest by directory, all passing: admin, auction, auth, communications, escrow, inspection, onboarding, payments, phase10, reconciliation, registrationRemediation, regression (182 suites, 3204 tests), resilience, security, stage5c, stage5c1, support, transactions, utils, validation. rehearsal skipped by design (21 tests).
- Not run: backend integration/journeys (need a live database/PostgREST), top-level backend test files, live API/browser journeys, hosted database, Cloudinary upload.
