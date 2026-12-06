# KAYARD D2 — Ledger account reconciliation (15 local vs 4 hosted)

Date 2026-12-06. Read-only on hosted; **no accounts were inserted, deleted or renumbered anywhere except the disposable `rehearsal_e` copy.**

## 1. Hosted facts
`ledger_accounts` (4): 1000 Platform Cash / Settlement Account (asset), 4000 Platform Commission Revenue (revenue), 5000 Dealer Payout Expense / Clearing (expense), 5100 Inspection Provider Payable (liability). All balances **0**. `ledger_entries` count **0**. `escrows` count 0. **No posted transactions exist on hosted**, so any account decision currently affects no historical data.

## 2. Local seed (15) and who uses each account
| Code | Local name (type) | Hosted? | Hosted functions that reference it | Local-latest functions that reference it | Assessment |
|---|---|---|---|---|---|
| 1000 | Cash – M-Pesa | yes (renamed "Platform Cash / Settlement") | mark_dealer_payout, mark_inspection_settlement_paid, process_inspection_payment, process_inspection_refund, purchase_inspection_report_download, resolve_dispute, settle_bid_payment | same set + auction/wallet functions | in use both sides; purpose differs by name only |
| 1100 | Escrow Holdings | **no** | **settle_bid_payment (credit side!)** | — (local settle_bid uses 4400) | hosted function depends on a missing account → would raise (D2-NEW-8) |
| 1200 | Bank Account | no | none | verify_escrow_funding, process_inspection_refund, complete_escrow_refund | **local refund and funding paths need it; hosted paths do not use it** |
| 2000 | Escrow Payable | no | none | transition_escrow, resolve_dispute, verify_escrow_funding, reaward/reconcile/forfeit auction | needed by local escrow model |
| 2100 | Refund Payable | no | none | transition_escrow (refund), resolve_dispute, auction refunds, wallet withdrawal | needed by local refund model |
| 2200 | Commission Payable | no | none | none found in function bodies | seed only (unused) |
| 3000 | Retained Earnings | no | none | none | seed only |
| 4000 | Commission Revenue | yes | process_inspection_payment/refund, purchase report download, resolve_dispute | transition_escrow, resolve_dispute, inspection | in use |
| 4100 | Subscription Revenue | no | none | none found | seed only (subscription ledger not wired) |
| 4200 | Inspection Fees | no | none | none | seed only |
| 4300 | Listing Fees | no | none | none | seed only |
| 4400 | Auction Bid Confirmation Revenue | no | none | settle_bid_payment | needed by local auction path |
| 4410 | Auction Security Forfeiture Revenue | no | none | forfeit_auction_winner_security_holds | needed by local auction path |
| 5000 | B2C Disbursement Payable (local) / Dealer Payout Expense–Clearing (hosted) | yes — **different meaning and type** | mark_dealer_payout, resolve_dispute | transition_escrow, resolve_dispute, auction reaward | **name/type mismatch: hosted 5000 is an expense, local 5000 is a payable**; balances would be interpreted with opposite sign |
| 5100 | Inspection Provider Payable | yes | inspection functions | inspection functions | consistent |

## 3. Special attention: refund function and account 1200
Hosted `kayad_process_inspection_refund_atomic` references **1000, 4000, 5100** and **not 1200**. Local latest references **1200, 4000, 5100**. If the local version were deployed unchanged on hosted, every inspection refund would raise "Debit/Credit ledger account not found: 1200" (primitive behaviour proven, E3i) — a hard failure of refunds, not a silent error. Conversely `kayad_complete_escrow_refund_atomic` (local, among the 44 missing) uses 1000/1200/2100.

## 4. Decision the owner must make (none taken)
* **Option A — keep hosted's 4-account model:** local functions must be rewritten to hosted accounts (hosted escrow/dispute functions already follow this, but hosted escrow release/refund/funding post nothing, D2-NEW-2/3).
* **Option B — adopt the 15-account chart:** requires an approved migration introducing accounts 1100/1200/2000/2100/2200/3000/4100–4410 and resolving the **5000 meaning clash** (re-code one side) before any local function replaces a hosted one. With 0 ledger entries on hosted today, B is *safe to introduce additively* now; the 5000 clash must be resolved first because `mark_dealer_payout`/`resolve_dispute` post to 5000 as an expense and local functions treat 5000 as a payable.
* Whichever is chosen, hosted `settle_bid_payment` must not credit 1100 unless 1100 exists.
* Obsolete: 2200, 3000, 4100, 4200, 4300 have no function that posts to them in either codebase (candidates for "do not introduce until a posting function exists").

## 5. Safe-to-introduce classification
| Account | Safe to introduce on hosted (additive INSERT, zero history) |
|---|---|
| 1100, 1200, 2000, 2100, 4400, 4410 | yes, once Option B chosen (needed by local functions) |
| 2200, 3000, 4100, 4200, 4300 | not yet — no consumer |
| 5000 | **NO — meaning/type conflict; resolve first** |
No ledger changes were made; this is a recommendation only.
