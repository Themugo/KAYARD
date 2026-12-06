# KAYARD D5 — Canonical Financial Architecture (specification only; nothing applied)
Evidence tags: [R] reproduced defect, [S] source observation, [M] metadata observation, [I] inference, [U] unverified, [C] corrected and retested. No item below is [C]; nothing has been corrected yet.

## 1. Facts that constrain the design
- Hosted ledger has 4 accounts, 0 entries, 0 escrows, 0 payments, 0 purchase outcomes [M, read-only, D3/D4].
- Ledger primitive `kayad_post_ledger_entry_atomic`: idempotent on (external_reference, source), raises on a missing account code, balances by account type, numeric amounts [S + disposable D2].
- Business status values (`refunded`, `paid`, `released`, `settled`, subscription `active`) are currently set without a matching ledger or refund record in at least: service-job refund, report download, subscription activation, escrow release/refund [R: D4 F1, F2, H-S2; S: DEF-02].
- Pause flags are not read by any money function [R: D4 P2b-P2f].
Because hosted has no financial history, a new posting layer can be introduced additively now. That window closes the first time a real transaction posts.

## 2. Model
**One posting primitive, many business functions.** Business functions never insert ledger rows. They call `kayad_fin_post(txn)` which writes one header and N lines in one statement.
- `ledger_transactions(id, txn_type, currency, reference, idempotency_key, source_table, source_id, actor_id, actor_kind, created_at, audit_event_id)`; UNIQUE(txn_type, idempotency_key) and UNIQUE(source_table, source_id, txn_type) where one-per-record applies.
- `ledger_lines(txn_id, account_code, side, amount_minor bigint CHECK >0)`.
- A DEFERRED constraint trigger asserts SUM(debit)=SUM(credit) per (txn, currency) at COMMIT. Unbalanced transactions cannot commit. Lines are immutable (existing immutability trigger kept); corrections are new reversing transactions.
- Amounts are `bigint` minor units. KES has 2 decimals, so 1 KES = 100 minor units. Floating point is prohibited. Percentages use basis points with an explicit rounding rule (decision DEC-B3: recommend half-up on the commission, remainder to the seller so the parts always sum to the whole).
- Currency: single currency KES is recommended for launch (decision DEC-B4). The `currency` column is mandatory and a CHECK restricts it to KES until multi-currency is approved. If multi-currency is ever enabled, every transaction balances within its own currency; cross-currency conversion needs two balanced transactions via an FX clearing account.
- Existing `kayad_post_ledger_entry_atomic` stays as a thin compatibility wrapper until all callers migrate, so there is no dual source of truth: wrapper writes into the same new tables.

## 3. Mandatory lifecycle (every money function)
1 authenticated actor (non-NULL, resolved server-side) → 2 authority and ownership → 3 tenant/business scope → 4 `kayad_fin_assert_open(op_class)` (pause control, FOR SHARE lock on control row) → 5 current-state validation → 6 amount, currency, reference validation against the verified payment record, not the caller → 7 row locks in a fixed order (payment, business record, escrow/balance, account) to avoid deadlocks → 8 idempotency lookup before any write → 9 state transition → 10 `kayad_fin_post` → 11 audit event → 12 commit.
Status columns that mean money moved (`paid`, `refunded`, `released`, `settled`) are protected by a CHECK or trigger requiring a non-null `ledger_txn_id` that references a committed balanced transaction. This makes the contradiction states reproduced in D4 impossible by construction.

## 4. External payment providers
The provider call is never inside the database transaction. Three durable stages:
1. **Intent** (local txn): create `payment_intents` row (pending), idempotency key, amount, no ledger entry.
2. **Callback inbox**: every provider callback is first stored raw and verified (signature, amount, currency, reference) in `provider_events` with UNIQUE(provider, provider_event_id). Duplicates are no-ops. Storing is allowed even during a pause.
3. **Apply** (local txn): a worker applies the verified event: status transition + ledger post + audit. Unmatched or mismatching events go to a reconciliation queue and never post.
Reconciliation job: compares provider statements to ledger cash account 1000 daily; differences open reconciliation issues (existing `kayad_reconciliation_issue_rows` caller is a missing function; recover or replace [M]).
Recovery: intents stuck in pending beyond a deadline are queried at the provider, then expired or applied. Retries use the same idempotency key.

## 5. Reversals and administrative adjustments
Reversal = new transaction with `reverses_txn_id`, equal opposite lines, allowed once per original. Administrative adjustment = typed transaction `admin_adjustment`, requires dual approval (existing `admin_action_requests` mechanism, riskLevel critical), reason and evidence, and is excluded from pause only if explicitly marked emergency.

## 6. Reconciliation invariants (run continuously and in certification)
(a) every balanced txn; (b) every `paid/refunded/released/settled` row has a committed txn; (c) per-account balance = sum of lines, type-aware; (d) no negative asset or liability beyond configured overdraft; (e) escrow account 2000 equals the sum of open escrow balances; (f) provider cash matches 1000.

## 7. Migration posture
New tables and functions are additive. Old posting wrapper remains. Switch each business function one at a time behind the pause guard, each with disposable rehearsal. No hosted account is touched by this document.
