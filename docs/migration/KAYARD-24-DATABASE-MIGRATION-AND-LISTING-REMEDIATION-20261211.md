# KAYARD — Database migration and listing remediation handover

Date: 2026-12-11  
Baseline: `KAYARD-KE-MERGED-FINAL-20261211-FULL-AUDIT-RECONCILED.zip`

## Scope

This pass reconciles the repository's database migration contracts for vehicle listing creation, dealer publishing, listing lifecycle, governance state, and migration verification. It does not claim that a hosted Supabase database was migrated.

## Confirmed source contracts

- `20261121160000_dealer_listing_lifecycle_and_numbers.sql` creates dealer listing counters, permanent listing numbers, and the atomic dealer listing lifecycle RPC.
- `20261122120000_listing_creation_idempotency.sql` adds owner-scoped creation idempotency columns, constraint/index, and the 4-argument `kayad_create_dealer_listing_atomic` RPC.
- `20261209100000_gov_lifecycle_core.sql` adds `users.access_state` / `deletion_state` and the governance tables.
- `20261209110000_gov_backfill.sql` defines dry-run and apply functions. It intentionally does not execute the backfill.
- `20261211100000_gov_backfill_never_submitted_draft.sql` defines a second dry-run/apply repair for dealer applications incorrectly represented as pending when there is no submission evidence. It intentionally does not execute the repair.
- `20261213100000_gov_slice3_private_draft_inventory.sql` defines the dealer publish eligibility function, database guard trigger, and explicit `gov_publish_listing` RPC. It requires the governance `access_state` column and the `cars_status_check` constraint to allow `draft`.

## Changes made in this pass

1. Replaced the stale `scripts/verify-migration-integrity.mjs` check, which referenced missing legacy Topline migration files, with a KAYARD-specific static verifier over the current migration chain.
2. Added `supabase/preflight/20261211_kayard_database_contract.sql`, a read-only live-database contract report covering listing columns, constraints, indexes, functions, and triggers. It also calls only the two governance dry-run functions.
3. Added the npm script `validate:database-migration-integrity`.
4. Corrected the migration validator's old KAYAD product label to KAYARD.

## Static verification results

- 250 migration files inspected; 250 unique timestamp versions.
- `scripts/verify-migration-integrity.mjs`: PASS.
- `scripts/validate-supabase-migrations.mjs`: PASS.
- `scripts/validate-database-contract-alignment.mjs`: 8/8 PASS.
- `scripts/validate-migration-hygiene.mjs`: PASS.

These are source-level checks, not a PostgreSQL replay.

## Listing-critical migrations flagged as absent from the hosted history ledger

The included `docs/migration/KAYARD-04-MIGRATION-RECONCILIATION-LEDGER.csv` explicitly marks these listing-related entries `NOT_IN_HOSTED_HISTORY` with `effect-not-verified`:

- `20261121110000_offer_settlement_binding.sql` (creates marketplace offer settlement tables and functions used by listing lifecycle locks)
- `20261121140000_personal_listing_lifecycle_offer_settlement_lock.sql`
- `20261121160000_dealer_listing_lifecycle_and_numbers.sql` (dealer listing counters, permanent listing numbers, lifecycle RPC and guards)
- `20261122120000_listing_creation_idempotency.sql` (creation key columns/index and atomic dealer listing RPC)

The governance sequence then adds `users.access_state`, controlled backfill functions and the dealer private-draft/publish guard. The latest governance trigger migration in this archive is `20261213100000_gov_slice3_private_draft_inventory.sql`.

This makes an incomplete hosted migration rollout a credible explanation for listing and lifecycle failures, but the ledger is historical evidence, not a live query. Verify the current remote history before deciding which files are pending.

## Required live migration procedure

Do not run an indiscriminate `supabase db push` against production. The repository's migration history and supporting notes contain migrations explicitly marked LOCAL ONLY, NOT APPLIED TO HOSTED, NOT APPLIED, or requiring owner approval. The existing reconciliation ledger also contains entries marked `NOT_IN_HOSTED_HISTORY` and `effect-not-verified`.

1. Confirm the exact Supabase project ref and environment (staging first).
2. Take and verify a restorable database backup.
3. Run `supabase migration list` and save the complete local/remote history.
4. Reconcile every pending migration against the hosted schema and the migration reconciliation ledger. Do not mark a migration as applied merely to silence drift.
5. Reconcile prerequisites and apply only the explicitly approved migrations in dependency order. In particular, verify the offer-settlement prerequisites before the personal/dealer listing lifecycle migrations, then apply listing idempotency and the governance sequence. Keep all LOCAL ONLY / NOT APPLIED / owner-approval migrations excluded until separately approved.
6. Run `supabase/preflight/20261211_kayard_database_contract.sql`. Every contract row must pass.
7. Review `gov_backfill_dry_run()` and `gov_backfill_repair_drafts_dry_run()` results against real user/application data. Obtain owner approval before calling either apply function.
8. Execute the approved backfills with a privileged database session, capture returned row counts/correlation IDs, and verify postconditions.
9. Run the real-schema listing rehearsal and database journeys on a disposable PostgreSQL/Supabase environment, then staging browser journeys.
10. Repeat the preflight on staging and production after approved migration rollout. Verify dealer create draft, approved dealer publish, suspended/banned dealer refusal, idempotent retry, duplicate VIN, edit, hide, mark-sold, and permission/RLS paths.

## Environment limitations in this execution

The working environment has Node.js `22.16.0`, below the repository's declared `>=22.22.2` requirement. Docker, `psql`, and the Supabase CLI are not installed. No Supabase connection credentials or target project identity were provided. Therefore a real PostgreSQL replay, migration-history comparison, hosted backfill, or live database mutation could not be performed here.

## Release status

**Source-level database migration preparation: PASS.**  
**Hosted database migration: NOT EXECUTED.**  
**Listing error elimination: NOT CERTIFIED until live preflight and database/browser journeys pass.**
