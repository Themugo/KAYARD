# KAYARD Stage D1 — Definition-level function comparison
Evidence class: HOSTED read-only catalog queries (project `ubvgixwhfybbyjuvxboj`, PostgreSQL 17.6, reverified) vs disposable replays (PostgreSQL 16.15; `rehearsal_a` = full 228-file chain, `rehearsal_d` = chain through 20260922). Nothing was applied to hosted.

## 1. Whole-catalogue result (123 hosted public functions)
Compared by md5 of whitespace-normalised `prosrc`:
| Result | Count |
|---|---|
| Hosted = latest local source (full chain) | 71 |
| Hosted = local source as of 20260922 only (hosted is BEHIND later local migrations) | 8 |
| Differs from both | 19 (includes `rls_auto_enable`, platform) |
| Hosted-only (no local source) | 25 + `rls_auto_enable` (see KAYARD-14) |
Name-level equality is therefore NOT parity: 27 of the 98 same-named functions differ in body.

### Hosted behind local (8): hosted holds the older body
`kayad_auto_bid_atomic`, `kayad_confirm_bid_payment_atomic`, `kayad_create_lead_atomic`, `kayad_extend_auction_atomic`, `kayad_post_ledger_entry_atomic`, `kayad_rebuild_ledger_balances`, `kayad_settle_bid_payment_atomic`, `kayad_start_auction_atomic`. These are auction/ledger money functions. Later local migrations (20261002–20261123) improved them but were never applied to hosted. Classification HISTORY_MISMATCH / MISSING_FROM_HOSTED. Business impact of the missing improvements was NOT analysed line by line (NOT TESTED); owner approval needed before any replacement.

### Differs from both (19)
Hosted carries bodies that exist in no local migration (hosted hotfixes) or that were edited after the local source.

## 2. The 17 previously flagged mismatches (hosted vs ≤0922 local)
Method: split bodies on `;`, normalise whitespace, hash each statement, align (files `dependency/KAYARD-D1-*statement-hashes*.txt`), then read the differing bodies side by side.
| Class | Functions |
|---|---|
| Cosmetic only (identical logic; whitespace, variable names, `||` spacing, nested-if flattening) — 13 | governance_touch_updated_at, increment_car_views, append_dispute_evidence_atomic, bridge_inspection_execution, create_inspection_provider_application, expire_dealer_subscriptions_atomic, generate_inspection_settlement_atomic, get_or_create_inspection_chat, inspection_report_immutability_guard, open_dispute_atomic, prepare_dealer_payout_atomic, submit_inspection_review_atomic, register_vehicle_identity |
| Minor behavioural — 1 | mark_inspection_settlement_paid_atomic (hosted also sets `updated_at=now()` on the settlement) |
| MATERIAL — 3 | apply_dealer_verification_atomic, process_inspection_refund_atomic, transition_dispute_atomic |

### 2.1 `kayad_apply_dealer_verification_atomic(p_user,p_action,p_admin,p_reason)` — SECURITY: hosted is much stricter
Hosted adds: reason required (trimmed); admin must be `approved`, not banned, role admin/superadmin; row-locks admin; honours `admin_control_state.changes_locked`; calls hosted-only `kayad_admin_authorize_capability(p_admin,'dealers.manage',reason)`; locks target; blocks promoting a superadmin; requires an existing dealer row; clears ban/suspension on approve; raises if no verification row; writes `audit_logs`. Local ≤0922 source only checks admin role, silently continues when the dealer is missing, and writes no audit row.
Implication: replaying local source over hosted would REMOVE authorisation, kill-switch and audit controls. Resolution: do not replace; capture the hosted body as a forward migration (needs the 26-function extraction, KAYARD-14). Backend caller: `rpc("kayad_apply_dealer_verification_atomic")` (3 sites).

### 2.2 `kayad_process_inspection_refund_atomic(p_booking_id,p_amount,p_reason,p_user_id)` — MONEY: hosted is the working version
Differences: (a) hosted accepts `payment_status='partial_refund'`, local source rejects it, so a second partial refund can never succeed; (b) hosted debits ledger account `1000` where local source debits `1200`; hosted `ledger_accounts` contains only 1000/4000/5000/5100 (no 1200), so the local source cannot post on hosted; (c) hosted clamps commission rate with `greatest(...,0)`; (d) hosted returns `providerAmountReversed`.
Disposable evidence: local source: first partial refund PASS, second partial refund FAIL "Booking has no settled payment to refund" (test R2); hosted-body variant: PASS (R5). Resolution: keep hosted; local source is the defective one.

### 2.3 `kayad_transition_dispute_atomic(...)` — MONEY/WORKFLOW: local source is broken
Local source references `v.disputeWorkflowStatus` unquoted, but the column is camelCase (`"disputeWorkflowStatus"`). Disposable test D1: `record "v" has no field "disputeworkflowstatus"` on every call. Hosted body quotes the identifiers and is also stricter: `resolved` requires a recorded resolution; `closed` only from resolved/appealed; no direct open→resolved/closed. Resolution: keep hosted; local source must be superseded by a forward migration.

## 3. Newer-money functions that differ from BOTH local versions (statement-level magnitude only)
| Function | hosted stmts | local stmts | ≈differing | similarity |
|---|---|---|---|---|
| kayad_settle_purchase_payment_atomic | 55 | 55 | 1 | 0.98 |
| kayad_place_bid_atomic | 38 | 41 | 26 | 0.61 |
| kayad_register_identity_atomic | 12 | 10 | 8 | 0.55 |
| kayad_create_dealer_listing_atomic | 34 | 38 | 24 | 0.44 |
| kayad_resolve_dispute_atomic | 61 | 60 | 54 | 0.40 |
| kayad_transition_escrow_atomic | 50 | 54 | 38 | 0.37 |
| kayad_verify_escrow_funding_atomic | 23 | 44 | 38 | 0.30 |
| kayad_process_inspection_payment_atomic | 36 | 39 | 44 | 0.13 |
| kayad_mark_dealer_payout_atomic | 24 | 20 | 31 | 0.09 |
| kayad_find_nearby_inspection_providers | 2 | 8 | 8 | 0.00 |
STATUS: definition-level reading NOT COMPLETED for these ten (budget). They are MONEY-CRITICAL: escrow transition/verification, dispute resolution, payout, inspection payment. Required evidence: `pg_get_functiondef` for each from the owner extraction SQL, then side-by-side review against local source and the financial invariants in KAYARD-15. Do not replace any until done.

## 4. Attributes not yet compared
Search path, volatility, parallel safety, strictness, leakproof and owner were compared only for the functions shown in earlier inventories (hashes at md5 level). Owner is `postgres` for every hosted function inspected. A full attribute CSV remains outstanding.
