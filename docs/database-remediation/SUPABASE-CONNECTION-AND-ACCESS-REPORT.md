> **Evidence rule.** Everything marked LOCAL was executed in a sandbox on a fresh PostgreSQL 16 replay. Everything marked HOSTED is **BLOCKED / UNKNOWN**: the sandbox cannot reach Supabase (DNS fails; the HTTPS proxy returns 403 for the project host), so the hosted database was **not inspected** and nothing below claims otherwise.

# Supabase connection and access report
Project "KAYARD KE", ref `ubvgixwhfybbyjuvxboj`, Central EU (Frankfurt).

## What was tried (sandbox)
DNS for the session pooler failed; TCP unreachable; HTTPS to the project host returned proxy 403. No credentials were used, requested, printed or stored. No other route was attempted (the egress allowlist is not to be bypassed). **Status: BLOCKED.**

## How the owner can verify from Windows (no secrets in chat)
1. Use the **Session Pooler** (IPv4): host `aws-0-eu-central-1.pooler.supabase.com`, port `5432`, db `postgres`, user `postgres.ubvgixwhfybbyjuvxboj`, `sslmode=require`. The direct `db.<ref>.supabase.co` host is IPv6-only and fails on many home networks.
2. If the password has special characters, URL-encode them in the connection string (`@`→`%40`, `#`→`%23`, `/`→`%2F`).
3. Test: `psql "postgresql://postgres.ubvgixwhfybbyjuvxboj:<PASSWORD>@aws-0-eu-central-1.pooler.supabase.com:5432/postgres?sslmode=require" -c "select now()"`.
4. Easier: paste the SQL below into **Supabase Dashboard → SQL Editor** (no connection string needed). Do not reset the database password unless a login error proves it is wrong.

## Read-only scripts to run in the SQL editor
- `supabase/preflight/20261211_kayard_database_contract.sql` (16 checks; all must be `true`)
- `supabase/preflight/HOSTED_MIGRATION_RECONCILIATION_READONLY.sql` (per-migration objects expected/found/missing). Heuristic evidence only; it never marks anything applied.
Both only SELECT. Send back the result grids (they contain no secrets).
