# KAYARD-16 — RLS behaviour certification (Stage D4)
Disposable PostgreSQL 16.15 only; scratch database copied from the replayed schema; roles anon/authenticated/service_role with the Supabase-compatible attributes; synthetic users. Script `tests/d4_rls_tests.sql`, results `tests/d4_results_run1.txt`. Run inside a transaction, rolled back; scratch DB dropped. Hosted facts are read-only catalog queries.

## Role model verified
anon: no superuser, no BYPASSRLS. authenticated: same. service_role: BYPASSRLS, not superuser. postgres: superuser (owner). No table has FORCE ROW LEVEL SECURITY (0 of 250 local, owner bypass applies to owner-run SQL).
## Hosted posture (read-only)
227 public tables, RLS enabled on all 227; 133 policies on 91 tables; anon has SELECT on 0 tables; authenticated has SELECT on only 3 tables and write privileges on none. Local replay: 250 tables, all RLS-enabled; 149 policies; authenticated SELECT on 9 tables, anon 0.
## Results
| ID | Test | Result |
|---|---|---|
| P2 | user A (JWT sub = A) sees own inspection booking | PASS |
| P3 | user B cannot see A's booking (cross-user) | PASS |
| P4 | authenticated INSERT into bookings | denied: no INSERT grant — PASS |
| P5 | authenticated updates own `users.role` (escalation) | denied: no UPDATE grant — PASS |
| P6 | service_role bypasses RLS | PASS (rows visible) |
| P1 | authenticated SELECT where hosted ACL for `is_admin()` (owner-only) is replicated | **permission denied for function is_admin** — fails CLOSED |
| S1/S2 | anon SELECT on users / cms_faqs | NOT RECORDED (rolled back with a savepoint, test defect). Evidence instead from catalog: anon has SELECT on 0 tables locally and on hosted |
Not tested: WITH CHECK on UPDATE/INSERT paths with grants present (grants absent so policies are unreachable), tenant (provider/org) isolation through `kayad_policy_*` helpers, DELETE paths, PostgreSQL 16 vs 17 policy-evaluation differences (none known; not exercised).

## Special checks
- **Helper functions missing on hosted** (`kayad_policy_can_view_booking/branch/member`, `kayad_policy_org_role`, `kayad_psap_provider_ids`): referenced by 47 local policies (incl. is_admin) on tables such as `private_seller_auction_proposals`, `vehicle_custody_capabilities`, `inspection_branches`; those tables/policies belong to unapplied local migrations, so hosted has no dangling policy. Hosted policies reference only `is_admin()` (26 policies, all `authenticated`, on inspection_* and vehicle_inspections).
- **Hosted `is_admin()`** is SECURITY DEFINER (`select exists(... public.profiles ... auth.uid() ... role in admin/superadmin)`), identical text to local, but EXECUTE is owner-only on hosted whereas local source grants authenticated (migration 20260907240500). Because authenticated has no SELECT on any inspection_* table on hosted, the 26 policies are currently unreachable; if table grants were ever added, every query would error rather than leak (P1). Whether the local grant is intentional: yes in source; whether hosted revocation is intentional: UNKNOWN. Granting would be low-risk (returns only the caller's own boolean) but is not recommended until the owner decides whether direct client access to inspection tables is a supported path (the SPA has no supabase-js).
- **Unexpectedly permissive policies:** 48 hosted policies carry role `public`/anon; all inspected ones are published-content reads (`cms_*`) and owner reads (`auth.uid() = "user"`); with no anon table grants they grant nothing today. If anyone later adds `GRANT SELECT ... TO anon` broadly, the `cms_faqs` policy (`true`) would expose that table — worth documenting.
## Status
Partially certified: privilege model, cross-user isolation and write denial verified; full policy-by-policy matrix NOT done.
