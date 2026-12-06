# KAYARD D4 — Offer-Settlement Security Review
Two PUBLIC-ACL functions (proacl NULL), both SECURITY DEFINER, return trigger:
- `kayad_offer_settlement_payment_guard` md5 b2082a1440b9613e3e369f6db33051e4 (950 chars)
- `kayad_offer_settlement_payment_status` md5 5564294d2fd93e8fe31169f581315e9a (846 chars)
(`kayad_offer_settlement_outcome`, md5 11926e19e0a0c6f51130a1bb76b04c9e, also PUBLIC trigger fn.) Exact bodies preserved in `hosted-function-preservation-d3/`-style files (d4bodies); not overwritten.

## Callers
Only table triggers and `ci/db-journeys/08_personal_listing_hosted_schema.mjs`. No backend/src RPC caller.

## Disposable-clone test (os_test)
- anon and authenticated HAVE EXECUTE (has_exec = t).
- Direct invocation via RPC fails: "trigger functions can only be called as triggers" (compilation error) — **no RPC exposure; not exploitable as a callable function**. PASS.
- The non-PUBLIC siblings (begin_payment, cancel, log, sweep) correctly return permission denied for anon/authenticated.
## Consequences
Ledger/audit/offers/purchases not reachable through these functions by clients. Hosted has 0 offers/settlements/events, so no data at risk.
## Recommendation (targeted, not applied)
`REVOKE EXECUTE ON FUNCTION ... FROM PUBLIC, anon, authenticated` for the three trigger functions as defense-in-depth; trigger firing does not require caller EXECUTE on trigger functions invoked by table DML (rehearse on disposable before approval). Severity: low. Also keep search_path pinned; owner is postgres.
