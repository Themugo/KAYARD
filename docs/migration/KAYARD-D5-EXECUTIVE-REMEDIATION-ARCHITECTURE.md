# KAYARD D5 — Executive Remediation Architecture
Status: ARCHITECTURE AND SPECIFICATION. No implementation, no hosted change, no certification. Evidence tags: [R] reproduced, [S] source, [M] metadata, [I] inference, [U] unverified, [C] corrected and retested (none in D5 except OW15 reclassification by inspection).
## Position
Hosted production holds essentially no financial data (0 ledger entries, escrows, payments, purchase outcomes) [M]. That is the window to fix architecture before data exists. The central problem is not any one function: business statuses can say "paid/refunded/released" with no matching money record, controls are not enforced where money moves, and the hosted schema and the repo disagree (52 function names called by backend code are absent on hosted [M, caller matrix]).
## Critical defects and proposed corrections
| # | Defect (class) | Correction (spec) |
|---|---|---|
| 1 | Admin can suspend/ban superadmin and peer admins; no session revocation in executor [R/S] | Authority matrix, target-rank rule, last-superadmin guard, `kayad_identity_set_status` with revocation |
| 2 | Pause flags unenforced in all money functions [R] | `kayad_fin_assert_open` guard with row-lock semantics |
| 3 | Report download books cash without payment [R] | Verified payment required; ledger only on apply |
| 4 | Service-job dispute marks refunded, no money [R] | Refund lifecycle; refunded only with completed refund + ledger txn |
| 5 | Subscription activation always fails; no ledger; replay cancels active sub [R] | Idempotent-by-payment function, ledger 4100, never cancel on replay |
| 6 | Bid settlement credits missing 1100 / negative if asset [R] | Posting table redesign + chart decision |
| 7 | Inspection payment repricing, cancelled booking paid [R] | Verified provider amount; status check |
| 8 | Escrow funding cannot succeed (updated_at), no actor check, no ledger [S + disposable] | Rewrite per escrow doc |
| 9 | Escrow release/refund post nothing; NULL actor bypass; rounding [S + R for NULL actor] | State machine + minor units + ledger |
| 10 | Four functions PUBLIC-executable; seven service_role-denied [M/R] | Gate 1 now-ish; Gate 1b after fix 5 |
| 11 | Owner governance, chat outbox, 44+ functions missing on hosted [M] | Stage 5B plan, chat plan, domain batches |
## Canonical financial and ledger recommendation
Transaction-header + balanced lines, bigint minor units, KES-only, idempotency keys, deferred balance constraint, refund lifecycle, durable provider-event inbox, central pause guard. Chart: **do not adopt all fifteen accounts.** Evidence supports six unconditional accounts (1000, 2000, 2100, 4000, 4100, 5100) plus four conditional on owner decisions: 1100 (DEC-F1), 1200 (DEC-F4), 4400/4410 (auction rules, DEC-B6), and a new 2300 to resolve the account 5000 clash (DEC-F2). 2200, 3000, 4200, 4300 have no consumer in either codebase and are deferred. See the chart CSV for per-account evidence.
## Migration dependency order
0 baseline capture → 1 Gate 1 → 2 chat outbox → 3 Stage 5B M1→M2→M3 → 4 admin/identity fixes → 5 ledger foundation → 6 chart additions → 7 money functions one by one → 8 Gate 1b → 9 remaining missing functions in batches → 10 reconciliation/monitoring. Details and rollback in the dependency plan.
## Decisions awaiting the owner
See the register (30 items). Highest leverage: DEC-F1/F2 (chart), DEC-S1 (authority matrix), DEC-B7 (report model), DEC-P1..P4 (production authorisations).
## Can be implemented locally in Stage E (with authorisation)
Ledger foundation and guard on a disposable/local database; rewritten money functions with tests; admin/identity fixes; Stage 5B retest as separate statements; chat worker end-to-end test; repo test-tree migration of the D4 fixtures; full ACL/search_path audit query; caller-matrix line-by-line contract extraction.
## Requires separate production authorisation
Every hosted change: Gate 1, Gate 1b, chat outbox, Stage 5B, baseline capture, chart additions, any function replacement, any grant, domain actions.
## Honest gaps in D5 (PARTIAL / NOT RUN)
Caller matrix has file, line and source excerpt for 926 occurrences, but per-caller argument shape, error handling, retry behaviour and DB privilege were not extracted line by line (PARTIAL). SECURITY DEFINER search_path audit across all functions, RLS re-audit, and suspended-status enforcement in middleware not done [U]. No new financial test was executed. The D3/D4 evidence reports were consulted for these specifics, not fully re-read end to end.
