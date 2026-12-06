# KAYARD-15 — Financial integrity certification (Stage D3)
Scope honesty: this is a PARTIAL certification. Tested on disposable PostgreSQL 16.15 only, synthetic data, local replayed source plus one hosted-body variant. Production was not touched. Scripts: `tests/d3_financial_tests.sql`, `tests/d3_results_run1.txt`, concurrency harness commands recorded below.

## Money-moving function inventory (hosted, 123 public functions)
Ledger: `kayad_post_ledger_entry_atomic`, `kayad_reverse_ledger_entry_atomic`, `kayad_rebuild_ledger_balances`, `kayad_record_financial_workflow_event_atomic`. Escrow: `kayad_transition_escrow_atomic`, `kayad_verify_escrow_funding_atomic`, `kayad_settle_purchase_payment_atomic`, `kayad_transition_purchase_outcome_atomic`, `kayad_open/transition/resolve_dispute_atomic`, `kayad_append_dispute_evidence_atomic`, `kayad_prepare_dealer_payout_atomic`, `kayad_mark_dealer_payout_atomic`. Auctions: `kayad_place_bid_atomic`, `kayad_auto_bid_atomic`, `kayad_confirm/settle_bid_payment_atomic`, `kayad_close/start/extend_auction_atomic`. Subscriptions: activate/cancel/grant/reactivate/revoke/expire dealer subscription. Inspections: `kayad_process_inspection_payment_atomic`, `_refund_atomic`, `kayad_generate/mark_inspection_settlement_*`, `kayad_purchase_inspection_report_download`, admin resolve dispute. Wallet/withdrawal/auction-security-hold/refund-to-wallet functions are LOCAL-ONLY (absent on hosted, see KAYARD-17).

## Invariants established (from source + tests)
I1 ledger entry unique on `(external_reference, source)`; I2 each entry debits one account and credits another for the same amount (sum of `ledger_accounts.balance` stays 0); I3 amount > 0; I4 accounts must differ and exist; I5 `ledger_entries` are append-only (hosted trigger `kayad_ledger_entries_immutable`, reversals by compensating entry); I6 refunds cannot exceed `total_price` minus prior non-cancelled refunds; I7 refund and payout rows carry a ledger reference.

## Results (all on disposable DB)
| ID | Test | Result |
|---|---|---|
| L1 | duplicate external reference creates one entry, second call returns `idempotent:true` | PASS |
| L2 | account balances sum to zero after posting | PASS |
| L3 | negative amount rejected | PASS |
| L4 | same debit/credit account rejected | PASS |
| L5 | missing account rejected, no partial entry | PASS |
| R1 | first partial refund (200 of 1000) | PASS |
| R2 | second partial refund after `partial_refund` (local source) | **FAIL — DEFECT** "Booking has no settled payment to refund" |
| R3 | over-refund rejected | PASS, but rejected for the wrong reason (booking state) in this run; the sizing rule is exercised by concurrency test C3 |
| R5 | second partial refund using HOSTED body (account 1000) | PASS |
| R6 | ledger sum zero after refunds | PASS |
| D1 | local `kayad_transition_dispute_atomic` executes | **FAIL — DEFECT** `record "v" has no field "disputeworkflowstatus"` |
| A1/A2 | anon / authenticated cannot execute ledger post / refund | PASS (permission denied) |
| C1 | 20 parallel posts, same reference | 1 entry, balances moved once (1000 = +100, 4000 = −100) PASS |
| C2 | 10+10 parallel opposite-direction posts, distinct references | 20 entries, 0 deadlocks, sum of balances 0.00 PASS |
| C3 | 10 parallel refunds of 600 on a 1000 booking | exactly 1 refund row (600), 2 ledger entries, sum 0.00 PASS (row locks serialise) |
Atomicity: L5 shows no partial ledger row on failure; refund function wraps booking, refund, ledger and transaction rows in one function (single transaction). A forced mid-function failure test was NOT run.

## Defects documented (reproduced, not fixed in source)
1. Local `kayad_process_inspection_refund_atomic` blocks later partial refunds and posts to non-existent-on-hosted account 1200 (hosted body already fixed). 
2. Local `kayad_transition_dispute_atomic` is unusable (unquoted camelCase). Hosted body is correct and stricter.
3. Hosted `ledger_accounts` holds 4 accounts, local seed 15 accounts: any local-only function posting to 1100/1200/2000… fails on hosted until accounts are seeded (data backfill, needs approval).

## NOT TESTED (explicit)
Escrow transitions, bid/auction settlement, subscription activation, payout preparation/marking, payment callbacks replay, wallet functions, refund-reversal linkage, authorisation inside SECURITY DEFINER bodies for non-ledger functions, full audit-trail completeness. The ten newer money functions that differ from both local versions have not been read at definition level (KAYARD-D1 §3).

## Certification status
NOT CERTIFIED for production parity. Ledger posting primitive and inspection refund (hosted body) behave correctly under the tested invariants; the rest is untested.
