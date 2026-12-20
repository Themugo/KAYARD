# 13 — Database Migration and Rehearsal

**Evidence tier: disposable local database only.** Hosted-copy rehearsal: **BLOCKED** (no snapshot of the hosted database was supplied). Production migration: **NOT APPROVED, NOT APPLIED.**

## Migrations added (forward-only, additive, idempotent)
| File | Purpose |
|---|---|
| `20261201100000_garage_roles_and_professional_profiles.sql` | garage access roles + CHECKs, garage-only role trigger, org rank/scope/validity helpers, `professional_profiles`, `professional_qualifications`, `professional_events` (append-only), RPCs `kayard_professional_submit`, `kayard_professional_decide`, `kayard_professional_qualification_decide` |
| `20261201110000_garage_service_operations.sql` | widened `service_jobs` (new columns + status CHECK), `garage_estimates`, `garage_estimate_items`, `garage_job_cards`, `kayard__garage_fail`, `kayard__garage_event`, `kayard__garage_assignable`, `kayard_garage_request_create`, `kayard_garage_estimate_save`, `kayard_garage_job_act` |

No existing table is dropped, no existing column is removed or re-typed, and no existing row is rewritten.

## Rehearsal method (`ci/db-journeys/r16_migration_rehearsal.sh`)
1. Create a fresh `kayard_ci_rehearsal16` database (script refuses non-loopback hosts and non-`kayard_ci*` names).
2. Apply the bootstrap and every migration older than R16 (223 migrations).
3. Seed synthetic legacy rows only (2 providers — one inspection business, one garage; 2 staff; 5 service jobs across legacy statuses; 5 users). No real data.
4. Record row counts and an md5 over staff roles/affiliation, job statuses/idempotency keys and provider type/lifecycle.
5. Apply both R16 migrations, then apply both a second time.
6. Re-record and compare; run further assertions on the new objects.

## Result (`evidence/r16-migration-rehearsal.json`)
* Pre-R16 migrations applied: **223**.
* Before: `providers=2 staff=2 jobs=5 users=5 h=1255302a21391f44baf5325e1531c42d`
* After (both migrations applied twice): identical string, identical hash.
* Failures: **0** (13 of 13 assertions PASS).
* The scratch database `kayard_ci_dev` (all migrations + R16) also had both migrations applied twice with no error, and the journeys ran against it three times in a row.

## What this does NOT prove
* Behaviour on the real hosted data volume, extensions, RLS policies, grants or roles — **NOT VERIFIED** (needs a restored copy).
* Lock duration / timing on hosted Postgres — **NOT VERIFIED**. The `ALTER TABLE service_jobs` adds nullable columns and swaps a CHECK constraint; on a small table this is quick, but this has not been measured on hosted.
* Hosted read-only inspection of the migration ledger was not repeated in this segment; do not treat any statement here as a statement about hosted state.

## Required before production
1. Owner provides a restored copy / branch of hosted data.
2. Re-run `r16_migration_rehearsal.sh`-style checks against that copy (the script's seed step is replaced by a before/after hash of real tables).
3. Written owner approval, then follow doc 18.

## Rollback
See doc 18 and the notes at the foot of each migration file. Prefer forward recovery; do not drop tables after customers have used them.

## R16B update (approved decision 4)
* Third migration: `20261202100000_professional_assignment_gate.sql` (redefines four functions, adds two service_role-only helpers; idempotent; applied twice).
* Rollback scripts (never auto-applied): `supabase/rollback/20261202100000_*.rollback.sql`, `20261201110000_*.rollback.sql`, `20261201100000_*.rollback.sql`; data-loss guarded by `kayard.allow_data_loss='on'`.
* **Full rehearsal** `ci/db-journeys/r16_full_rehearsal.sh` — disposable DB, 223 pre-R16 migrations, synthetic legacy seed: legacy row hash identical after applying all three migrations twice (F1); ownership, memberships, credentials preserved (F2–F4); new tables empty (F5); tenant isolation (F6–F7); behaviour change shown and backfill verified (G1–G5); guarded rollback refusals (RB2, RB3), rollback with consent (RB4), legacy rows identical across rollback (RB5) and re-apply (RC1), CHECK restored (RB6), gate back (RC2). **failures=0, two consecutive runs.** A defect found in the migration-1 rollback script during this run was fixed.
* Tier: disposable local only. **Hosted-copy rehearsal: BLOCKED.** Runbook and approval request: doc 21. Production migration: NOT APPROVED, NOT APPLIED.
