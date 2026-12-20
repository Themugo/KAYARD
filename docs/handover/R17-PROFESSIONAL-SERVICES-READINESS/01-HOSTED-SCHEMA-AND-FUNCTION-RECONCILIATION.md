# 01 — Hosted Schema & Function Reconciliation (R17 Phase 2, read-only)

Hosted access was **read-only** (catalogue queries only). Nothing was applied to hosted.

## Findings
| Finding | Detail | Classification |
|---|---|---|
| Hosted migration ledger | last version `20260922060457`; repository has 104+ later migrations (227 files total) | **Expected for an un-promoted environment — not an error, but the rollout is a full-chain replay, not four migrations** |
| Hosted business data | 4 users; 0 providers, staff, bookings, jobs; 0 `ghost_checker` users | Nothing to backfill or migrate; only schema/functions |
| R16/R16B/R17 objects on hosted | org, professional-profile, garage and gate functions absent | Expected (not yet deployed) |
| `kayard_find_nearby_inspection_providers` | exists **only on hosted** (ledger `20260922*`), absent from repository | **Drift — reconciled in R17** by reviewed additive migration `20261203100000` |
| Other hosted-only functions | 27 hosted-only functions, 35 whose body differs from the repo | **NOT VERIFIED** beyond the nearby function; require a restored-copy diff (doc 09) |

## The hosted nearby function (captured verbatim, read-only, 2026-11-30)
Preserved in full in `supabase/rollback/20261203100000_provider_capacity_and_nearby_reconciliation.rollback.sql`. Key behaviours of the hosted body: `LANGUAGE sql`, `SECURITY DEFINER`, `search_path public, pg_temp`; selects `verification_status='verified'`, lifecycle in (`VERIFIED`,`ACTIVE`), status not in (`rejected`,`suspended`,`inactive`); radius = `least(p_radius_km, service_radius_km)`; returns a fixed business-only column list (no user/staff data).

## Reconciliation in `20261203100000`
Same name, argument list and return type (`jsonb`). Differences (each intentional):
* Eligibility equals the application predicate (`status='active'`, verified, lifecycle `ACTIVE`, canonical `business_type`) — hosted allowed `VERIFIED`-stage and `pending` status; stricter now.
* Coordinates validated (`22023 invalid coordinates`); radius bounded 1–200; result capped at 100.
* Adds `accepting_assignments` (boolean from the single capacity function). Additive key.
* Execute granted to `service_role` only.
* Rollback restores the captured hosted body exactly (and optionally drops it where it did not exist).
Journey 52 N1–N10 verify the behaviour; N3/N4 verify no private fields.

## Ledger/object discrepancy classes
1. *Ledger behind repository* — expected; resolved by full-chain replay (rehearsed on a disposable DB from the 0922 ledger point, doc 09).
2. *Object on hosted, not in repo* — one resolved (nearby); 26 others unverified.
3. *Same object, different body* — 35 unverified.
Until class 2/3 are diffed on a restored copy, **do not apply the chain to hosted production**.
