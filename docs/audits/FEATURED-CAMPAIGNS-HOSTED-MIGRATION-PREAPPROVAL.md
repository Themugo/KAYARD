# Featured Campaigns — Hosted Migration Pre-Approval Report (read-only)
Date: 2026-12-07. No hosted write was made. Evidence labels: CODE-READ, HOSTED-READ-ONLY, LOCAL-DB.

## 1. Files and versions
- supabase/migrations/20261106120000_featured_campaigns.sql
- supabase/migrations/20261208160000_featured_campaign_no_overlap.sql
- supabase/rollbacks/20261208160000_featured_campaign_no_overlap.down.sql
- supabase/rollbacks/20261106120000_featured_campaigns.down.sql
- docs/audits/FEATURED-CAMPAIGNS-ROOT-CAUSE-AND-REMEDIATION.md
(Contents are the files themselves; they are unchanged by this report.)

## 2. Dependencies (CODE-READ)
M1: public.cars(id uuid), gen_random_uuid() (pg_catalog, built in), RLS + REVOKE on anon/authenticated. No triggers, policies, functions or other extensions. Idempotent (IF NOT EXISTS).
M2: M1's table; extension btree_gist; tstzrange. Skips safely (NOTICE) if overlapping non-paused rows exist. Depends on M1, on nothing else in the repo.
Neither assumes any of the other 123 unapplied migrations.

## 3. Hosted findings (HOSTED-READ-ONLY, project ubvgixwhfybbyjuvxboj)
- schema_migrations: columns version, statements[], name, created_by, idempotency_key, rollback[]; 135 rows; max 20260922060457.
- Neither featured version registered. No featured tables, constraints or relations exist (no name collisions).
- cars.id is uuid; cars has 2 rows; all columns the service uses exist (id,title,brand,model,year,price,status,images,deleted_at,created_at).
- Roles anon, authenticated, service_role, postgres, authenticator exist.
- btree_gist available, not installed; pgcrypto installed.
- cars triggers present (listing number, sold_read_only, identity); M1/M2 do not touch them.
- 123 repo migrations after 20260922060457 are unapplied; the two featured versions sort after all of them.

## 4. Is isolated application safe?
Schema-wise YES: additive, new objects only, no data touched, rollback available. Registration is the problem: Supabase apply_migration stamps its OWN timestamp as version, not the filename version, so the repo and hosted histories would not match, and a later `supabase db push` would see 20261106120000/20261208160000 as unapplied and re-run them (harmless, idempotent) while also wanting the 123 others. Registering the exact two versions is possible only by inserting two rows into supabase_migrations.schema_migrations (or `supabase migration repair --status applied <v>`). That does not mark the other 123 as applied; it does leave a gap, which must be documented. NOTE: `db push` refuses out-of-order history by default (needs --include-all), so the 123 must be handled by a separate decision.

## 5. Proposed commands (NOT executed; require explicit approval)
Pre-check (read-only): re-run the checks in section 3.
Apply (one transaction, via execute_sql, file text verbatim, in order M1 then M2):
  BEGIN; <M1 file>; <M2 file>;
  INSERT INTO supabase_migrations.schema_migrations(version,name,statements)
   VALUES ('20261106120000','featured_campaigns',ARRAY['<M1>']),
          ('20261208160000','featured_campaign_no_overlap',ARRAY['<M2>']);
  -- verify (below), then COMMIT (or ROLLBACK on any mismatch)
Alternative (preferred if CLI access is approved): run the two SQL files in a transaction, then `supabase migration repair --status applied 20261106120000 20261208160000`.
Post-verify: both tables exist, RLS enabled, constraint featured_campaign_no_overlap exists, btree_gist installed, exactly 2 new schema_migrations rows (total 137), max-other versions unchanged, cars row count still 2, GET /api/admin/featured-campaigns returns 200 (not 503).

## 6. Recovery
Constraint only: run rollbacks/20261208160000...down.sql. Full: rollbacks/20261106120000...down.sql (refuses if rows exist; DROP of two new tables is otherwise lossless as they are new). Then delete the two schema_migrations rows. btree_gist left installed (harmless). Run inside the same transaction before COMMIT if verification fails.

## 7. Local test-data reconciliation (LOCAL-DB)
- Vehicle 050caac4-6774-479c-9063-1b945471e272 "Browser Feature mxd16vtc": created 2026-12-07 08:51 UTC by a browser test; previous status `available`; set `sold` by my live-journey run at 13:15:03 UTC. Disposable test fixture (title pattern, 6 siblings "Browser Feature …"). Reverting is blocked by trigger LISTING_SOLD_READ_ONLY; not bypassed. Recovery only via an explicitly approved trigger bypass; recommended: leave as test fixture.
- Deleted campaign rows: my script deleted all rows in featured_vehicle_campaigns at start. Exact three cannot be proven: history is append-only but test cleanup in earlier runs also removed rows without 'deleted' events (25 campaign ids lack a row and a delete event). Most probable survivors at 13:15 are paused browser-test campaigns, notably a19b5afa-5891-42c0-906b-f402c538dfda (car 050caac4…, created 08:51 UTC) and the other paused "Browser Feature …" ones (e36551e2…, e7488392…, 723a3f01…, 3f02268c…) plus 11ef7c90… (car "2021 Mazda CX-5", paused, the only one with a non-test-looking title). All are recoverable from featured_vehicle_campaign_history snapshots if wanted. All evidence says test data; none is production.
- No unrelated changes were overwritten; no triggers bypassed.

## 8. Remaining certification gaps
Browser/responsive tests, tsc, lint, full builds and full Jest/Vitest not run; time-window logic tested with simulated time only; hosted has 2 cars so public rendering is untested against real data; exact 123 missing versions list and the hosted-vs-repo history policy need a decision; registration method (SQL insert vs CLI repair) needs approval; the live script destructively clears local campaigns and should be guarded before reuse.
