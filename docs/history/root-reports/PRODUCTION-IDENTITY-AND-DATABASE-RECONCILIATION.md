# KAYARD KE — Production identity, listing and Supabase reconciliation

**Date:** 2026-12-11  
**Source baseline:** `KAYARD-KE-MERGED-FINAL-20261211-DATABASE-MIGRATION-PREPARED (1).zip` overlaid with `KAYARD-KE-ONBOARDING-BUSINESS-FLOW-CORRECTIONS-20261211.zip`.  
**Hosted project:** `ubvgixwhfybbyjuvxboj` (KAYARD KE, eu-central-1, PostgreSQL 17.6).  
**Scope:** source alignment, listing-write contract repair, governance publication guard, limited database privilege hardening and read-only schema reconciliation. Existing records and business flows preserved.

## Executive result

The production Supabase project was reachable and inspected directly. Two concrete source/database contract gaps were found and corrected in the hosted database:

1. `backend/utils/atomicTransactions.js` called `kayard_create_dealer_listing_atomic` with four arguments, including `p_request_hash`; production only had the older three-argument function. In addition, `public.cars` lacked `creation_idempotency_key` and `creation_request_hash`, even though the newer source uses them for replay-safe listing writes. The missing columns, check constraint, unique owner/key index, immutability trigger and four-argument RPC were added. The three-argument overload was retained for rolling compatibility.
2. The current backend/source included the dealer private-draft governance integration (`gov_publish_listing` and `gov__dealer_may_publish`), but those objects and the `trg_gov_cars_publish_guard` trigger were absent from the hosted database. The approved/active dealer eligibility function, private-draft insert/update guard, explicit owner publish RPC and service-role-only grants were installed.

A third security issue was found in the Supabase security advisor: seven trigger functions and one purchase-transition `SECURITY DEFINER` RPC were directly executable by `anon`/`authenticated`. Direct execution was revoked; the application purchase-transition RPC remains executable by `service_role`, and trigger firing is preserved.

## Source changes prepared

- `backend/server.js`: removed legacy Kayard Vercel origin allow-list entries and replaced the old Vercel origin regex with the exact canonical `https://kayard.co.ke` / `https://www.kayard.co.ke` host pattern. This applies to both Express CORS and Socket.IO CORS. Environment-configured frontend/custom origins remain supported.
- `scripts/validate-production-host-contract.mjs`: updated assertions and pass wording to test canonical KAYARD origins and reject the retired Kayard aliases.
- Added source migration `20261211143511_kayard_listing_idempotency_contract_reconciliation.sql` matching the hosted listing idempotency repair, including the compatibility overload.
- Added source migration `20261211143619_gov_slice3_private_draft_inventory_reconciliation.sql` recording the hosted private-draft governance implementation. The original candidate migration `20261213100000_gov_slice3_private_draft_inventory.sql` is retained as historical/candidate source; reconcile its pending local status before the next CLI migration push so it is not unexpectedly replayed.
- Added source migration `20261211144354_kayard_revoke_public_trigger_rpc_execution.sql` matching the hosted privilege hardening.
- Added `supabase/tests/kayard_listing_contract_smoke.sql`, a disposable-database transactional smoke test proving an unapproved dealer draft cannot be moved to a public state.

## Live database findings

### Listing contract before correction

- `public.cars` did not contain `creation_idempotency_key` or `creation_request_hash`.
- The unique owner/idempotency index and immutability trigger were absent.
- The three-argument `kayard_create_dealer_listing_atomic(uuid,jsonb,text)` existed; the four-argument `(uuid,jsonb,text,text)` overload did not.
- `listing_entitlement_reservations` existed, so its established reservation model was retained.

### Governance contract before correction

- `users.access_state`, the `cars_status_check` constraint including `draft`, dealer profiles, dealer verification records and audit-log columns existed.
- `gov__dealer_may_publish`, `gov_publish_listing` and `trg_gov_cars_publish_guard` were absent.
- Live users: 8; `auth.users`: 0; `public.cars`: 2; `public.dealers`: 4; `public.dealer_verifications`: 2.
- No existing listing rows were changed by these migrations.

### Post-correction verification

- Both three- and four-argument dealer listing RPC overloads exist.
- `creation_idempotency_key` and `creation_request_hash`, their check constraint, unique index and immutable-key trigger exist.
- `gov__dealer_may_publish`, `gov_publish_listing` and the car publication guard trigger exist.
- Service role can execute the intended RPCs; `anon` cannot execute the listing or publish RPCs.
- The seven trigger functions are no longer directly executable by `anon`; purchase-transition RPC is service-role-only.
- Transactional smoke test: a pending dealer can create a private draft, but the database rejects moving it to `available`. Test user and listing were removed; post-cleanup test-user count was zero.
- Existing production records remained at 8 users and 2 cars.

## Legacy identity disposition

Removed from active backend CORS:
- `https://kayad-space.vercel.app`
- `https://kayad-space-themugos-projects.vercel.app`

The deleted Render custom domain `api.kayad.space` is no longer configured in the live Render service (owner-reported). The canonical public/API route remains `kayard.co.ke` / `api.kayard.co.ke`.

Intentionally preserved; do not globally replace:
- `kayard_*` SQL function/trigger names: persisted database/API contracts with existing dependencies.
- `kayard.sid` session cookie name and `kayard_sid*` browser storage keys: changing them without a dual-read/session migration can log users out or split analytics sessions.
- Existing Cloudinary `kayard/...` folder/public IDs: persisted media references in vehicle, chat, inspection and branding records. New-folder migration must be a separate backfill/dual-read project; existing media URLs must continue resolving.
- `kayad-backend-staging.onrender.com`, staging Vercel/Redis identifiers and staging callbacks in `render-staging.yaml` / `vercel-staging.json`: coordinated staging topology; not renamed because actual provider resource ownership/hostname was not inspected.
- Historical audit evidence, migration provenance, fixtures and old domain strings in diagnostic captures.

## Validation performed

Passed:
- `node --check` on changed backend JavaScript and validator modules.
- `scripts/validate-production-host-contract.mjs`.
- `scripts/verify-migration-integrity.mjs` (253 migration files inspected).
- `scripts/validate-supabase-migrations.mjs` (253 unique migration versions).
- `scripts/validate-database-contract-alignment.mjs` (8/8).
- `scripts/validate-listing-submission-reliability.mjs` (8/8).
- `scripts/validate-dealer-approval-business-access.mjs` (15/15).
- `scripts/validate-deployment-readiness.mjs`.
- Live SQL checks for migration objects, RPC signatures, function grants and dealer publication guard.

## Remaining blockers — not certified

1. Full PostgreSQL replay of all 253 source migrations was not run. The local migration directory includes a later candidate `20261213100000_gov_slice3_private_draft_inventory.sql` while the hosted applied migration is recorded as `20261211143619`; reconcile this before running `supabase db push`.
2. The full Jest/Vitest suites, frontend TypeScript/build, browser tests and end-to-end live multipart image upload were not run in this environment. The user's prior environment report noted Node 22.16.0 while the project requires at least 22.22.2, and dependencies were not installed in the audit runtime.
3. The listing idempotency RPC was verified by signature/grants and its schema was installed, but no real paid dealer listing was created. Subscription entitlement, Cloudinary upload completion, media recovery worker and customer-facing image rendering still need a staging run.
4. Supabase Auth is not yet the identity authority: `auth.users` remains 0 while the application has 8 `public.users` and 8 `public.user_auth` rows. The auth-link migration is preparation only; do not imply authentication consolidation is complete.
5. Security advisor still reports 143 RLS-enabled tables with no policies (INFO; service-role backend architecture may be intentional but needs per-table access-path review), 12 functions with mutable search paths, and one extension in `public`. These require a separate reviewed hardening pass; no blanket policies were added.
6. Production Render/Vercel environment variables, Cloudinary credentials, provider callbacks and DNS were not changed or independently inspected. Do not remove the Render-generated `kayad-backend.onrender.com` hostname until all references and provider routes are checked.

**Release status: NOT CERTIFIED.** The two identified listing/governance database contract gaps and the direct SECURITY DEFINER execution exposure were corrected and verified. A complete production release still requires staging replay, full test/build/browser validation and a successful live dealer listing with images.
