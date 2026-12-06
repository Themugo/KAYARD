# STAGE E — Security and Permission Audit

Stage E, 2026-12-06. Scope: local implementation and disposable-database certification only. Hosted Supabase was not written to. Nothing staged, committed, pushed or deployed.

## Hosted catalogue (read-only)
- 98 SECURITY DEFINER functions; 0 lack a pinned `search_path`.
- 7 SECDEF functions with PUBLIC execute: 6 trigger functions + `kayad_transition_purchase_outcome_atomic` (non-trigger; needs revoke — Gate action, not applied).
- Non-SECDEF PUBLIC-execute non-trigger functions: `kayad_create_lead_atomic`, `kayad_transition_lead_atomic`, `kayad_listing_manually_sold`, `refresh_inspection_provider_starting_price` (the last was not in Gate 1 and is untested).
## Stage E objects
All new functions: SECURITY DEFINER, `search_path = public, pg_temp`, EXECUTE revoked from PUBLIC/anon/authenticated, granted to service_role only. Tests confirm anon and authenticated are denied.
## Not run
Full RLS re-audit, advisor re-run, and grants comparison against hosted: NOT RUN.
