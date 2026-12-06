# KAYARD D4 — Stage Closeout
Hosted production: read-only. No migrations, grants, function replacement, ledger/domain changes. Git: branch r18-mobile-nav-closure-v2, HEAD ec490256ae3562ef1dfdb73c57e3d3a6b861b408, 1 stash, 17 modified, 0 staged (read-only verified).
## Reproduced defects
Admin can suspend/ban superadmin (A1/A2) and ban peer admins; no last-superadmin guard (source); pause flags unenforced in 5 money paths (P2b-f); report-download fee booked as cash without payment; service-job refunded without money movement; bid settlement fails on 1100 / negative if asset; inspection payment repricing and cancelled-booking payment; subscription activation ON CONFLICT error, no ledger, replay cancels; Gate 1b grant leaves activation broken.
## Source-only observations
Identity executor does not revoke sessions; money functions other than the five tested contain no pause references; Stage 5B env-owner lockout on snapshot; offer-settlement trigger functions PUBLIC (not RPC-callable); admin control plane has no migration source; 52 of 95 referenced function names absent on hosted (see matrix).
## Tests passed
Owner governance OW1-14, 16-29 (except OW15); Gate 1 15/15; Gate 1b 12/13; offer-settlement RPC exposure nil; admin A3-A5, A7-A12; forced-failure rollback; idempotent replays.
## Tests failed
OW15; Gate 1b G1B-8; A6 (inconclusive); all pause enforcement tests (defect reproductions).
## Blocked
Purchase settlement end-to-end; concurrent pause change.
## Not run
Auctions/competing bids, callbacks/duplicates/reversals, inspection refunds, subscription renewals, general financial concurrency, settlement-trigger path in Gate 1, six non-PUBLIC offer-settlement bodies not transcribed, caller search of dirs outside backend/src/supabase/scripts/tests/e2e/ci.
Awaiting owner authorization. No stage beyond D4 started.
