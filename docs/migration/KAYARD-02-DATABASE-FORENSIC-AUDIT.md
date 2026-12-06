# KAYARD-02 — Database forensic audit (Stage C)
Date 2026-12-06. Project `ubvgixwhfybbyjuvxboj` ("KAYARD KE", eu-central-1, PG 17.6). Method: read-only SELECTs and log queries only. Nothing was changed.
Status key: VERIFIED = measured on hosted; NOT TESTED = not run (no local Postgres replica available).

## 1. Inventory (VERIFIED)
- public tables 227 (all RLS-enabled, none FORCE RLS), views 0, indexes 698, constraints 839, columns 3,227, policies 133.
- Non-trigger+trigger functions in public: 123 distinct names (88 non-trigger `kayad_*` RPCs). Triggers: 53 distinct names.
- Data volume is tiny (planner estimates): users ~7, user_auth ~3, cars ~2, refresh_tokens ~211, audit_logs ~107, analytics_events ~1.5k, reconciliation_reports ~3.9k. Hosted is an early-stage/staging-scale dataset. Exact `count(*)` per table: NOT RUN (estimates only; -1 = never analysed).
## 2. Name-level parity with local migration chain (VERIFIED, name level only)
See `KAYARD-03-SCHEMA-PARITY-MATRIX.csv` (object_kind, hosted/local presence, first/last local migration).
| Kind | in both | local-only (absent on hosted) | hosted-only |
|---|---|---|---|
| tables | 205 | 45 | 22 |
| functions | 97 | 108 | 26 |
| triggers | 52 | 35 | 1 |
- 183 of the 188 local-only objects first appear in migrations dated after 20260922 (the end of hosted history). The 5 older ones: `handle_new_user` + trigger `on_auth_user_created` (auth-schema trigger; likely intentionally not in public), `kayad_append_support_message`, `kayad_validate_inspection_booking_transition` + trigger `trg_validate_inspection_booking_transition` (20260908) — need individual review.
- Hosted-only objects (22 tables, 26 functions, 1 trigger) were created by hosted history rows with no local file (`*_schema_effect_capture_20260922`, `phase15`–`phase22`, `p0a_*`) — 38 history rows have no local counterpart. Provenance must be reconstructed from the hosted function bodies, not from the repo.
- Name-level equality does NOT prove equal definitions: column, constraint, index, policy and function-body comparison against a local replica is NOT TESTED (BLOCKED: no local PostgreSQL). Only `kayad_register_identity_atomic` was body-compared (identical to `20261122200000`), and the four Gate 1 functions were read in full.
## 3. Migration history vs effect (VERIFIED + NOT TESTED)
See `KAYARD-04-MIGRATION-RECONCILIATION-LEDGER.csv`. 228 local files: 118 have a hosted-history row (by filename/name/version), 110 have none (105 after 20260922). History presence is NOT treated as proof the effect exists, and absence is not proof it does not (hosted objects such as `kayad_listing_manually_sold` from 20261121160000 exist although no history row does, so out-of-band application happened). Effect-level status per migration: NOT TESTED.
## 4. Runtime impact evidence (VERIFIED, 24 h API log)
Backend calls RPCs that do not exist on hosted: `kayad_owner_snapshot` 225× HTTP 404, `kayad_claim_chat_outbox` 19× 404. Both are in the local-only set. Conclusion: production behaviour is currently degraded for owner dashboard / chat outbox. 9 `kayad_*` functions are not executable by `service_role` although the backend calls them (dealer subscriptions, improvement votes) — see KAYARD-06.
## 5. Security posture (VERIFIED)
- RLS on for 227/227 tables; anon has no SELECT and no write on ANY public table; authenticated has no write on any public table (client reads/writes go through the backend). 136 tables have zero policies and 91 have at least one (133 policies total); zero-policy tables are deny-all for client roles (correct for backend-only tables).
- Default privileges on `postgres`/`supabase_admin` grant EXECUTE on new functions to anon/authenticated/service_role — root cause of Gate 1.
- Gate 1: 4 functions client-executable (see `gate1/`).
## 6. Unresolved
1. Per-column/constraint/index/policy diff (needs local replica). 2. Exact row counts. 3. Whether the 45 missing tables are intentionally unreleased features (garage, wallets, auctions registration, private seller, professional profiles, site designs, reports). 4. Hosted-only objects' source of truth. 5. Hosted `uq_users_email_normalized` missing (Gate 2). 6. `users_role_check` still admits `individual_seller` (Gate 3).
## 7. Recommended next actions
Approve Gate 1 → stand up a disposable Postgres (CI image or local) → replay local chain → diff against a schema-only dump of hosted → produce migration plan in dependency order (KAYARD-10) for owner approval. Never `supabase migration repair`/mark-applied from filenames.
