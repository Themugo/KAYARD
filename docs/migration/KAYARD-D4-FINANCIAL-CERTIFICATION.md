# KAYARD D4 — Financial Certification
Do not mark untested workflows passed. Hosted not modified.
| Workflow | Status |
|---|---|
| Pause/payout controls | FAILED (flags unenforced; P2b-P2f) |
| Report download | FAILED (F1) |
| Service-job refund | FAILED (F2) |
| Bid settlement ledger (1100) | FAILED on hosted chart (F3) |
| Inspection payment | FAILED/defects (F4) |
| Subscription activation | FAILED (ON CONFLICT error on hosted body; no ledger; replay cancels) |
| Forced mid-function failure (report download) | PASSED |
| Idempotent replay (report download, inspection payment) | PASSED |
| Auctions and competing bids | NOT RUN |
| Purchase settlement | BLOCKED (needs hybrid DB with purchase tables) |
| Payment callbacks / duplicates / reversals | NOT RUN |
| Inspection refunds | NOT RUN (hosted function present; no backend caller) |
| Financial concurrency (incl. pause change mid-flight) | NOT RUN |
| Subscription renewals | NOT RUN |
| Gate 1 disposable revocation | PASSED (15/15) |
**Certification: NOT GRANTED.**
