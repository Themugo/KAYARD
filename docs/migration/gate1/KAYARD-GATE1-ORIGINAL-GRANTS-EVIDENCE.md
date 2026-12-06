# Gate 1 — original grants (audit evidence, captured read-only 2026-12-06 ~10:15 Nairobi)
Project: KAYARD KE `ubvgixwhfybbyjuvxboj` (PG 17.6). Source: `pg_proc`, `has_function_privilege`.

| # | Signature | SECURITY DEFINER | Owner | proacl (raw) | PUBLIC | anon | authenticated | service_role | search_path |
|---|---|---|---|---|---|---|---|---|---|
| 1 | `public.kayad_create_lead_atomic(uuid,uuid,uuid,text,text,numeric)` | no (invoker) | postgres | NULL (default = PUBLIC execute) | X | X | X | X | public |
| 2 | `public.kayad_listing_manually_sold(uuid)` | no (invoker, STABLE) | postgres | NULL | X | X | X | X | public |
| 3 | `public.kayad_transition_lead_atomic(uuid,text,uuid)` | no (invoker) | postgres | NULL | X | X | X | X | public |
| 4 | `public.kayad_transition_purchase_outcome_atomic(uuid,text,text,text,text,text,uuid)` | **YES** | postgres | `{=X/postgres,postgres=X/postgres,service_role=X/postgres}` | X | X | X | X | public |

Root cause: function default privileges on this project grant EXECUTE to `anon`, `authenticated`, `service_role` for objects created by `postgres` and `supabase_admin`; items 1–3 have `proacl IS NULL` (implicit PUBLIC), item 4 has an explicit `=X` (PUBLIC) entry. The other 84 non-trigger `kayad_*` functions are NOT client-executable.

Severity notes (evidence from function bodies):
- #4 SECURITY DEFINER, no caller authorization: any anon caller who knows an outcome UUID can drive the purchase-outcome state machine (e.g. `payment_received -> collected/completed/failed`), writing `purchase_outcomes` as owner, bypassing RLS. HIGH.
- #1/#3 invoker: RLS on `leads`/`lead_activities` applies; anon insertion is limited by policies. Medium (verify policies); revoke is still correct (backend-only primitives).
- #2 invoker, read-only STABLE helper used by two SECURITY DEFINER trigger functions.

Related finding (separate decision): 9 `kayad_*` functions are NOT executable by `service_role` on hosted yet are called by backend code (`dealerSubscription.service.js`, `adminRoutes.js`, `improvementService.js`): kayad_activate_dealer_subscription_atomic, kayad_cancel_dealer_subscription_atomic, kayad_change_improvement_status_atomic, kayad_grant_dealer_subscription_atomic, kayad_reactivate_dealer_subscription_atomic, kayad_revoke_dealer_subscription_atomic, kayad_vote_innovation_idea_atomic (plus kayad_offer_settlement_log/open, DB-internal). Those backend features probably fail with permission denied on hosted today. Gate 1 deliberately does NOT touch them (see Gate 1b).
