> **Evidence rule.** Everything marked LOCAL was executed in a sandbox on a fresh PostgreSQL 16 replay. Everything marked HOSTED is **BLOCKED / UNKNOWN**: the sandbox cannot reach Supabase (DNS fails; the HTTPS proxy returns 403 for the project host), so the hosted database was **not inspected** and nothing below claims otherwise.

# Backfill and repair plan (nothing executed)
- Governance backfills (`20261209110000`, `20261211100000`) change data: before applying on hosted, run their dry-run notices on a copy/branch and review the counts, then approve.
- Unverified accounts already present on hosted: the first sweep after the new migration is applied will remove those older than the TTL with no activity. To review first, call `GET /api/admin/unverified-accounts` (read-only list, shows who would go) before enabling the job; the job can be disabled with `UNVERIFIED_ACCOUNT_CLEANUP_ENABLED=false`.
- No bulk status change, anonymisation or permanent deletion is proposed beyond that.
