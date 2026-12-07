# Featured Vehicles / Campaigns — Root Cause, Remediation and Evidence
2026-12-07. Evidence labels: CODE-READ, LOCAL-DB, LOCAL-RUN (API + local Postgres), HOSTED-READ-ONLY, NOT-VERIFIED. **Nothing was applied to hosted.**

## 1. Baseline
Real repo `C:\Users\hp\Desktop\KAYARD-KE`, branch `feat/dealer-onboarding-governance-20261207` from `origin/main` `3164bf15a` (CODE-READ). Both campaign migrations are in `origin/main`: `20261106120000_featured_campaigns.sql` and `20261208160000_featured_campaign_no_overlap.sql` (CODE-READ, git log). Uncommitted/staged work on the branch is the governance F1/docs set and is unrelated.
The screenshot shows the **hosted** Admin Console (user James Mugo, Super Admin), not a local stack.

## 2. Root cause (established)
The hosted database has **no featured-campaign schema**: `featured_vehicle_campaigns` and `featured_vehicle_campaign_history` do not exist, the `featured_campaign_no_overlap` constraint does not exist, `btree_gist` is not installed, and neither migration version is registered (HOSTED-READ-ONLY, project `ubvgixwhfybbyjuvxboj`, latest applied migration `20260922060457`).
Chain of events (CODE-READ): admin page calls `GET /api/admin/featured-campaigns` -> `featuredCampaigns.service.listCampaigns` queries the missing table -> PostgREST returns "relation does not exist / schema cache" -> `isStoreMissing()` in `featuredCampaignRoutes.js` maps it to **503 `FEATURED_CAMPAIGNS_NOT_SET_UP`** -> the page shows the banner, dashes for the counters, and refuses to show a fake empty list. The UI behaviour is **correct and honest**; the defect is the unapplied migration, part of the 123 repo migrations hosted is behind.
Other things checked and found not to be causes: route is mounted (`server.js:867`), permission is `manage_ads` and Super Admin passes it, frontend/backend contract matches, RLS is enabled with all privileges revoked from anon/authenticated and the server reads with the service role, the other tables the feature needs exist (`cars.id` is uuid, hosted has 2 cars) (HOSTED-READ-ONLY).
The homepage is unaffected: `GET /api/featured-campaigns/current` swallows the error and returns an empty list, so the homepage keeps its existing featured selection (CODE-READ, and LOCAL-RUN FC-K1).

## 3. What was changed
No application code needed changing. Added:
- `supabase/rollbacks/20261106120000_featured_campaigns.down.sql` (refuses to run if any campaign or history row exists, so campaign history cannot be destroyed by accident)
- `supabase/rollbacks/20261208160000_featured_campaign_no_overlap.down.sql`
- `backend/tests/journeys/featuredCampaigns.live.mjs` (34 checks)
- `docs/testing/evidence/FEATURED-CAMPAIGNS-live-output.txt`
- this document and `CHANGED-FILES-FEATURED-CAMPAIGNS-20261207.txt`

## 4. Verification actually executed (LOCAL only)
| Check | Result |
|---|---|
| `jest tests/regression/featuredCampaigns.test.js` | 14/14 pass |
| `vitest AdminFeaturedVehicles.test.jsx` | 7/7 pass |
| Live journeys against local API + Postgres (`featuredCampaigns.live.mjs`) | **34/34 pass**: A empty list; C search; D sold vehicle, hidden vehicle and invalid id all rejected; E save + persisted + attributed + history + audit row; F bad chronology, missing timezone, past start, over-long period, order out of range; G overlap 409 and 5 simultaneous saves => one 201 and four 409, one row; H edit, pause, resume, end requires confirm; I counters; J start/expiry visibility; K fallback; L unauthenticated 401, personal account 403 on list/create/delete; public endpoint exposes ids only |
| Migration on a disposable database (only `cars` present): apply both, idempotent re-run, DB-level overlap block, rollback of the constraint, rollback of the tables refused with rows, accepted when empty, re-apply | all as expected |
**Simulated time:** journey J (start/expiry visibility) shifted timestamps in the database; it is **not** real scheduled execution. **Not executed this turn:** browser/responsive tests at 320–desktop, type-check, lint, production build, and the full Jest/Vitest suites. NOT-VERIFIED.
Local data note: the journey deleted the 3 pre-existing LOCAL test campaign rows at start (local test database only). An earlier run of my script also set one local test vehicle to `sold` before I changed the script to `hidden`; sold listings are read-only by a database trigger, so that one local test vehicle remains sold. Hosted was not touched.

## 5. Limits and open points
- Hosted has only 2 vehicles, so the admin search will show at most those until inventory exists.
- Business rule in force (CODE-READ + tests): one running campaign per vehicle, overlaps refused by the service and by the database; different vehicles may share a period, ordered by display order, capped at 12 on the public side. This matches the earlier approved behaviour; I did not invent new rules.
- Eligibility at save time is checked by the server (`assertCarFeaturable`); at display time the public endpoint also requires `status = available` and not deleted, so a saved campaign never bypasses publication state (LOCAL-RUN FC-J2).
- Overlap constraint is skipped (with a notice) only if overlapping rows already exist; on hosted the table is new, so it will be created.

## 6. Hosted remediation — REQUIRES YOUR EXPLICIT APPROVAL
Proposed minimal change (additive; touches no existing table):
1. Re-run the read-only checks above immediately before applying.
2. Apply `20261106120000_featured_campaigns.sql`, then `20261208160000_featured_campaign_no_overlap.sql` using the Supabase migration tool so the versions are **registered** (running them in the SQL editor would create the tables but leave the migration history out of step).
3. Post-checks (read-only): tables, constraint, RLS enabled, counters endpoint returns 200 with zeros, `GET /api/featured-campaigns/current` returns empty ids.
4. Rollback: `supabase/rollbacks/20261208160000_featured_campaign_no_overlap.down.sql`, then `20261106120000_featured_campaigns.down.sql` (the latter refuses if campaigns exist).
Risk: low. Existing data cannot be affected. Applying only these two files does not close the broader 123-migration gap, which stays a separate decision. After applying, the homepage keeps its fallback selection until you save a first campaign.
