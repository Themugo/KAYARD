# Auction release: restored database reconciliation

**Local rehearsal only.** The initial backup restore and prerequisite probe do not certify a live release. The probe reported 74 absent items on the restored pre-release database. Do not run the reconciliation SQL on the hosted project, replay historical migrations blindly, or change payment/auction switches.

## Run the isolated test

Use the existing offline recovery container and the reviewed release branch. Run in Windows Command Prompt:

```cmd
cd /d C:\Users\hp\Desktop\KAYARD-KE
set "CONTAINER=supabase_db_KAYARD-RESTORE-TEST-20261225"
docker exec %CONTAINER% ls /sys/class/net
node scripts\recovery\rehearse-auction-reconciliation.mjs --container "%CONTAINER%"
```

The expected interface is only `lo`. The runner validates the container and creates a distinct, newly named database from the restored `postgres` template. It applies the single-transaction, source-derived rehearsal SQL only in that clone, compares the original column values and row counts in all existing public tables, verifies existing ledger and notification control seeds, and reruns the 160-item prerequisite probe. The original backup files and restored data are not altered. The runner temporarily disables source database connections, terminates only the recognized idle local pg_cron scheduler and pg_net worker, and restores the original connection flag in a finally block. Unexpected or active sessions stop the operation without terminating them. Keep both copies private and offline; the log can contain sensitive SQL errors. Share only the terminal status and sanitized errors.

## Scope

- Restore the missing auction registration, settlement, custody, wallet and related tables from the repository's clean PostgreSQL 17 migration chain (21 relations including a dependency not covered by the initial presence probe), with their constraints and RLS.
- Add missing auction outcome fields and repository-defined auction routines. Any unexpected existing table/column, historical auction/payment obligations or divergent non-release routine is a stop condition, not permission to overwrite existing work.
- Apply the reviewed release contracts for auction duration, dealer-manual collection and unique immutable vehicle payment references. The reference backfill uses an additive column default without firing listing UPDATE triggers. Sequence permissions are restricted to the creating role / security-definer trigger.
- Leave the existing administrator-controlled dealer commercial setting and auction activation unchanged. Do not activate paid plans, automated payment or custody services. Preserve all existing seed values; only missing required seed rows may be added.

The local SQL candidate was derived from a synthetic clean migration-chain database, not a hosted schema/data export. It has hard guards against use as a normal migration; it is not copied into the migration directory. A successful local rehearsal is evidence for reviewing a separate, targeted production migration (fresh backup, schema and privileges parity review, deployment coordination, owner authorization, application smoke checks). A presence probe cannot certify all RPC contracts, storage, external provider operations, or live auction acceptance.

If it stops, leave the original restore and the failed clone intact and inspect the private log. Never disable permissions/constraints or reconnect the container as a workaround.

## If the connection flag could not be restored

Only if the runner reports this specific error (or was interrupted during the cloning step), first verify the recovery container still has only the `lo` interface. In that exact disconnected local container, run the following command, then confirm its output is `t`. Do not run it on a hosted database.

```cmd
docker exec %CONTAINER% ls /sys/class/net
docker exec %CONTAINER% psql -X -w -U supabase_admin -d template1 -v ON_ERROR_STOP=1 -c "ALTER DATABASE postgres WITH ALLOW_CONNECTIONS true;" -c "SELECT datallowconn FROM pg_database WHERE datname='postgres';"
```
