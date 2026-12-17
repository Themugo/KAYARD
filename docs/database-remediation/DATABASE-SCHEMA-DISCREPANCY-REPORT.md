> **Evidence rule.** Everything marked LOCAL was executed in a sandbox on a fresh PostgreSQL 16 replay. Everything marked HOSTED is **BLOCKED / UNKNOWN**: the sandbox cannot reach Supabase (DNS fails; the HTTPS proxy returns 403 for the project host), so the hosted database was **not inspected** and nothing below claims otherwise.

# Schema discrepancy report
Hosted vs local cannot be diffed from here. Known/likely discrepancies:
- Production listing save returns Postgres `42703` (undefined column): at least one column used by the create path is absent on hosted. Candidates: `cars.creation_idempotency_key`, `cars.creation_request_hash`, `cars.listing_number`, `cars.sold_at`, `users.access_state`, `users.deletion_state`.
- Featured-campaign tables were missing on hosted in an earlier audit.
Exact answer comes from either the Render log line `CREATE ERROR` (it contains the column name) or `GET /api/admin/listing-readiness` after this build is deployed (names the column and the migration file).
