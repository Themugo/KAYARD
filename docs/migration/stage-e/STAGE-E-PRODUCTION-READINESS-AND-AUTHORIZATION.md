# STAGE E — Production Readiness and Authorization

Stage E, 2026-12-06. **This is not a production-ready declaration.**

## Nothing in Stage E has been applied to hosted Supabase.
Owner authorization is required for each of:
1. Capture hosted baseline of function bodies to be replaced (DEC-M1) and write rollback scripts.
2. Apply, one at a time and never via blanket `db push`: ledger foundation (100000), controls (110000), subscription (120000), service-job refunds (130000), report download (140000), identity workflow (150000) — only after a hosted-schema dry run on a branch/replica.
3. Gate 1b grant for `kayad_activate_dealer_subscription_atomic`; revoke PUBLIC execute on `kayad_transition_purchase_outcome_atomic`.
4. Stage 5B owner governance and chat outbox application; first-owner seeding.
5. Backend changes (suspended-status enforcement, session revocation) once the user's uncommitted `auth.js` work is resolved.

## Blocking gaps
Escrow, dispute, payout, settlement, wallet and inspection payment functions are unremediated and unprotected by the pause guard; the legacy and new ledgers coexist; no reconciliation job; no backend/browser tests run; no full replay of the current migration chain.

## External
Payment-provider callback behaviour, M-Pesa credentials/approvals and any live provider activation: NOT in scope, F category.
