# KAYARD Stage D3 — Gate 1b Function Review (2026-12-06)

**Gate 1b remains UNAPPLIED.** This review is read-only and rests on seven exact bodies (all md5-verified, `hosted-function-preservation-d3/`).

## Facts (hosted, read-only)
All seven functions: owner `postgres`, SECURITY DEFINER, `search_path=public` (no `pg_temp`), ACL `{postgres=X/postgres}`. Only the owner can execute, so `service_role` (the backend key) **cannot** call them. They are effectively unusable through PostgREST today.

| Function | Callers (r3 snapshot; confirmed present in current HEAD for `backend/` search) | Effect |
|---|---|---|
| kayad_activate_dealer_subscription_atomic | services/dealerSubscription.service.js | inserts `dealer_subscriptions`, updates dealer |
| kayad_cancel_dealer_subscription_atomic | dealerSubscription.service.js | state change |
| kayad_reactivate_dealer_subscription_atomic | dealerSubscription.service.js | state change |
| kayad_grant_dealer_subscription_atomic | routes/adminRoutes.js | admin grant, validates dealer role and plan |
| kayad_revoke_dealer_subscription_atomic | routes/adminRoutes.js | admin revoke |
| kayad_change_improvement_status_atomic | services/improvementService.js | status machine + event row |
| kayad_vote_innovation_idea_atomic | services/improvementService.js | idempotent vote (`ON CONFLICT DO NOTHING`) |

## Authorization model (from bodies)
- **None of the seven checks the caller's role inside the body.** They trust `p_dealer`, `p_actor`, `p_user` as supplied. Authorization is entirely the backend's responsibility, and the only database-level control is the ACL. Granting `service_role` therefore makes service-role-only the sole barrier, which is the same model as the other 24 hosted-only functions.
- `activate_dealer_subscription` takes `p_payment_id`, `p_amount`, `p_plan_id` etc. as arguments and does not verify the payment or post a ledger entry (**subscription revenue is not in the ledger on hosted**: see test certification and DEF notes). Subscription charges/renewals could not be reconciled to the ledger, because the function does not write one.
- `grant`/`revoke` validate the dealer role and plan existence. `change_improvement_status` has a sound state machine (completed immutable, rejected → triaged only).
- Unqualified table references (`dealer_subscriptions`, `users`) depend on `search_path=public`; without `pg_temp` this is a minor hardening gap.

## Targeted grant plan (NOT applied)
```
GRANT EXECUTE ON FUNCTION public.kayad_activate_dealer_subscription_atomic(uuid,uuid,text,text,numeric,text,integer,jsonb,integer,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_cancel_dealer_subscription_atomic(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_reactivate_dealer_subscription_atomic(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_grant_dealer_subscription_atomic(uuid,text,integer,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_revoke_dealer_subscription_atomic(uuid,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_change_improvement_status_atomic(uuid,uuid,text,uuid,timestamptz) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_vote_innovation_idea_atomic(uuid,uuid) TO service_role;
```
Rollback: `REVOKE EXECUTE ... FROM service_role` for the same seven signatures (state returns to owner-only). Existing repo scripts: `docs/migration/gate1b/GRANT-SERVICE-ROLE.sql`, `VERIFY-READONLY.sql`. Nothing here grants to anon/authenticated/PUBLIC.

## Recommendation
Gate 1b is **safe in principle** (service_role only; no widening to client roles) and restores the subscription and improvement features. Conditions: (1) owner confirms the backend never passes client-controlled `p_dealer`/`p_actor` without prior authentication; (2) subscription revenue ledger gap is acknowledged; (3) apply together with verification SQL and rollback ready. Not applied; awaiting owner authorization.
