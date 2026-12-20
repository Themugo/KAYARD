# 05 — Hosted migration reconciliation (READ-ONLY)

**Evidence class:** hosted catalogue, read-only (`list_migrations` and `SELECT` probes only). Nothing was applied, written, or changed on the hosted project `KAYARD KE` (Postgres 17, eu-central-1).

## Findings
* Hosted ledger holds **134** recorded migrations; the repository holds **221** files (219 at R12 + 2 added in R13).
* The ledger is **not a reliable name match**: hosted versions use the recording timestamp and, for later entries, a descriptive name without the repo's date prefix (`phase22_…`, `p0a_…`, `remote_schema_effect_capture_20260922`). ~39 hosted names have no same-named repo file. They are effect-capture / consolidation entries; the repo has equivalent content under other file names. A filename diff therefore **over-reports** pending work (106 by name) and cannot be used as the plan.
* **Schema probes show the ledger and the real schema disagree both ways.** Present on hosted although their repo migration is not in the ledger by name: `communication_deliveries.idempotency_key`, the `dead_letter` status check, `webhook_events.dedupe_key`, retry columns, `payments.processed`, a unique `checkout_request_id` index, a `payment.receipt_issued` control row. Absent on hosted: `auction_security_holds`, `auction_platform_fees`, `dealer_balance_payment_methods`, `dealer_public_storefronts`, `dealer_reinstatement_requests`, `kayard_auction_request_refund_atomic`, `kayard_dealer_mark_hold_refunded_atomic`, `kayard_reconciliation_issue_rows`, `auction_security_holds.custody`.
* Consequence: the hosted database is **at the 2026-09-22 level plus some out-of-ledger objects**. Everything after that (commitment holds, refunds, success fees, storefront, reinstatement, balance methods, R13 receipt control) is genuinely not applied.

## Categorisation of the 106 repo migrations not matched by name (keyword-based first pass)
| Category | Count |
|---|---|
| non-financial / other | 52 |
| auction | 16 |
| security | 14 |
| payment / financial | 10 |
| dealer | 10 |
| communications | 4 |

Per-file categorisation is in `11-CHANGE-LEDGER.md` appendix B (by-name pending list). It is a diff of file names, not an apply list.

## Execution plan (owner-run, NOT executed)
1. **Do not replay the chain.** Take a hosted backup/branch first.
2. Restore a copy (Supabase branch or `pg_restore`) and run, in order, only migrations whose **effects are absent** (probe each: object exists? → mark as applied in the ledger with `supabase migration repair`, do not re-run).
3. Apply in dependency groups, each in its own transaction, verifying with SELECT probes after each: (a) security/RLS hardening, (b) payment/financial, (c) dealer, (d) auction (`20261007180000` holds → `20261104120000` custody → `20261129100000` flow completion), (e) communications (`20261129120000` receipt control), (f) `20261129130000` balance methods.
4. `NOTIFY pgrst, 'reload schema'` after any function-signature change.
5. Re-run the post-apply probes in `06-…`.

**Status of "are pending migrations fully reconciled?": NO.** The matrix is read-only evidence and a plan; per-migration effect verification for ~100 files is NOT DONE and needs the restored copy.
