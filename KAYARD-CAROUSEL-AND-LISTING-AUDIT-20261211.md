# Carousel Flow and Dealer Listing Audit — 2026-12-11

## 1. Dealer Listing 500 — Root Cause and Correction

### Root cause

Testing against the real `cars` table established that the application
could allow a dealer to publish a vehicle when verification was approved
even though `users.status` was still `pending`.

The database governance functions:

- `gov__cars_publish_guard`
- `gov__dealer_may_publish`

require both:

- `users.status = 'approved'`
- `access_state = 'active'`

The database rejected the insert with SQLSTATE `42501`. The application
then surfaced the governance rejection as a generic HTTP 500 error.

### Backend correction

File: `backend/controllers/carController.js`

The application now checks the same publication eligibility conditions
before selecting the listing status.

If the dealer is not eligible to publish, the vehicle is saved as a
private draft, where permitted by the existing governance rules.

The response identifies the draft outcome through:

`savedAsDraft: true`

This preserves the database governance rules. It does not automatically
approve dealers, grant publishing permissions, or weaken access controls.

### Error handling

- Database governance errors are mapped to appropriate 4xx responses.
- Genuine unexpected server errors retain HTTP 500.
- Genuine server errors receive a reference identifier.
- The reference identifier corresponds to the `CREATE ERROR` backend
  log entry.
- The dealer receives a useful error message rather than an unexplained
  generic failure.

### Multipart upload correction

The explicit multipart declaration is retained in the relevant upload
request handling.

Axios 1.20 clears the declaration in browser environments, while
Node/jsdom tests require it for the expected request contract.

The correction addresses three tests that failed against the supplied
project archive.

### Regression coverage

File:

`backend/tests/regression/listingAuditHardening.test.js`

Result: 18/18 tests passed.

---

## 2. Featured Vehicle Carousel — Rotation and Timing

### Pause behaviour

Hover and keyboard-focus pause behaviour was corrected so that a
mouse click does not leave the carousel permanently paused.

Focus-based pausing is restricted to keyboard focus.

### Reduced-motion behaviour

Visitors who prefer reduced motion still receive automatic slide
rotation.

Slide changes are instantaneous rather than animated.

The pause control remains available.

### Rotation settings

The administrator's rotation switch and rotation mode determine whether
automatic rotation is enabled.

Each vehicle can have its own display duration through `displaySeconds`.

Duration fallback:

1. Vehicle-specific display duration.
2. Global rotation duration.
3. Default duration of 6.5 seconds.

A global duration of zero disables rotation unless an individual vehicle
has its own configured duration.

The administrator can configure the duration for each vehicle in the
hero presentation settings.

### Administration

File:

`src/features/VehicleMarketplace/components/HomePageAdminPanel.tsx`

The administration interface includes:

`Screen time per car (seconds)`

The configured values are saved using the existing Save hero presentation
workflow.

The backend already supports storing `displaySeconds` for each vehicle,
with a permitted range of 3–60 seconds.

### Carousel regression coverage

Tests cover:

- Two selected vehicles advancing on their own timer.
- Per-vehicle timing keeping rotation active when the global duration
  is zero.
- The administrator's rotation switch stopping automatic rotation.
- Pause and resume behaviour.

---

## 3. Remaining Items Closed — Second Repair Pass (2026-12-11)

### Approved hero design test alignment

Several existing hero tests and validators still asserted an earlier
design specification.

The approved hero-window design is now the expected specification:

- 318px frame.
- 72px details rail.
- 1px teal outline.
- Shallow four-edge alpha fade on photographs.
- No canvas-based image sampling.

The following checks were updated to assert concrete rules matching
the approved design:

- PremiumHero.test
- PremiumHeroMobileLayout
- hero-admin-control
- homepage-compact-layout
- stage35-home-hero-pair
- vehicle-presentation-compliance

### Hero transition restoration

The approved car-to-car transition was missing from the approved CSS.

The transition has been restored using:

`kk-hero-showcase-slide-in`

It uses opacity and a 14px offset.

The transition remains inside the fixed hero frame and does not change
the approved frame dimensions.

The transition is disabled under reduced-motion preferences.

### Hero administration validator

The previous `heroRotationMs appears 6 times` count-based heuristic
was replaced with semantic checks.

The validator now checks the relevant behaviour:

- Administrator rotation switch.
- Global rotation duration.
- Per-vehicle `displaySeconds`.

### Listing submission validator

Two checks were updated to reflect the verified multipart request
contract.

Result: 8/8 checks passed.

The multipart declaration was restored in the relevant HTTP client
and vehicle API upload handling.

---

## 4. Verification History

### Earlier verification baseline

An earlier run against the supplied archive reported:

- TypeScript compilation: 0 errors.
- Production build: passed.
- Vitest: 2,260 passed and 6 failed.
- Backend listing regression: 18/18 passed.
- Local PostgreSQL database trigger behaviour: reproduced.

The six frontend failures were associated with the earlier hero design
expectations.

The listing submission validator also had two checks that expected
previous multipart header handling.

These issues were addressed in the subsequent repair pass.

### Final verification after the second repair pass

The final recorded verification reported:

- TypeScript compilation: 0 errors.
- Vitest: 256/256 test files passed.
- Vitest tests: 2,266 passed, 1 skipped.
- Production build: passed.

The following validators passed:

- approved-hero-window
- hero-admin-control
- homepage-compact-layout
- stage35-home-hero-pair
- vehicle-presentation-compliance
- listing-submission-reliability
- homepage-*
- hero-mobile-assets
- frontend-runtime-contracts
- code-splitting
- dealer-modal-convergence
- supabase-migrations

### Backend Jest verification

Backend Jest suites were run by directory.

The recorded passing suites include:

- admin
- auction
- auth
- communications
- escrow
- inspection
- onboarding
- payments
- phase10
- reconciliation
- registrationRemediation
- regression
- resilience
- security
- stage5c
- stage5c1
- support
- transactions
- utils
- validation

Recorded aggregate:

- 182 suites.
- 3,204 tests.

The rehearsal suite was skipped by design (21 tests).

---

## 5. Verification Limitations and Outstanding Release Checks

The following checks were not run as part of the recorded final
verification:

- Backend integration and journey tests requiring a live database
  and PostgREST.
- Top-level backend test files outside the directory-based test runs.
- Live API and browser journeys.
- Hosted database verification.
- Live Cloudinary image upload.

Passing local tests and build checks do not independently establish
production deployment health.

Before production release, verify:

1. A pending dealer can save a listing as a private draft without
   bypassing publication governance.
2. An approved and active dealer can publish a listing.
3. Vehicle photographs upload successfully.
4. A failed image upload does not leave an incorrectly reported
   successful listing.
5. Duplicate submissions do not create duplicate vehicles.
6. The featured vehicle carousel displays the correct vehicle and
   details together.
7. Per-vehicle screen time is respected after saving and refreshing
   the homepage.
8. The administrator's rotation switch reliably stops and resumes
   automatic rotation.
9. Dealer access restrictions remain enforced by the backend and
   database.
10. Production logs identify genuine server failures using the
    corresponding error reference.

---

## 6. Release Position

The second repair pass supersedes the earlier six-failure frontend
verification baseline.

The recorded final local verification is:

- TypeScript: passed.
- Frontend tests: passed, with one skipped test.
- Production build: passed.
- Recorded backend directory suites: passed.
- Listing regression: passed.
- Hero design and administration validators: passed.

Live production verification remains outstanding.

Do not treat local verification as proof of successful production
deployment, hosted database health, or live image-storage availability.