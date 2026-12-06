# KAYARD D5 — Escrow, Refund and Dispute Architecture
## Escrow state machine
`created → pending_funding → funded → (release_requested) → released | refund_pending → refunded | disputed → resolved(release|refund|split)`. Transitions are a table (from, to, allowed_actor_kinds); anything else raises `ESCROW_INVALID_TRANSITION`. Repeated release/refund on a terminal state returns the existing result idempotently (same idempotency key) or raises `ESCROW_ALREADY_FINAL` (different key). Partial release is a row in `escrow_movements(escrow_id, kind, amount_minor, ledger_txn_id)` with a CHECK that the sum of movements ≤ funded amount, enforced under the escrow row lock.

## Corrections to `kayad_verify_escrow_funding_atomic` (DEF-01 [S + disposable])
1. Use column `"updatedAt"` (hosted) — resolve schema naming once through the migration plan, not by function workaround.
2. Actor: authenticated buyer on the escrow or a named system service identity; role derived from the escrow row.
3. Unique `(provider, funding_reference)`; duplicate with same escrow returns idempotent result; different escrow raises.
4. State must be `pending_funding`; amount must equal verified payment amount.
5. Post DR 1000 / CR 2000 in the same transaction (and 1100 mirror only if the owner adopts a two-sided custody model — DEC-F1).
6. Pause guard PAYMENT_IN.
## Corrections to `kayad_transition_escrow_atomic` (DEF-02)
Reject NULL actor; derive role from escrow; commission computed in integer minor units with the approved rounding rule; ledger posting on every money-moving transition (release: DR 2000, CR seller payable + CR 4000; refund: DR 2000, CR 2100 then provider payout confirms CR 1000/DR 2100); partial release; pause class PAYOUT_OUT for release and REFUND for refund. D2 evidence: NULL actor with role buyer/seller bypass was confirmed [R]; rounding inconsistency (whole KES vs 2dp) [S].
## Refund lifecycle (applies to escrow, inspection, service-job, auction hold refunds)
`refund_requests(id, source_table, source_id, amount_minor, status, ledger_txn_id, provider_ref, failure_reason)` with statuses:
requested → approved (authorised actor/dual approval for amounts above limit) → initiated (provider call recorded; DR 2000 CR 2100) → completed (provider confirmation; DR 2100 CR 1000) | failed (return to approved; no ledger effect beyond reservation release) → reversed (new reversing txn).
Business records (`escrows`, `service_jobs`, `inspection_bookings`) may only enter `refunded` when a refund row is `completed` and carries a `ledger_txn_id`. Cumulative refunds ≤ amount paid, enforced under lock. This removes DEF-D3-08 and D4 F2 by construction.
## Disputes (`kayad_resolve_dispute_atomic`, DEF-03)
- Resolver must be an active admin resolved server-side from `users`; the function does not accept a caller-asserted role.
- One resolution per dispute (UNIQUE on dispute_id in resolutions), idempotent replay.
- Outcome = rows `dispute_allocations(dispute_id, party, amount_minor)` summing to the escrow balance; each allocation executes through the same release/refund primitives (never a private posting path). 2dp rounding replaced by minor units.
- Audit record per resolution with evidence references.
- Service-job disputes: `uphold_customer` creates a refund_request (approved), not status `refunded`.
Status: specifications only. Tests for these corrections: NOT RUN (nothing implemented in D5).
