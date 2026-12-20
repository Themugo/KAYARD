# 18 — Deployment and Rollback Plan

**Nothing here has been applied.** No migration was run against hosted Supabase, nothing was deployed, committed or pushed by this work. Every step below needs the owner's explicit go-ahead.

## Preconditions (all currently UNMET)
1. R15 merged to `main` (branch `feat/r15-clean` result pending from the owner) — R16 is built on the R15 20261130B tree.
2. A restored copy of the hosted database with the two R16 migrations rehearsed on it (BLOCKED: no snapshot).
3. Written owner approval for the migrations.
4. Owner decisions listed in doc 19.

## Order
1. Take a hosted database backup / PITR marker.
2. Apply `20261201100000_garage_roles_and_professional_profiles.sql`, then `20261201110000_garage_service_operations.sql` (both idempotent, additive; legacy rows proven unchanged on the disposable rehearsal: `r16-migration-rehearsal.json`).
3. `NOTIFY pgrst, 'reload schema'` (the migrations already issue it; confirm the new RPCs are visible to the API).
4. Deploy the backend (Render) **before** the frontend (Vercel): the new frontend calls `/api/garage/*` and `/api/v1/professionals/*`; an old backend would 404 them and the UI shows its normal error boxes.
5. Smoke: sign in as a test customer → request a service from a test garage → garage accepts → estimate → accept → job card → complete. Use test accounts only; no payment is involved.

## Rollback
* **Frontend/Backend:** redeploy the previous builds. Old code ignores the new tables and columns. Existing garage-role memberships created after the migration would be unknown to old code: before rolling code back, either suspend those memberships or leave the CHECK widened (harmless).
* **Database (forward-recovery preferred):** the migrations are additive. If a problem is found, stop using the routes (feature is dark without the frontend). Hard rollback, only if no garage data matters: `DROP FUNCTION kayard_garage_*`, `DROP TABLE garage_job_cards, garage_estimate_items, garage_estimates, professional_events, professional_qualifications, professional_profiles`, drop trigger `trg_inspection_staff_garage_role_model`, and restore the previous `chk_inspection_staff_access_role` / `chk_inspection_staff_role_scope` and the three `kayard_org_*` helper definitions from `20261020180000`. Rollback notes are also at the bottom of each migration file.
* **Data created by R16 is customer-visible** (service requests, estimates). Do not drop tables once real customers have used them; use feature-level suspension instead.

## Monitoring after release
Watch API 5xx on `/api/garage/*`; count of `GARAGE_INVALID_STATE`/`GARAGE_CONFLICT` responses (rising = UI/state drift); `professional_events` volume; notification failures (logged as "skipped", never user-facing).

## What this plan does NOT cover
Daraja/Brevo certification (BLOCKED on owner credentials), the "site not opening on other devices" investigation (diagnostic data never supplied; `vercel.json` routing itself checked out), and any hosted verification.

## R16B update
Apply order is three migrations: 20261201100000 → 20261201110000 → 20261202100000, **only after** the doc 21 approval. Before the third, run the legacy-inspector count (doc 21 §C) and decide on the optional backfill. Rollback is the reverse order using `supabase/rollback/`; once customers have used the features prefer forward fixes.
