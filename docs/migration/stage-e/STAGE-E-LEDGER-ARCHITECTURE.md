# STAGE E — Ledger Architecture (E1)

Stage E, 2026-12-06. Scope: local implementation and disposable-database certification only. Hosted Supabase was not written to. Nothing staged, committed, pushed or deployed.

Migration `20261207100000_stage_e_ledger_foundation.sql`.
- `ledger_transactions` (header: pending → posted/failed/reversed) and immutable `ledger_lines`. Amounts are bigint minor units, KES only (CHECK).
- Balance (debits = credits, ≥ 2 lines) enforced by a trigger on pending → posted. Lines cannot be updated, deleted or truncated.
- Idempotency: UNIQUE (txn_type, idempotency_key) plus payload hash (different payload under same key is rejected). Provider reference unique per (provider, provider_reference, txn_type).
- Reversal: a new opposite transaction, once per original (`kayad_fin_reverse`).
- Single entry point `kayad_fin_post` (SECURITY DEFINER, `search_path = public, pg_temp`, service_role only): validates whole numbers (max 2^53−1), calls the pause guard, advisory-locks the idempotency key, locks accounts in code order (0 deadlocks in 40 opposite-direction concurrent postings).
- Derived balances: view `ledger_account_balances_v`.
- Legacy `ledger_entries` / `kayad_post_ledger_entry_atomic` are untouched. **Two ledgers coexist** until each money function is migrated (register SE-09, NOT STARTED).
- No reconciliation job yet (SE-08).
