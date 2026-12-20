> **Evidence rule.** Everything marked LOCAL was executed in a sandbox on a fresh PostgreSQL 16 replay. Everything marked HOSTED is **BLOCKED / UNKNOWN**: the sandbox cannot reach Supabase (DNS fails; the HTTPS proxy returns 403 for the project host), so the hosted database was **not inspected** and nothing below claims otherwise.

# Backend and server error audit
- Listing create: every database error class now maps to a specific status (`GOV_*` 4xx, `23514` 400, `42501` 403, schema drift 503) and every failure carries a `reference` the dealer can quote; unmapped errors log `CREATE ERROR` with the reference.
- Frontend upload timeout 180 s, multipart header fixed, reference shown to the user.
- Unverified-account sweep: a missing function logs a warning and does not crash the server (`kayard_purge_expired_unverified_accounts` absent until the migration is applied).
- LOCAL results: backend jest suites by directory pass (see FULL-VERIFICATION-AND-REGRESSION-REPORT.md). `integration` and `journeys` suites need a live database and were NOT run.
