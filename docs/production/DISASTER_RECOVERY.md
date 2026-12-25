# KAYARD Disaster Recovery

Source of truth for recovery targets and procedures. Each scenario has a detailed runbook under `runbooks/`; this page is the index and the decision summary. Written 2026-11-15 from the existing runbooks and backup scripts (the earlier copy was not in the supplied archive). The recovery targets below are copied from those runbooks; nothing here has been rehearsed against production.

## Recovery targets

| Scenario | Severity | RTO | RPO | Runbook |
|---|---|---|---|---|
| Database failure / data loss | Critical | 1 hour | 15 minutes | `runbooks/database-failure.md` |
| Bad deployment | Critical | 15 minutes | 0 | `runbooks/deployment-rollback.md` |
| Cache failure | Medium | 5 minutes | 0 | `runbooks/cache-failure.md` |
| Third-party outage (M-Pesa, Cloudinary, Brevo, Twilio, Sentry) | Variable | Variable (M-Pesa: 2 hours) | n/a | `runbooks/third-party-outage.md` |

## Backups and local recovery (25 December 2026)
- Use Node 22+ and the Supabase CLI in the KAYARD repository: `node scripts/recovery/create-backup.mjs --linked` (checks the KAYARD production project ref), or `--db-url-env` (checks the privately supplied KAYARD database URL). The original Windows and shell wrappers invoke this same implementation. The export writes `roles.sql`, `schema.sql`, `data.sql` and a SHA-256 manifest outside the repository. No old backup is automatically deleted.
- The export is a logical backup assembled from three separate dumps, not a guaranteed single point-in-time snapshot of an active database. Confirm coverage and arrange a consistent recovery point; independent storage/Cloudinary assets, credentials, provider-managed runtime settings, secrets and offsite encrypted copies are separate recovery requirements.
- `node scripts/verify-backup-artifact.mjs BACKUP_DIRECTORY` verifies SHA-256 and COPY format (including the owner's existing PowerShell CHECKSUMS.csv). A format check does not prove restorability.
- Production on PostgreSQL 17 has newer managed Auth/Storage objects than the local Supabase CLI image. The source catalog is captured privately using `scripts/recovery/capture-managed-catalog.sql`; no hosted metadata is committed. Capture the source catalog near the backup time; review changes if the source was upgraded since the backup. The rehearsal adds source-backed missing columns/tables/constraints/indexes to an **offline disposable clone only**; unknown or incompatible structures fail before data import. This is not a Supabase runtime upgrade or a production migration.
- For the existing recovery workspace, use a fresh PostgreSQL 17 `supabase_db_KAYARD-RESTORE-TEST-YYYYMMDD` container. Verify it is disconnected from every Docker network (`docker exec CONTAINER ls /sys/class/net` must list only `lo`). Never link this workspace or start application/API services on restored data. Capture the catalog from the linked source repository with the read-only CLI helper (which refuses older CLIs without the read-only flag):
  ```powershell
  node scripts/recovery/capture-managed-catalog.mjs --backup "$env:USERPROFILE\KAYARD-PRODUCTION-BACKUP-20261225-060606" --linked-repo "$env:USERPROFILE\Desktop\KAYARD-KE"
  ```
  If the CLI lacks read-only queries, execute the supplied SELECT in the Supabase SQL Editor and save the single managed_catalog JSON object (not an enclosing query row) as `managed-catalog.json` beside the backup. Then run:
  ```powershell
  node scripts/recovery/rehearse-backup.mjs --backup "$env:USERPROFILE\KAYARD-PRODUCTION-BACKUP-20261225-060606" --container supabase_db_KAYARD-RESTORE-TEST-20261225
  ```
  The tool checks the exact container identity, image, network isolation, PG version, empty application tables, and original SHA-256 hashes. It plans missing managed definitions, checks every COPY target, loads all rows in a single transaction with foreign-key triggers temporarily disabled, restores normal trigger behavior, checks exact per-table row counts and validates foreign keys, including circular relationships. Existing enum label additions may be committed separately on the **isolated clone only** before data import because PostgreSQL requires that commit. Never reconnect a clone of production data. Failed imports roll back the SQL transaction and keep the original dumps untouched; a private log remains beside the originals. Do not upload the log or dumps: SQL errors can contain customer data.
- The actual owner-held backup must pass this rehearsal before it can be relied on. PostgreSQL data restoration alone does not prove managed Auth/Storage policy/function parity, external media recovery or application compatibility. Independently confirm these, rehearse the reviewed forward-only migration set, and verify actual deployment revisions.
- The 15-minute RPO depends on the hosted project's recovery settings, which must be confirmed separately. Do not claim PITR or a restorable backup based on this export alone.

## Decision summary
1. Confirm the scope: database, application deploy, cache, or a third party. Use the status pages and Sentry first.
2. Deploy problem: roll back using `runbooks/deployment-rollback.md`. Set `BACKEND_URL` and `FRONTEND_URL` for the health checks.
3. Database problem: follow `runbooks/database-failure.md`. Restore into a new project first and verify before switching traffic.
4. Provider outage: enable maintenance or fallback behaviour for that feature only (payments, images, email, SMS). Transactional email runs on Brevo.
5. Record the incident and its timeline, then review the runbook that was used.

## Owner responsibilities
- Applying migrations, restoring data and switching production traffic are owner-run actions and are never automated from this repository.
- Review these runbooks quarterly (the `last-reviewed` field in each runbook's header).
