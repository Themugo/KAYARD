> **Evidence rule.** Everything marked LOCAL was executed in a sandbox on a fresh PostgreSQL 16 replay. Everything marked HOSTED is **BLOCKED / UNKNOWN**: the sandbox cannot reach Supabase (DNS fails; the HTTPS proxy returns 403 for the project host), so the hosted database was **not inspected** and nothing below claims otherwise.

# Master database audit
- LOCAL: 250 historical migrations + 1 new (`20261214100000`) = 251 files, unique versions, no duplicate bodies (hygiene gate PASS).
- LOCAL: full replay of the first 250 on a fresh PG16 with `ci/db-journeys/bootstrap.sql`: 0 failures. The new migration applies and re-applies cleanly.
- LOCAL: `supabase/preflight/20261211_kayard_database_contract.sql` returns 16/16 true on the replay.
- LOCAL: the ten listing and governance migrations re-apply idempotently (safe to re-run).
- HOSTED: UNKNOWN. `docs/launch/HOSTED-MIGRATION-LEDGER-20261207.md` already recorded the hosted state as never read. An earlier audit found the featured-campaign tables missing on hosted.
- To close the gap the owner runs two read-only scripts (see SUPABASE-CONNECTION-AND-ACCESS-REPORT.md) and sends the output back.
