> **Evidence rule.** Everything marked LOCAL was executed in a sandbox on a fresh PostgreSQL 16 replay. Everything marked HOSTED is **BLOCKED / UNKNOWN**: the sandbox cannot reach Supabase (DNS fails; the HTTPS proxy returns 403 for the project host), so the hosted database was **not inspected** and nothing below claims otherwise.

# Verification and regression

# Results (executed 2026-12-12 on the Personal Account consolidation tree; nothing here was run against hosted Supabase or a browser)

## Frontend
- `tsc --noEmit`: 0 errors (1 pre-existing error fixed: `vehicleApi` sellerType value).
- `vitest run`: 256/256 files, 2270 passed, 1 skipped. (Your ZIP as received: 23 files / 70 tests failing; see below.)
- `npm run build`: OK.
- Validators PASS: personal-account-identity-consolidation, dealer-approval-business-access, dealer-onboarding-readonly-draft, dealer-workspace-navigation, media-delivery-performance, personal-account-unification (22/22 + sub-suites), personal-seller-lifecycle, dealer-modal-convergence, registration-role-matrix, supabase-migrations, migration-hygiene, listing-submission-reliability, approved-hero-window, production-host-contract. `validate:dealer-auth-navigation` does not exist in package.json (not run).

## Database (LOCAL fresh PostgreSQL 16 only)
- Full replay of all migrations: 0 failures AFTER one fix (below). New migration applies and re-applies cleanly.
- Retired roles: no public function definition references `individual_seller` or `broker`; registration RPC rejects both.
- Unverified-account purge/bounce/blocker tested on the replay.
- HOSTED: not inspected from this environment.

## Backend (jest)
- admin 57, auth 19, communications 10 passing; targeted new suites (unverified lifecycle, listing readiness) passing.
- `tests/regression` + `registrationRemediation`: 3234+ passed, 91 failed (your ZIP as received: 126 failed). **My changes introduced 0 new failures** (same-test comparison against the pristine ZIP).
- Remaining 91 failures are in 24 suites that still encode the pre-consolidation model (separate private-seller identity, `buyer`/`privateSeller` capability aliases, role downgrade instead of rejection, old media upload mocks, maintenance policy matrix). They need deliberate rewrites against the canonical model; they were NOT deleted or skipped. Largest: phase13dDealerIsolation 27, stage5RegistrationAndLifecycle 9, stage5aOwnerIdentityBootstrap 7, unifiedPersonalAccountParity 7, stage1ListingWriteBoundaries 6 (timeouts), listingCreationIdempotency 5, phase13eSellerCapability 5.
- Not run: `integration`, `journeys` (need live DB), `escrow/inspection/auction/...` directories were run in earlier rounds on the previous tree but not re-run on this one; browser acceptance tests were NOT run.

## Defects found in the received ZIP and fixed
1. Fresh migration replay failed at `20261211143511` (function default clash): added `DROP FUNCTION IF EXISTS` for the exact signature (no-op on hosted).
2. `/admin/dashboard` referenced removed variable `individualSellers` (ReferenceError).
3. `DealerOnboarding.jsx` treated `users.status='approved'` of a Personal Account as dealer approval.
4. `vehicleApi` emitted sellerType `Personal Seller`, breaking VehicleCard, TrustBadgeMatrix, escrow and showroom routing (contract is `Private Seller`).
5. `getPostAuthPath` sent a session with an unknown/retired role to the requested admin URL.
6. Stale dealer test fixtures lacked `dealerApprovalStatus`, so approved dealers appeared locked; stale validators and tests for retired roles updated to the canonical model.

## Behaviour to review (not changed)
- `mapBackendCarToVehicle` keeps only `https://` photo URLs: any historical relative or `http://` photo is no longer shown.
