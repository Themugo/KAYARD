# KAYARD Stage D3 — Financial Test Certification (2026-12-06)

All tests ran on **disposable PostgreSQL 16.15** (`127.0.0.1:54329`) with synthetic fixtures. No hosted database was written. Statuses: PASS / FAIL / BLOCKED / NOT RUN. A test is PASS only if it verified resulting state; where a ledger entry is relevant it is stated whether ledger entries were verified.

## Carried from D2 (rehearsal_e: hosted bodies on the ≤20260922 chain, 4 hosted accounts)
44 results: **PASS 31, FAIL 12 (each a hosted defect), NOT RUN 1**. Files: `tests/d2_financial_tests.sql`, `tests/d2_results_final.txt`. Includes escrow funding/release/refund ledger checks, dispute resolution including partial refund, payout posting, concurrency (4× dispute resolve → 1 success; 4× payout paid → 1 posting), forced failures, and type-aware ledger reconciliation.

## New in D3
| # | Test | Status | State verified | Ledger verified |
|---|---|---|---|---|
| O1–O15 | Chat outbox: atomic append, replay, authorization, claim, lease, retry/backoff, dead-letter, terminal done, purge, grants (see `KAYARD-D3-CHAT-OUTBOX-RESULTS.txt`) | PASS (15/15) | yes | n/a (no money) |
| O-C | 4 parallel claimers × 40 events | PASS (40 claimed, 0 duplicate) | yes | n/a |
| CP-1 | `kayad_admin_get_control_plane` audit-aggregate construct | FAIL (42803 reproduced on the identical SQL construct; function not run against stub tables) | construct only | n/a |
| S5B-1 | Stage 5B candidate applies cleanly; snapshot returns bootstrap open | PASS (run in D2 on rehearsal_f) | yes | n/a |

## Requested areas not completed in D3
| Area | Status | Reason |
|---|---|---|
| Auctions / competing bids (hosted `place_bid`, `settle_bid_payment`) | NOT RUN in D3 (D2 covered account-1100 failure at primitive level) | time |
| Purchase settlement (`settle_purchase_payment`) | BLOCKED | `purchase_outcomes` absent from the ≤0922 test chain; needs a hybrid DB |
| Subscription charges/renewals (Gate 1b bodies) | NOT RUN | bodies preserved but not executed; they post no ledger entry by source |
| Inspection payment / refund / settlement (hosted bodies) | NOT RUN | hosted `process_inspection_payment` read and defects noted from source only |
| Report download (fee posting) | NOT RUN | source-reviewed only |
| Payment callbacks / duplicates / reversals | NOT RUN | no callback RPCs exercised |
| Forced mid-function failures for D3-extracted functions | NOT RUN | |
| Concurrent requests beyond dispute/payout/outbox | NOT RUN | |
| Full ledger reconciliation on D3 functions | NOT RUN | |
| Disposable confirmation that Gate 1 revocation leaves the sale-guard triggers working | NOT RUN | recommended |

Nothing in the NOT RUN / BLOCKED rows is reported as passing.
