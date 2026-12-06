# KAYARD-06 — RLS and permissions audit (Stage C)
All findings VERIFIED by read-only catalog queries on 2026-12-06 unless marked.
## Tables
- 227 public tables, RLS enabled on all; FORCE RLS on none (owner/service_role bypass is intended; backend uses service_role).
- anon: no SELECT/INSERT/UPDATE/DELETE on any public table. authenticated: no INSERT/UPDATE/DELETE on any public table. (SELECT for authenticated not tested per table; 133 policies exist across 91 tables.)
- Tables with 0 policies (deny-all for client roles): 136 of 227, incl. users, user_auth, refresh_tokens, payments, escrows, ledger_entries, audit_logs, cars, bids. Correct only if no client reads PostgREST directly (SPA has zero supabase-js/rpc calls — VERIFIED in src/).
- Policies referencing `kayad_*` functions: 0. Views in public: 0.
## Functions
- Gate 1: 4 client-executable kayad_* functions (3 invoker, 1 SECURITY DEFINER `kayad_transition_purchase_outcome_atomic`). See `gate1/`.
- 9 kayad_* functions lack `service_role` EXECUTE but are called by backend: activate/cancel/reactivate/grant/revoke dealer subscription, change_improvement_status, vote_innovation_idea (plus DB-internal kayad_offer_settlement_log/open). Probable current production failure (permission denied). Proposed Gate 1b (not requested): GRANT EXECUTE TO service_role on those 7 backend-called functions.
- Default privileges grant EXECUTE on future functions to anon/authenticated for roles postgres and supabase_admin. Proposed Gate 1c: `ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated` (for the creator role used by migrations). Not requested; NOT applied.
- Non-`kayad_` public functions (is_admin, increment_car_views, register_vehicle_identity, rls_auto_enable, update_*): client-execute status NOT TESTED in this pass.
## Not done
Per-policy semantic review of 133 policies (role targets, `USING true`, WITH CHECK gaps); storage bucket policies; auth schema; extensions; Supabase advisors (`get_advisors`) not re-run in this pass.
