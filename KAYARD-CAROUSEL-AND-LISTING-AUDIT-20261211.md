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

## Checks run
- tsc 0 errors; build OK; vitest 2260 passed, 6 failed (see below); backend listing regression 18/18; DB trigger behaviour reproduced on local Postgres.
- Pre-existing, identical on the supplied zip (not caused by these changes): 6 hero tests (PremiumHero.test, PremiumHeroMobileLayout) and validators hero-admin-control, homepage-compact-layout, stage35-home-hero-pair, vehicle-presentation-compliance. They predate the approved hero rewrite's tests/CSS.
- scripts/validate-listing-submission-reliability.mjs: 2 checks (lines 8-9) expect the previous header handling; not changed (edit was blocked); update after review.
- Not run: live API/browser journeys, hosted database, Cloudinary upload.
