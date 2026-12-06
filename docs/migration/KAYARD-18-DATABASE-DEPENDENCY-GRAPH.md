# KAYARD-18 — Database dependency graph (Stage D7)
Method: edges are taken from PostgreSQL catalogs (`pg_constraint`, `pg_trigger`, `pg_depend` for policies and view rewrites) — not from names. Function-to-function and function-to-table edges inside PL/pgSQL bodies are NOT in `pg_depend`; they come from a body text scan and are marked STATIC-SCAN (may over/under-report dynamic SQL). Machine-readable edge files are in `dependency/`.

| Edge set | Local replay (250 tables) | Hosted (227 tables) |
|---|---|---|
| Foreign keys | 407 (`KAYARD-18-dep_fk_edges.csv`) | 308 |
| Non-internal triggers → function | 85 (`dep_trigger_function_edges.csv`) | 53 |
| Policy → function (pg_depend) | 59 (`dep_policy_function_edges.csv`) | 30 |
| View → table | 2 views → `dealers` (`dep_view_table_edges.csv`) | 0 views |
| Function → function (STATIC-SCAN) | 124 (`dep_function_function_edges.csv`) | not exported |
| Self-referencing FKs | 7 | 7 |
| Dangling triggers (function missing) | 0 | 0 |
Views referencing missing tables: none (hosted has no views; local replay views `dealer_business_name_conflicts`, `dealers_missing_business_name` depend on `dealers`, which exists on both).

## Findings
1. **FK cycle:** `inspection_bookings` ↔ `vehicle_inspections` (bookings.vehicle_inspection_id → vehicle_inspections; the reverse FK closes the loop). Circularity is tolerated because both columns are nullable/`ON DELETE SET NULL`; any bulk load or baseline capture must create tables first and add these FKs afterwards.
2. **Policies depending on functions:** hosted 30 edges, all `is_admin()`; local 60 edges including `kayad_policy_*` and `kayad_psap_provider_ids`. Renaming/removing `is_admin` would break 26 hosted and 47 local policies; changing its EXECUTE ACL changes behaviour (KAYARD-16 P1).
3. **Money functions depend on `kayad_post_ledger_entry_atomic`** (called by refund, settlement-paid, dealer payout, report download) and on `ledger_accounts` seed codes (1000, 4000, 5100 on hosted; 1200 etc. only locally). Removing/renaming that function or those account codes breaks all refund/payout paths.
4. **Hosted-only chain:** `kayad_apply_dealer_verification_atomic` → `kayad_admin_authorize_capability` → `admin_control_registry`/`users`; `kayad_admin_execute_escrow_action` → `kayad_transition_escrow_atomic`; `kayad_admin_resolve_inspection_dispute_atomic` → `kayad_process_inspection_refund_atomic`. None has a local migration source.
5. **Security guard triggers (hosted):** `audit_logs` → `kayad_audit_logs_append_only`; `ledger_entries` → `kayad_ledger_entries_immutable`; `inspection_reports` → `kayad_inspection_report_immutability_guard`.
6. **Trigger functions shared by many tables:** `governance_touch_updated_at` (10), `update_updated_at` (8), `update_updated_at_snake` (7) — hash-identical bodies; consolidation possible but not necessary.
7. **Migration order:** the 228 local files replay in filename order without error (twice, deterministic). Hosted history ends 20260922 (135 rows), yet 71+8 functions already match later local files, i.e. many later changes were applied out-of-band; ordering cannot be inferred from history rows (KAYARD-04/04b).
Not done: column/index/constraint-level graph beyond FKs; hosted function→table graph; per-migration object ownership graph.
