# GATE 1 — Revoke client EXECUTE on 4 kayad_* RPCs (hosted)
**STATUS: READY FOR OWNER APPROVAL — NOT APPLIED.** Prepared 2026-12-06. No grant, migration or hosted object was changed.

## 1. Exact action
Remove `PUBLIC`, `anon`, `authenticated` EXECUTE from exactly four functions; keep `service_role` (and owner `postgres`).

## 2. Why targeted SQL instead of the repo migration as-is
`20261011093000_revoke_client_execute_on_kayad_rpcs.sql` (read in full; loops over all 88 non-trigger `public.kayad_%` functions). Applied as-is on hosted it would ALSO `GRANT EXECUTE ... TO service_role` on 9 functions that service_role cannot call today. That is probably desirable, but it is a different behaviour change (re-enables dealer subscription/improvement RPC paths) and should be approved separately (Gate 1b). It also records itself in migration history only if applied via the migration tool; this gate uses a one-off statement and must NOT be marked as migration `20261011093000` applied. Reconciliation of that file is a Stage D item.

## 3. Exact SQL (single transaction)
```sql
BEGIN;
REVOKE ALL ON FUNCTION public.kayad_create_lead_atomic(uuid,uuid,uuid,text,text,numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_transition_lead_atomic(uuid,text,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_transition_purchase_outcome_atomic(uuid,text,text,text,text,text,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_listing_manually_sold(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayad_create_lead_atomic(uuid,uuid,uuid,text,text,numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_transition_lead_atomic(uuid,text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_transition_purchase_outcome_atomic(uuid,text,text,text,text,text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_listing_manually_sold(uuid) TO service_role;
COMMIT;
```
Fully idempotent; no data is read or written; locks are brief catalog locks.

## 4. Objects affected
The four signatures above only. No tables, policies, views or data. Zero RLS policies, views, constraints or indexes reference any `kayad_*` function (read-only check).

## 5. Server-side callers (how legitimate workflows continue)
Backend uses `getSupabase()` (`backend/utils/supabase.js`) built with `SUPABASE_SERVICE_ROLE_KEY`, i.e. role `service_role`, which keeps EXECUTE:
- `kayad_create_lead_atomic`: `backend/services/leadService.js:32`
- `kayad_transition_lead_atomic`: `backend/services/leadService.js:83`
- `kayad_transition_purchase_outcome_atomic`: `backend/utils/atomicTransactions.js:94`
- `kayad_listing_manually_sold`: no direct caller in backend/src; called only inside trigger functions `kayad_escrow_listing_sale_guard()` and `kayad_settlement_listing_sale_guard()` (triggers `escrows.trg_escrow_listing_sale_guard`, `marketplace_offer_settlements.trg_settlement_listing_sale_guard`). Both are SECURITY DEFINER owned by `postgres`, so they execute the helper as owner; revoking client roles cannot break them.
Frontend (`src/`): zero `.rpc(` calls, no `@supabase/supabase-js` import. Direct PostgREST `/rpc/kayad_*` use by the SPA: none found.

## 6. Compatibility risks
1. External/undiscovered clients (mobile app, scripts, Supabase dashboard "authenticated" tooling, edge functions) calling these via anon/auth keys would get `42501 permission denied`. Mitigation: check PostgREST/API logs for the last 7 days before applying (query below; read-only).
2. Tests/rehearsals expecting anon access: none (rehearsal scripts assert denial).
3. Item #2: if any future non-definer trigger/view needs it as a client role, it would fail; none exists today.
4. Default privileges still grant EXECUTE on NEW functions to anon/authenticated; Gate 1 does not fix future exposure (see Gate 1c below, not requested).
5. Not covered: 84 other kayad_* functions are already closed; non-`kayad_` public functions were not audited here (Stage C RLS/permission report).

## 7. Backup / evidence
Original grants preserved in `gate1/KAYARD-GATE1-ORIGINAL-GRANTS-EVIDENCE.md`. Privilege-only change; no data backup required beyond confirming a current Supabase backup/PITR point exists. Capture again immediately before apply:
```sql
select p.oid::regprocedure::text sig, p.proacl::text acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in ('kayad_create_lead_atomic','kayad_listing_manually_sold','kayad_transition_lead_atomic','kayad_transition_purchase_outcome_atomic');
```

## 8. Recovery plan (never re-exposes to anon/authenticated automatically)
- Fault is a legitimate server path failing: confirm the caller really uses `service_role` (check `SUPABASE_SERVICE_ROLE_KEY` is set on Render and is the service key, not anon). Fix the key; do NOT grant to clients.
- Transaction fails midway: nothing is applied (single transaction). Re-run after fixing the error.
- Re-granting to `service_role` only (if somehow lost):
```sql
GRANT EXECUTE ON FUNCTION <signature> TO service_role;
```
- Restoring the ORIGINAL (vulnerable) state is deliberately not scripted. It would require the owner's explicit written decision, and if needed only for a named role, one function, time-boxed, with `REVOKE` scheduled. Original ACLs remain recorded in the evidence file.
- Compatibility shim if a client truly needs the behaviour: add an authenticated backend endpoint, not a client grant.

## 9. Read-only verification (run before and after) — see `gate1/KAYARD-GATE1-VERIFY-READONLY.sql`
Expected after: the four functions show anon=false, authenticated=false, PUBLIC=false, service_role=true; the 84 other functions unchanged; smoke test through backend (create lead, transition lead, a purchase-outcome transition in staging) succeeds; anon call to `/rest/v1/rpc/kayad_transition_purchase_outcome_atomic` returns 401/403/42501.

## 10. Owner decision requested
Approve / reject: "Apply Gate 1 SQL (section 3) to hosted project ubvgixwhfybbyjuvxboj". Separate, NOT included: Gate 1b (grant service_role on the 9 listed functions), Gate 1c (`ALTER DEFAULT PRIVILEGES` to stop auto-granting EXECUTE to anon/authenticated).

## 11. API log evidence (read-only, last 24 h up to 2026-12-06 ~10:20 Nairobi)
`rpc/kayad_*` requests seen at the Supabase API gateway: `kayad_owner_snapshot` 225× HTTP 404, `kayad_claim_chat_outbox` 19× 404, `kayad_rotate_refresh_token` 4× 200. **Zero requests to the four Gate 1 functions in that window.** Only a 24 h window can be queried per call; extend to 7 days (7 calls) before apply if you want stronger evidence.
Side finding: the two 404s mean the backend is calling functions that do not exist on hosted (parity gap, recorded in KAYARD-02/05).
