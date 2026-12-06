# KAYARD Stage D8 — views, sequences, types, extensions, publications, jobs
Hosted read-only vs local replay.
| Object class | Hosted | Local replay | Classification |
|---|---|---|---|
| Views / materialized views (public) | 0 | 2 (`dealer_business_name_conflicts`, `dealers_missing_business_name`, both over `dealers`) | MISSING_FROM_HOSTED — optional diagnostic views from a registration-audit migration; additive |
| Sequences (public) | 0 | 1 | MISSING_FROM_HOSTED — belongs to an unapplied local feature (identify owner table before proposing) |
| Enums / domains (public) | 0 | 0 | none |
| Extensions | pg_stat_statements 1.11, pgcrypto 1.3, plpgsql 1.0, supabase_vault 0.3.1, uuid-ossp 1.1 | pgcrypto 1.3, plpgsql 1.0, uuid-ossp 1.1 | EXPECTED_DIFFERENCE (pg_stat_statements, supabase_vault are platform-provided) |
| Publications | `supabase_realtime` with 5 tables | `supabase_realtime` with 5 tables (shim) | counts equal; membership NOT compared table by table |
| pg_cron / scheduled jobs | extension not installed | not installed | none; scheduled work runs in the backend |
| Event trigger | `ensure_rls` → `rls_auto_enable` (platform) | recreated by shim | EXPECTED_DIFFERENCE |
Tables: hosted 227 vs local 250 (22 hosted-only, 45 local-only name-level; KAYARD-03). Column/constraint/index/policy-level matrices for the 56 structurally different tables are NOT yet produced (hash-level evidence only; see `rehearsal/inventory`).
