# 09 — Migration rehearsal and approval plan

## Rehearsal status: **BLOCKED**
A rehearsal needs a restored copy of the hosted database (or a Supabase branch of the project). This session has read-only SQL access to the live project only and no ability to create a branch, restore a backup or dump data. An empty-database run is **not** accepted as a rehearsal (prompt §8.5). What was run: the full 221-file chain from empty on PostgreSQL 16 — proves internal consistency only.

## Safest way to get a rehearsal (owner)
Option A (Supabase branch): Dashboard → Branches → create a branch of `KAYARD KE` (copies schema; data copy depends on plan). Free plan may not allow it.
Option B (restore): Dashboard → Database → Backups → download the latest backup, restore it into a **new scratch Supabase project** (free tier project #2) or a local Postgres 17, then give me the connection to a loopback restore only (never the production URL).
Option C (schema-only rehearsal): `pg_dump --schema-only` of hosted → load into local PG17 → run the sequence. Proves DDL, not data-dependent steps (backfills).

## Proposed sequence (hosted is at the 2026-09-22 level; apply in dependency groups — never replay the whole chain)
Derived from 08: the repo files that create the **absent** objects. Each group is one transaction where possible; verify with the listed probe before the next.
| Group | Contents (by repo file family) | Probe after |
|---|---|---|
| G0 | Backup (PITR/dump) + `SELECT count(*)` of payments, bids, escrows, ledger_entries, users, cars saved | row counts recorded |
| G1 security/RLS/hardening not yet present (`20260908…`–`20260920…` unmatched names: workforce, governance, communications_support, runtime/search_path/execute-privilege hardening) | linter advisors clean of new ERRORs; `has_function_privilege` probes |
| G2 core schema deltas: `cars.creation_idempotency_key/request_hash`, `listing_number`, personal/dealer listing lifecycle, `dealers.logo_url/banner_url`, `platform_config.hero_*/navigation`, `support_tickets.row_version` | `information_schema.columns` probe from `08` returns 0 missing |
| G3 payments/financial: `auction_outcomes` new columns, escrow dispute columns (**manual review: names**), wallet tables, withdrawals RPCs | ledger invariants query: sum of debits = credits unchanged |
| G4 auction: `auction_registrations`, `auction_registration_events`, `auction_security_holds` (+ `custody`, refund columns), `auction_platform_fees`, RPCs `kayard_settle_auction_*`, `kayard_default_auction_winner_atomic`, `kayard_reaward_*`, `kayard_reconcile_auction_security_holds_atomic`, `kayard_start_scheduled_auction_atomic`, `kayard_auction_request_refund_atomic`, `kayard_dealer_mark_hold_refunded_atomic`, engagement tables/RPCs, `20261129100000_auction_flow_completion.sql` | existence probes in 08 return 0 missing; `NOTIFY pgrst, 'reload schema'` |
| G5 dealer: teams employment, suspension requests, reinstatement, storefront, temporary grants | probes |
| G6 communications: chat outbox/idempotency tables; `20261129120000_payment_receipt_email_control.sql` | `select * from communication_event_controls where event_type='payment.receipt_issued'` shows email enabled |
| G7 `20261129130000_dealer_balance_payment_methods.sql` | table exists, RLS on |
| G8 site design / CMS tables | probes |
Exact filenames per group are produced from the repo list in `15-CHANGE-LEDGER.md` appendix B when the restored copy exists, because each file must first be checked against the copy (effect already present → record in ledger with `supabase migration repair --status applied`, do not re-run).

## Per-migration safety review — NOT DONE
Lock risk, data effects and backfills per file require reading ~106 SQL files against the copy's row counts. Prefer doing it in one focused pass with the copy attached.

## Approval gates (owner signs, in order)
1. Backup taken and restore tested. 2. Rehearsal output reviewed. 3. Financial groups (G3, G4) reviewed separately. 4. Apply window chosen (low traffic). 5. Post-apply smoke (see 12).
**Claude will not apply any migration to production.**
