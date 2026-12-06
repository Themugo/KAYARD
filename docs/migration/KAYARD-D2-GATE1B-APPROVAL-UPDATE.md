# KAYARD D2 — Gate 1b approval package update (NOT APPLIED)

Date 2026-12-06. **Gate 1b remains UNAPPLIED. No hosted change was made.** Script (unchanged, unapplied): `gate1b/KAYARD-GATE1B-GRANT-SERVICE-ROLE.sql`; read-only verification: `gate1b/KAYARD-GATE1B-VERIFY-READONLY.sql`.

## 1. Existence and ACL confirmation (hosted, read-only, 2026-12-06)
All seven functions **exist**, owner `postgres`, SECURITY DEFINER, `search_path=public` (no `pg_temp`), ACL `{postgres=X/postgres}` (owner only). anon=false, authenticated=false, **service_role=false**.
| Function | Args | Exact md5 / length | Backend caller |
|---|---|---|---|
| kayad_activate_dealer_subscription_atomic | p_payment_id uuid, p_dealer uuid, p_plan_id text, p_plan_name text, p_amount numeric, p_currency text, p_listing_max integer, p_features jsonb, p_duration_days integer, p_snapshot_hash text | a94e3eac0011a11edab4e3499d57ab94 / 1889 | services/dealerSubscription.service.js |
| kayad_cancel_dealer_subscription_atomic | p_dealer uuid | ad5a8bd890c51482fcbcf41337581e2a / 957 | services/dealerSubscription.service.js |
| kayad_grant_dealer_subscription_atomic | p_dealer uuid, p_plan_id text, p_duration_days integer, p_reason text | 697fe75150096c502c77d0dd01275f83 / 2237 | routes/adminRoutes.js |
| kayad_reactivate_dealer_subscription_atomic | p_dealer uuid | 36159be8922da3e84c6df6de8533e0b0 / 1204 | services/dealerSubscription.service.js |
| kayad_revoke_dealer_subscription_atomic | p_dealer uuid, p_reason text | d0e40869572644a038dff3986b8020c4 / 969 | routes/adminRoutes.js |
| kayad_change_improvement_status_atomic | p_id uuid, p_actor uuid, p_to_status text, p_owner uuid, p_due_at timestamptz | 891f3cfc36378b5d4407b118ac9cace6 / 1320 | services/improvementService.js |
| kayad_vote_innovation_idea_atomic | p_idea uuid, p_user uuid | 9a9f79a3779b0703fcadfd2723936f27 / 643 | services/improvementService.js |

**Bodies NOT preserved in D2 for these seven** (metadata and exact hashes only). Authorization assessment below is therefore from signatures, ACLs and callers, **not from a line-by-line read** — NOT REVIEWED at body level.

## 2. Authorization assessment
* Today the backend (service_role) cannot execute any of them → dealer subscription activation/cancel/reactivate, admin grant/revoke and improvement/innovation actions via these RPCs fail with permission denied. The 24h API window showed **no 4xx/5xx for these RPCs**, i.e. they were not invoked in that window (low traffic or fallback path). Impact on live users is therefore unproven either way.
* Granting EXECUTE to `service_role` only (not PUBLIC/anon/authenticated) keeps the same trust model as the other money functions (X1 in the ten-function review).
* Risks to weigh: (a) subscription activation takes `p_amount`, `p_plan_name`, `p_listing_max`, `p_features` as parameters — correctness of these values depends wholly on the backend, as the function cannot verify payment; (b) `search_path=public` without `pg_temp` (low risk with owner-only→service_role); (c) the grant functions are admin actions with no in-body role check (assumed; body not read).

## 3. Proposed grants / rollback / verification
* **Grant:** exactly the SQL in `gate1b/KAYARD-GATE1B-GRANT-SERVICE-ROLE.sql` (seven `GRANT EXECUTE … TO service_role`, in a transaction).
* **Rollback:** `REVOKE EXECUTE ON FUNCTION <same seven signatures> FROM service_role;` (restores owner-only; never re-exposes to clients).
* **Pre-verification:** run `KAYARD-GATE1B-VERIFY-READONLY.sql`; confirm signatures/md5 as §1; confirm still anon/authenticated/service_role = false.
* **Post-verification:** same script; expect service_role=true only; run a backend subscription flow against staging with synthetic data first (D2 has no hosted-body execution evidence for these functions: **tests NOT RUN / BLOCKED**).

## 4. Status
**NOT APPLIED. AWAITING OWNER APPROVAL.** Recommend preserving and reviewing the seven bodies (extend D2 extraction) before approving, because they mutate subscription entitlements.
