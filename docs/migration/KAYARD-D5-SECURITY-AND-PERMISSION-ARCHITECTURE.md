# KAYARD D5 — Security and Permission Architecture
## Principals
| Principal | Intended reach |
|---|---|
| anon | Public read through RLS-protected tables/views only; no RPC execution of any `kayad_*` money, governance or lifecycle function |
| authenticated | Own rows via RLS only if the frontend talks to PostgREST directly; current design routes business writes through the backend. No EXECUTE on `kayad_*` functions |
| service_role | Backend server only. EXECUTE on the functions the backend actually calls (caller matrix). Authorisation of the end user is done inside the function or the controller, never assumed |
| Database owner (postgres) | Migrations only; owns SECURITY DEFINER functions |
| Platform admin / superadmin | Application-level roles carried in `users`, enforced inside executor functions (never database roles) |
| Business and institutional roles | Scoped through `kayad_org_context` / dealer team tables; enforced in functions and RLS |
## Findings
- PUBLIC execute (proacl NULL): `kayad_create_lead_atomic`, `kayad_transition_lead_atomic`, `kayad_listing_manually_sold`, `kayad_transition_purchase_outcome_atomic` (PUBLIC + service_role) — anon/authenticated reach the body [M + R: D4 G1-0/G1-1].
- Trigger functions with NULL ACL (`kayad_offer_settlement_*` three, `kayad_cars_assign_listing_number`, escrow/settlement sale guards, `kayad_ledger_entries_immutable`, etc.): EXECUTE granted to PUBLIC but not callable as RPC [M + R for offer-settlement: "trigger functions can only be called as triggers"].
- Seven functions are owner-only: service_role gets permission denied (Gate 1b set) [R: G1B-2].
- Most other `kayad_*` money functions: `{postgres, service_role}` — correct pattern [M].
- SECURITY DEFINER with pinned `search_path`: full audit across all hosted functions was **not performed in D5** (PARTIAL). D4 reviewed owner functions and the two offer-settlement functions only. Stage E: query `pg_proc.proconfig` for every SECURITY DEFINER function; required form `SET search_path = public, pg_temp` (or empty plus schema-qualified names).
- RLS/default privileges: not re-audited in D5 (see KAYARD-06 and KAYARD-16 reports). PARTIAL.
## Rules
1. Never blanket-grant or blanket-revoke. Every ACL change is a named statement with function signature, caller evidence and disposable rehearsal.
2. Default for a new function: `REVOKE ALL ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO service_role;` unless a documented reason exists.
3. SECURITY DEFINER only when needed; always `SET search_path`; owner postgres.
4. Hosted-only governance/security functions are preserved (D2/D3 preservation folders) and never dropped by a migration.
## Gate 1 (proposal; exact tested scope retained, not applied)
`REVOKE ALL ON FUNCTION` ... `FROM PUBLIC, anon, authenticated` then `GRANT EXECUTE ... TO service_role` for exactly: `kayad_create_lead_atomic(uuid,uuid,uuid,text,text,numeric)`, `kayad_transition_lead_atomic(uuid,text,uuid)`, `kayad_transition_purchase_outcome_atomic(uuid,text,text,text,text,text,uuid)`, `kayad_listing_manually_sold(uuid)`. D4: 15/15 PASS on disposable including sale-guard triggers and rollback. Known gap: settlement-trigger path (`kayad_settlement_listing_sale_guard`) not exercised — NOT RUN; run before approval. Backend callers use service_role (leadService.js etc.), so no client break expected [S].
## Gate 1b (proposal; NOT a repair yet)
Seven `GRANT EXECUTE ... TO service_role`. D4: 12 PASS, 1 FAIL (activation ON CONFLICT). Do not apply until the activation function is corrected; the other six can be granted independently only if the owner wants partial repair (DEC-P3), though cancel/reactivate/grant/revoke operate on the same subscription tables and their bodies were not all re-reviewed [U].
## Hosted-only security functions preserved
`kayad_admin_*` (14), `kayad_validate_wave2_invariants`, `kayad_escrow_eligibility`, `kayad_rotate_refresh_token`, `kayad_try_acquire_lock/release_lock`, `kayad_register_identity_atomic`, etc. [M]. Any rewrite goes through the baseline-capture strategy.
