# KAYARD KE: EXECUTION PROMPT FOR THE DATABASE-CONNECTED CLAUDE CODE SESSION

You are working in the local KAYARD KE repository (`C:\Users\hp\Desktop\KAYARD-KE`, GitHub `Themugo/KAYARD`) with access to the hosted Supabase project `ubvgixwhfybbyjuvxboj` (Central EU, Frankfurt). A previous session (no database access) prepared code, a migration and read-only probes. Your job is to verify them against the REAL database, apply what is needed, finish the remaining test repair, and prepare the release. Work in the order below. Do not skip a gate.

## Hard rules (never break)
- Never print, log, commit or paste: database passwords, service-role keys, access tokens, API secrets. Never put them in files or chat. Use the existing environment/CLI login.
- Do not reset the database password unless a login error proves it is wrong.
- Never run unrestricted `supabase db push`. Never apply all migrations blindly. Never hand-edit `supabase_migrations.schema_migrations` to fake history (`migration repair` is allowed only AFTER the SQL was genuinely applied).
- Never: disable RLS, drop tables/columns, delete production data, bulk-update status, rename `kayard_*` production objects, force-push, `git reset --hard`, `git clean -fd`, blanket `--ours/--theirs`.
- Do not weaken tests, validators, RLS, grants or permission checks to get green.
- Do not claim a check passed unless you executed it and saw the output. Separate VERIFIED from UNVERIFIED in every report.
- `main` accepts squash/rebase only (no merge commits). A push to `main` deploys to production (Render backend, Vercel frontend). Work on a branch and open a PR. Backend deploy precedes frontend deploy.
- STOP and ask the owner for explicit approval before: applying any migration to hosted, any data backfill/UPDATE/DELETE on hosted, changing RLS/grants, changing production secrets, merging to `main`.

## Context you must read first
`docs/database-remediation/*` (esp. HOSTED-APPLY-RUNBOOK.md, PRODUCTION-READINESS-AND-RELEASE-DECISION.md, FULL-VERIFICATION-AND-REGRESSION-REPORT.md), `KAYARD-PRODUCTION-IDENTITY-AND-DATABASE-RECONCILIATION-20261211.md`, `supabase/preflight/*`.
Canonical model: Personal Account = role `user` (buys and sells, one UUID); `dealer` is a separate business identity needing approval; staff roles unchanged; `broker`, `individual_seller`, `buyer` are retired roles.

## PHASE 1: Read-only inspection of the hosted database (no approval needed, SELECT only)
1. Confirm you are on project `ubvgixwhfybbyjuvxboj`. Record migration history (`supabase_migrations.schema_migrations`) vs the files in `supabase/migrations` (list only missing/extra versions).
2. Run `supabase/preflight/20261211_kayard_database_contract.sql` (16 checks) and `supabase/preflight/HOSTED_MIGRATION_RECONCILIATION_READONLY.sql`. Save outputs under `docs/database-remediation/evidence/` (no secrets).
3. Verify: `users.role` = `profiles.role` for every account; role CHECK constraints contain no retired roles; registration RPC `kayard_register_identity_atomic` rejects retired roles; no function/policy/trigger/view definition uses `individual_seller`/`broker` in authorization logic; no orphaned listings/offers/leads/conversations/escrows/images; staff roles intact; dealer approval agreement across `users.status`, `users.access_state`, `dealers.approved`, `dealers.is_suspended`, `dealer_verifications`.
4. Listing path: confirm columns exist on `cars` (`creation_idempotency_key`, `creation_request_hash`, `listing_number`, `sold_at`) and `users` (`access_state`, `deletion_state`), and functions `kayard_create_dealer_listing_atomic`, `gov__dealer_may_publish`. Also check the featured-campaign tables.
5. Pull the Render log line `CREATE ERROR` (or reproduce the dealer listing failure) to learn what caused the earlier `42703` (undefined column) with quote reference `L-mxil8cwl-42703`.
6. Write `docs/database-remediation/HOSTED-INSPECTION-RESULT.md`: every finding VERIFIED with the query used, plus discrepancies.
Gate: present the findings and the exact SQL you intend to apply. Wait for owner approval.

## PHASE 2: Apply only what is missing (after approval)
- Take/confirm a backup or PITR first.
- Expected: only `supabase/migrations/20261214100000_unverified_account_lifecycle.sql` is new (additive: columns `users.email_bounced_at`, `users.email_bounce_reason`, 5 service_role-only functions). Apply any other migration ONLY if Phase 1 proves it missing, one at a time in timestamp order, reviewing its SQL first; data-changing backfills (`20261209110000`, `20261211100000`) need a dry-run count and separate approval.
- After each: run `supabase/preflight/POST_APPLY_VERIFY_20261214100000.sql` (and the 16-check contract); all must be true. Then `supabase migration repair --status applied <version> --linked`. Do not run `supabase db push`; note `20261213100000_gov_slice3_private_draft_inventory.sql` is an old candidate whose objects already exist on hosted.
- Log every step in `docs/database-remediation/DATABASE-MIGRATION-EXECUTION-LOG.md` (time, SQL file, result). Rollback files are in `supabase/rollbacks/`.
- Review the dry-run output of `kayard_unverified_candidates(6, 200)` with the owner BEFORE the backend cleanup job is deployed (it removes unverified, never-active signups older than `UNVERIFIED_ACCOUNT_TTL_HOURS`, default 6; disable with `UNVERIFIED_ACCOUNT_CLEANUP_ENABLED=false`).

## PHASE 3: Finish the repair of failing tests (local, no approval)
State when handed over: frontend `tsc` 0 errors, vitest 256/256 pass, build OK. Backend `tests/regression` + `registrationRemediation`: 91 failing in 24 suites, all pre-existing in the consolidation ZIP and tied to the retired role model (my changes added 0 new failures). Largest: phase13dDealerIsolation 27, stage5RegistrationAndLifecycle 9, stage5aOwnerIdentityBootstrap 7, unifiedPersonalAccountParity 7, stage1ListingWriteBoundaries 6, listingCreationIdempotency 5, phase13eSellerCapability 5, maintenancePolicyMatrix 4, maintenanceEnforcementPolicy 3, dealerWorkspaceDelegation 3.
- For each failure decide: stale test (rewrite to the canonical model, keeping the intent: e.g. retired role registration is rejected 400 `UNSUPPORTED_ACCOUNT_TYPE`; capability payload is `personal.buying/selling`; dealer approval requires ALL records to agree; listing creation must upload to Cloudinary before commit, mock `uploadMultiple` and `CLOUDINARY_*`) OR real defect (fix the code in place). Never delete or `skip` tests.
- Then run: `npm ci`, `npx tsc --noEmit`, `npx vitest run`, `npm run build`, all `validate:*` scripts that exist, `node scripts/validate-supabase-migrations.mjs`, `node scripts/validate-migration-hygiene.mjs`, backend `NODE_OPTIONS=--experimental-vm-modules npx jest` per directory (including `integration` and `journeys` now that a database exists, against a staging branch/copy, not production).
- Review one behaviour with the owner: `mapBackendCarToVehicle` keeps only `https://` photo URLs, which hides any historical relative/`http://` photos. Query hosted `cars.images` for such URLs and report the count; do not change data.

## PHASE 4: Real-system acceptance (no mock data in production; use a staging branch or clearly tagged test accounts that you delete afterwards in a transaction)
Personal Account: register, verify, browse, enquire, save, create draft, upload multiple photos, publish per policy, receive and answer enquiry, same UUID for buying and selling, no dealer/staff access. Dealer: pending (draft only, cannot publish, direct API blocked), approved (full workspace after session refresh), rejected, suspended. Staff: each role's permissions unchanged. Unverified signup: bounced or expired account is released and the email can register again. Dealer listing creation with photos end to end; confirm no `42703`. Record only what you actually ran.

## PHASE 5: Release (needs owner approval at each gate)
1. Branch → commit → push branch → PR → "Squash and merge" (no merge commits).
2. Deploy backend (Render) first; verify authenticated API responses (`/api/v1/auth/me`, `GET /api/admin/listing-readiness`, `GET /api/admin/unverified-accounts`).
3. Then deploy frontend (Vercel); smoke-test the dealer listing flow.
4. Update `docs/database-remediation/PRODUCTION-READINESS-AND-RELEASE-DECISION.md` with READY / NOT READY and the evidence.

## Deliverables
Updated repo on a PR branch; `HOSTED-INSPECTION-RESULT.md`, `DATABASE-MIGRATION-EXECUTION-LOG.md`, updated verification and release reports; final status listing VERIFIED vs UNVERIFIED items and anything still pending approval. Never claim production success without evidence.
