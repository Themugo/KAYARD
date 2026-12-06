# KAYARD Stage D3 — Ledger Canonical Model Proposal (2026-12-06)

**No production account was created, removed, renamed or renumbered.** Hosted `ledger_accounts` has 4 rows; hosted `ledger_entries` has 0 rows; every balance is 0 (read-only, 2026-12-06).

## Evidence
| Code | Hosted (type) | Local seed (15 accounts) |
|---|---|---|
| 1000 | asset | Cash — M-Pesa |
| 1100 | **absent** | Escrow Holdings |
| 1200 | **absent** | Bank |
| 2000, 2100, 2200 | absent | Escrow Payable, Refund Payable, Commission Payable |
| 3000 | absent | Retained Earnings |
| 4000 | revenue | Commission Revenue |
| 4100/4200/4300/4400/4410 | absent | Subscription, Inspection Fees, Listing Fees, Auction Bid Confirmation, Auction Security Forfeiture |
| **5000** | **expense** (Dealer Payout Expense / Clearing) | **B2C Disbursement Payable** |
| 5100 | liability | Inspection Provider Payable |

Which functions use which accounts: hosted function bodies reference 1000, 4000, 5000, 5100, and `kayad_settle_bid_payment_atomic` credits 1100. The local latest chain uses 1000, 1200, 2000, 2100, 4000, 4400, 4410, 5000, 5100. The local refund path needs 1200, and the local escrow functions need 2000/2100.

## Account 5000 conflict
The same code carries different meaning and **different account type** (expense on hosted, liability-style payable locally). The hosted payout function posts to 5000 as a payout expense/clearing account; the local chain posts disbursements to a payable. Because hosted has zero entries, nothing has been posted under either meaning, so the conflict can be resolved without restating history. The balance sign convention is type-dependent (assets and expenses increase on debit; liabilities, equity and revenue on credit), so leaving the hosted account typed `expense` while local code treats it as a payable would produce wrong-signed balances and a failed reconciliation equation (assets + expenses = liabilities + equity + revenue).

## Proposed canonical model (for owner decision)
Adopt the **local 15-account chart** as canonical because it already encodes the escrow, refund, commission, subscription and inspection flows, and is the only model under which the local functions work. Required migration-time mapping:

| Account | Disposition |
|---|---|
| 1000, 4000, 5100 | Required, already exist on hosted; meaning matches local. Keep. |
| 1100 Escrow Holdings, 1200 Bank | Required (bid settlement; refunds). Missing on hosted → add. |
| 2000, 2100, 2200 | Required (escrow, refund, commission payables). Missing → add. |
| 3000 | Required for equation balancing / closing. Missing → add. |
| 4100, 4200, 4300, 4400, 4410 | Required by revenue streams. Subscription revenue (4100) is not posted by any hosted subscription function today. |
| **5000** | **Misclassified on hosted** (typed expense, used as clearing). Decision needed: (a) retype to liability "B2C Disbursement Payable" (allowed while 0 entries), and re-point the hosted payout function; or (b) keep expense and renumber the local meaning to a new code (e.g. 5200). Recommendation: (a), because hosted has no history and local code is consistent. |
| 1100 posting semantics | Hosted bid settlement *credits* 1100; with 1100 as an asset (Escrow Holdings) a credit reduces an asset, which is only right if the debit side is the same family. Needs a posting-table review before any account is added. |

Obsolete: none identified for deletion. Hosted accounts 1000/4000/5100 stay; 5000 is the only one needing change.

## Migration implications (not applied)
1. Adding accounts is additive and safe while the ledger is empty; retyping 5000 is only safe while it has no entries (verify count immediately before).
2. Hosted functions that reference accounts must be reconciled with the chosen model **in the same release** (settle_bid_payment, mark_dealer_payout, process_inspection_payment, report download).
3. Escrow release/refund functions currently post nothing (DEF-02), so account 2000/2100 will not be used until corrected.
4. Reconciliation checks must be type-aware (as in D2 test E5a).

Test evidence: D2 tests ran the hosted bodies on a disposable database seeded with the four hosted accounts; posting to a missing account raises, as expected.
