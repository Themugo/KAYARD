# KAYARD D5 — Emergency Financial Controls
## Current state
- DB flags `payments_paused`, `payouts_paused` live in `admin_control_state`, set by `kayad_admin_set_control_state`; no hosted money function reads them [R: D4 P2b-P2f, P3].
- A separate backend mechanism (system_settings maintenance scopes enforced by `maintenanceEnforcement.js`) guards routes only [S]. It does not protect scripts, workers, callbacks reaching the database, or any caller of the RPCs.
- Other kill switches not found in this review: [U] (search for further flags in the hosted-only admin registry was limited to the preserved definitions).

## Design
**Single guard**: `kayad_fin_assert_open(p_op_class text, p_emergency boolean default false)` called at step 4 of every money function. It reads the control row with `FOR SHARE`. The setter (`kayad_admin_set_control_state`) takes `FOR UPDATE` on the same row. Effect: a pause becomes effective for every transaction that begins its guard after the setter commits; transactions that already hold the share lock complete first. No transaction can pass the guard "half-paused", and there is no window where a pause is acknowledged but later work still proceeds. (Concurrency test specified; NOT RUN.)

Operation classes: PAYMENT_IN, PAYOUT_OUT, REFUND, REVERSAL, INTERNAL_RECLASS, CALLBACK_RECORD.

| Action | payments_paused | payouts_paused |
|---|---|---|
| Escrow funding, bid/purchase payment initiation, inspection payment, report download purchase, subscription charge/renewal | BLOCK | allow |
| Dealer payout, wallet withdrawal, provider settlement, escrow release to seller | allow* | BLOCK |
| Escrow release (seller proceeds) | BLOCK new completions, because it finalises a sale | BLOCK (money leaves) |
| Refund to buyer (money out of custody) | ALLOW only as emergency with `p_emergency=true` and dual approval | ALLOW under same rule (refund returns customer money; see DEC-S2) |
| Reversal of an already-posted transaction | ALLOW with approval | ALLOW with approval |
| Provider callback: store raw event | ALWAYS ALLOW | ALWAYS ALLOW |
| Provider callback: apply to state/ledger | HOLD in queue while pause active (money already moved at provider; dropping would lose it) | allow for inbound |
| Auction settlement | BLOCK | allow |
| Admin adjustment | BLOCK unless emergency-flagged with dual approval | same |
*Blocking payouts at payments pause is a decision (DEC-S3); the table shows the minimal recommendation.

## Who and how
- Activate: any active superadmin or the owner role (speed matters). Deactivate: requires a different superadmin to approve (separation of duties) — recommended. Admins (non-super) may not change financial controls [D4 matrix].
- Every change writes an audit event (actor, old/new, reason, timestamp, request id) and an operator notification.
- In-flight transactions: those already past the guard finish; new ones refuse with a stable error code `FIN_PAUSED` and no side effects. Pending provider intents are not cancelled; their callbacks are stored and held.
- Verification by administrators: `kayad_fin_control_selftest()` (read-only) attempts each guarded operation class inside a rolled-back savepoint with synthetic fixtures and returns BLOCKED/ALLOWED per class; plus a dashboard counter of FIN_PAUSED refusals. Certification must show BLOCKED for every row marked BLOCK above.

## Control matrix
See `KAYARD-D4-FINANCIAL-PAUSE-CONTROL-MATRIX.csv` (current state) and `KAYARD-D5-FINANCIAL-FUNCTION-REMEDIATION-MATRIX.csv` (column `pause_control_class`, target state).
Status: DESIGN ONLY. Concurrent pause tests: NOT RUN.
