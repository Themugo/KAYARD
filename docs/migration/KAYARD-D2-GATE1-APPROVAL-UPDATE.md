# KAYARD D2 — Gate 1 approval package update (NOT APPLIED)

Date 2026-12-06. **Gate 1 remains UNAPPLIED. Nothing was executed on hosted.** Hosted access was read-only catalogue queries. This update supplements the existing `docs/migration/gate1/` package; if the two disagree, stop and reconcile before approval.

## 1. Decision requested from the owner
Restrict EXECUTE on four hosted functions to `service_role` (the role the backend uses). Today `anon` and `authenticated` can call all four through `/rest/v1/rpc/…`.

## 2. Complete hosted facts (read-only, 2026-12-06)
| Function | Security | search_path | Hosted ACL (`proacl`) | anon | authenticated | service_role | Exact md5 / length | Preserved body |
|---|---|---|---|---|---|---|---|---|
| `kayad_create_lead_atomic(p_buyer uuid, p_dealer uuid, p_vehicle uuid, p_source text, p_source_reference text, p_estimated_value numeric)` | INVOKER | public | NULL (implicit PUBLIC) | yes | yes | yes | 98b0ce5ad2c2d53c55502c511f5ece45 / 1555 | `hosted-function-preservation/kayad_create_lead_atomic.body.sql` ✔ md5 verified |
| `kayad_transition_lead_atomic(p_lead_id uuid, p_new_stage text, p_actor_id uuid)` | INVOKER | public | NULL | yes | yes | yes | e64257b4815e2c2614e06150774ea0e5 / 2013 | …/kayad_transition_lead_atomic.body.sql ✔ |
| `kayad_transition_purchase_outcome_atomic(p_outcome_id uuid, p_next_status text, p_collection_status text, p_transfer_status text, p_reference text, p_reason text, p_ownership_vehicle_id uuid)` | **DEFINER** | public (no pg_temp) | `{=X/postgres,postgres=X/postgres,service_role=X/postgres}` | **yes** | **yes** | yes | 308918ea53527ff8f1d2dec7b67d3ec9 / 2298 | …/kayad_transition_purchase_outcome_atomic.body.sql ✔ |
| `kayad_listing_manually_sold(p_car_id uuid)` | INVOKER | public | NULL | yes | yes | yes | 52d0d3c62f23604ca7c9d476e88c3f83 / 880 | …/kayad_listing_manually_sold.body.sql ✔ |

All four have owner `postgres`; the transcribed bodies' exact-bytes MD5 equals hosted `md5(prosrc)`.

## 3. Caller analysis (backend source, r3 snapshot; current HEAD not re-searched on this host)
* create_lead / transition_lead → `backend/services/leadService.js` (service_role client).
* transition_purchase_outcome → `backend/utils/atomicTransactions.js` (service_role).
* listing_manually_sold → **no backend caller found**; called from SQL (policies/views/functions in the local migrations), so removing client EXECUTE could affect RLS policies or views evaluated as `authenticated`. **Required pre-check before approval:** `pg_depend`/policy search on hosted for references to `kayad_listing_manually_sold` (the hosted dependency CSVs in `dependency/` list policy→function edges; re-verify them).
* Client (anon/authenticated) callers: none found in `src/` by earlier stage-C search; not re-run in D2.

## 4. Security impact
* **Highest risk: `kayad_transition_purchase_outcome_atomic`.** SECURITY DEFINER, `=X` (PUBLIC) execute, **no caller or ownership check in the body**. Any unauthenticated REST caller who knows an outcome UUID can move it through the allowed state matrix (e.g. `payment_received` → `collected`/`completed`/`failed`), bypassing RLS. UUID guessing is infeasible, but any leaked id (URL, log, email link) suffices. Hosted currently holds 0 escrows/ledger entries; purchase-outcome row count was not queried.
* The three SECURITY INVOKER functions are bounded by RLS on `leads`, `lead_activities`, `cars`; exposure is lower but they still let any client invoke state transitions subject only to RLS.
* Gate 1 does not alter function bodies.

## 5. Proposed SQL (text for review only — not saved as an executable file, not run)
```sql
BEGIN;
REVOKE ALL ON FUNCTION public.kayad_create_lead_atomic(uuid,uuid,uuid,text,text,numeric)                  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_transition_lead_atomic(uuid,text,uuid)                                 FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_transition_purchase_outcome_atomic(uuid,text,text,text,text,text,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_listing_manually_sold(uuid)                                            FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayad_create_lead_atomic(uuid,uuid,uuid,text,text,numeric)                  TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_transition_lead_atomic(uuid,text,uuid)                                 TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_transition_purchase_outcome_atomic(uuid,text,text,text,text,text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_listing_manually_sold(uuid)                                            TO service_role;
COMMIT;
```
Rehearsal evidence (disposable DB with hosted ACLs reproduced, Stage D): after the block anon=false, authenticated=false, service_role=true; re-running is idempotent.
Caveat for `kayad_listing_manually_sold`: if any RLS policy/view evaluated as `authenticated` calls it, revoking EXECUTE would break that query for end users → verify first (§3). If dependent, exclude it from Gate 1.

## 6. Pre-change verification (read-only)
1. Confirm signatures and ACLs exactly as §2 (`pg_proc`, `has_function_privilege`).
2. Confirm md5 of each `prosrc` equals §2 (body unchanged since preservation).
3. `pg_depend`/policy search for dependents of `kayad_listing_manually_sold`.
4. Take a Supabase backup/PITR marker.

## 7. Rollback
`GRANT EXECUTE ON FUNCTION <sig> TO PUBLIC;` for each of the four signatures restores the original implicit-PUBLIC state for the three with NULL ACL; for `transition_purchase_outcome` the original ACL was `{=X/postgres,postgres=X/postgres,service_role=X/postgres}` which the same `GRANT … TO PUBLIC` restores. (Re-granting re-exposes; use only if a legitimate client path breaks.)

## 8. Post-change verification (read-only)
Re-run §6.1; expect anon=false, authenticated=false, service_role=true, owner unchanged, md5 unchanged. Smoke-test lead creation and purchase-outcome transition through the backend (service_role).

## 9. Status
**NOT APPLIED. AWAITING OWNER APPROVAL.** Gate 1c is withdrawn and not revived.
