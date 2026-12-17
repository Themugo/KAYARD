# Hosted apply runbook: `20261214100000_unverified_account_lifecycle`
Only this migration is new. The listing/governance chain is recorded as already reconciled on hosted (see KAYARD-PRODUCTION-IDENTITY-AND-DATABASE-RECONCILIATION-20261211.md); confirm with step 1 rather than assume.
It is additive (2 nullable columns + 5 service_role-only functions). It deletes and changes nothing by itself.

## Step 1: backup + read-only confirmation (SQL editor, project ubvgixwhfybbyjuvxboj)
1. Dashboard → Database → Backups: confirm a recent backup / PITR is on.
2. Run `supabase/preflight/20261211_kayard_database_contract.sql` (all 16 must be true) and `HOSTED_MIGRATION_RECONCILIATION_READONLY.sql`. Stop and send me the grids if anything is false or the 20261214100000 row is not "missing".

## Step 2: apply (SQL editor, one run)
Paste the full contents of `supabase/migrations/20261214100000_unverified_account_lifecycle.sql`. It is replay-safe (IF NOT EXISTS / CREATE OR REPLACE), so a retry is harmless.

## Step 3: verify, then record
1. Run `supabase/preflight/POST_APPLY_VERIFY_20261214100000.sql`: three `true` rows, plus the dry-run list of unverified accounts the job would remove after 6 h.
2. Only after step 2 really ran, record it in history (this is a repair of the ledger, not a re-run): `supabase migration repair --status applied 20261214100000 --linked`. Do NOT run `supabase db push` (it would also try 20261213100000, an older candidate whose objects already exist on hosted).
3. Then deploy backend (Render) first, check `GET /api/admin/unverified-accounts` and `/api/admin/listing-readiness`, then frontend (Vercel). Cleanup can be disabled with `UNVERIFIED_ACCOUNT_CLEANUP_ENABLED=false`.

Rollback: `supabase/rollbacks/20261214100000_unverified_account_lifecycle.down.sql` (accounts already purged are not restored; see audit_logs `UNVERIFIED_ACCOUNT_PURGED`).
