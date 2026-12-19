# KAYARD KE — Source Repair & Verification Report
**Date:** 10 December 2026  
**Basis:** Uploaded full project archive `KAYARD-KE-FULL-UPDATED-APPROVED-HERO-20261210(1).zip`

## Source corrections made

### 1. Featured-vehicle selection and rotation
- Unified the selection gate so the saved `heroFeaturedMode` and the presentation-level `vehicleSource` cannot contradict each other and silently hide the selected vehicles.
- Replaced the repeating interval for the featured-vehicle carousel with a one-shot timer. Each vehicle gets a fresh dwell period; the next vehicle's timer begins only after the active index changes.
- Kept the existing `VehicleMarketplace` as the sole carousel owner and preserved the approved `PremiumHero` composition, source precedence, vehicle/photo/details pairing, pause-on-hover/focus, manual arrows/dots, and reduced-motion behavior.
- Removed the fixed post-interaction eight-second timer suppression that could make a short rotation period appear stuck after user interaction.

### 2. Independent screen time per featured vehicle
- Added `displaySeconds` to each vehicle's existing admin-managed `heroCardContent` entry. It uses the existing protected platform configuration save/read path; no new database table or listing mutation is introduced.
- Added an admin control in the existing per-vehicle hero-copy editor. It accepts 3–60 seconds and displays the global rotation duration when no per-vehicle override is saved.
- Added matching server-side validation/clamping and client-side duration resolution. Blank/invalid values inherit the global duration; global rotation-off remains authoritative.
- Synchronized the legacy hero headline/copy slide index to the active vehicle index and removed its separate auto-rotation timer, so per-vehicle dwell times cannot leave unrelated copy rotating on a different cadence.
- Added unit coverage for fallback, independent values, clamping, and disabled rotation, plus backend validation coverage.
- Fixed the production optional-integration validator's test-only signing-secret fixtures: repeated-character fixtures were now rejected by the production entropy check, causing a false failure. The fixtures now use sufficiently varied test strings; production secret policy is unchanged.

### 3. Dealer listing failure handling
- Confirmed that listing creation requires all three Cloudinary settings when photo files are submitted. A missing image-storage configuration previously returned a generic HTTP 500.
- Changed that specific known configuration failure to HTTP 503 with code `MEDIA_STORAGE_UNAVAILABLE`, and added a clear dealer-facing message. The listing is not inserted in this branch; uploaded temporary files are cleaned by the existing error middleware and the form keeps the dealer's entered values and selected files.
- Added the three required Cloudinary variable names to `backend/.env.example`; the production environment validator already requires them, but the backend template previously omitted them.
- Preserved authentication, seller/dealer authorization, verification, subscription entitlements, server validation, upload type/magic-byte checks, and idempotency. No security or entitlement gate was bypassed.

## Verification performed in this environment

| Check | Result |
|---|---|
| Uploaded ZIP integrity (`testzip`) | PASS |
| `node --check` — changed backend controller and hero validator modules | PASS |
| Direct backend `validateHeroCardContent` duration assertions | PASS |
| `validate-approved-hero-window.mjs` | PASS — 9/9 |
| `validate-deployment-readiness.mjs` | PASS |
| `validate-backend-runtime-contracts.mjs` | PASS — 14/14 |
| `validate-production-backend.mjs` | PASS — 12/12 |
| `validate-homepage-convergence.mjs` | PASS |
| `validate-production-optional-integrations.mjs` | PASS — 4/4 |

## Verification limitations / release gates

- This archive has no `node_modules`; the full frontend TypeScript/Vite build and Vitest/Jest suites could not be run here.
- The available runtime is Node `v22.16.0`; this repository explicitly requires Node `>=22.22.2`. Do not lower the project engine requirement to accommodate the older runtime.
- The full `validate-release.mjs` gate could not start because the TypeScript package is not installed in this extracted archive.
- The live dealer failure cannot be certified without the production API response and backend logs for the failed request. In particular, the actual deployed Cloudinary/Supabase/Redis configuration and database/RPC state are outside this ZIP.
- Two historical hero CSS validators (`validate-home-hero-premium.mjs` and `validate-vehicle-presentation-compliance.mjs`) report expectations for older hero geometry/masking conventions. The current approved-window validator passes; these historical checks were not used as a reason to rewrite the approved visual design.
- Production deployment, database migrations, image upload completion, and real browser flows still require execution against the target staging/production environment. No live deployment was triggered.

## Required local verification before push/deploy

Use Node `>=22.22.2`, then from the project root run:

```cmd
npm ci
npm run lint
npm run test
npm run build
npm run validate:approved-hero-window
npm run validate:deployment-readiness
npm run validate:backend-runtime-contracts
npm run validate:production-backend
```

For the dealer journey, test with an approved dealer account that has the required listing entitlement, one valid photo, and configured Cloudinary storage. Confirm the listing is created once, the media job completes, the photo becomes a Cloudinary URL, and the listing appears in dealer inventory and public featured inventory. Also test a deliberately missing/invalid media configuration in a non-production environment and confirm the UI shows the actionable 503 message without creating a listing.

**Important:** The code repair package is not a claim that the live environment has been fixed. If the 503/500 persists after deployment, capture the failed request's HTTP status, response JSON (redact tokens), timestamp, and matching backend log entry. Never share API keys, service-role keys, JWT secrets, or Cloudinary secrets.
