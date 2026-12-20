# 21 — Hosted-Copy Rehearsal Runbook and Written-Approval Request

**Status: BLOCKED — no restored hosted snapshot has been supplied. Production migration: NOT APPROVED.**

## A. What the owner provides (nothing secret is requested here)
1. A restored copy of the hosted database in a **separate** project or branch (Supabase "restore to new project" / branch), or a `pg_dump -Fc` file of it. Never the production project itself.
2. The copy must already be at the repository's **R15 schema** (R15 migrations `20261129140000`, `20261129150000` applied). The script refuses otherwise.

## B. Rehearsal commands (run only against a local scratch Postgres on loopback)
```
pg_restore --no-owner --no-privileges -l copy.dump   # sanity: list contents
REHEARSAL_DUMP=/path/copy.dump KAYARD_CI_OUT=./out bash ci/db-journeys/r16_full_rehearsal.sh
```
Snapshot mode skips synthetic seeding and hashes the **real** users, providers, staff, bookings, service_jobs, credentials and applications before/after. Because real data decides the outcome, the synthetic-only checks (F2–F7, G*, RB1–RB6) are skipped; add the real-data checks below by hand.

## C. Real-data checks to add on the copy (SELECT only)
* count and hash equality before/after (script prints both);
* every `inspection_providers.user_id` unchanged; every `inspection_staff` row unchanged;
* `select count(*) from users where role='ghost_checker'` — each such user needs the backfill or will lose assignability;
* `explain` / timing of the `ALTER TABLE service_jobs` statements (lock duration), measured on the copy;
* RLS, grants and extensions diff vs production (`pg_policies`, `information_schema.role_table_grants`);
* repository/hosted drift: `kayard_find_nearby_inspection_providers` exists on hosted but is not defined in repo migrations — decide before cut-over.

## D. Rollback / recovery on the copy
Run the three scripts in `supabase/rollback/` in reverse order (gate → operations → roles/profiles). Without `SET kayard.allow_data_loss='on'` they refuse when customer or credential data exists — that is intended. Prefer **forward** recovery once customers have used the features.

## E. Written approval request (owner fills and returns; Claude never applies migrations)
```
KAYARD KE — R16/R16B production migration approval
Date: ____   Approver (name, role): ____
Snapshot used (project/branch id, timestamp): ____
Rehearsal evidence reviewed: [ ] r16-full-rehearsal.json (failures=0)  [ ] copy-mode output  [ ] lock timing  [ ] RLS/grants diff
Legacy inspectors needing backfill (count): ____   Backfill approved: [ ] yes [ ] no
Capacity-gating at listing (hide businesses with 0 eligible professionals): [ ] yes [ ] no
Drift item kayard_find_nearby_inspection_providers resolved: [ ] yes [ ] no
Maintenance window and operator: ____
I approve applying 20261201100000, 20261201110000, 20261202100000 to production in that order.
Signature/confirmation: ____
```
Only after this is returned does the release proceed per doc 18.
