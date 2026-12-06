# Hosted migration ledger — OWNER-RUN ONLY

This audit **never read or changed hosted Supabase** (standing instruction). The hosted state is therefore **UNKNOWN**. Nothing below has been applied by us.

## 1. Read-only check (owner runs in the Supabase SQL editor; changes nothing)
```sql
select version, name from supabase_migrations.schema_migrations
where version >= '20261207100000' order by version;
```
Compare against the table in §2. Anything missing is applied **in this order**, one file at a time, each from the SQL editor (or `supabase db push` by the owner), checking the post-condition after each.

## 2. Candidate migrations (all forward-only, additive, idempotent)
| # | File | Purpose | Post-condition check |
|---|------|---------|----------------------|
| 1 | `20261207100000_stage_e_ledger_foundation.sql` | double-entry ledger tables | `select to_regclass('public.ledger_transactions');` not null |
| 2 | `20261207110000_stage_e_financial_controls.sql` | financial controls | owner-defined; see Stage E docs |
| 3 | `20261207120000_stage_e_subscription_activation.sql` | subscription activation | |
| 4 | `20261207130000_stage_e_service_job_refund_integrity.sql` | refund integrity | |
| 5 | `20261207140000_stage_e_report_download_payment_integrity.sql` | report download payment integrity | |
| 6 | `20261207150000_stage_e_identity_status_workflow.sql` | identity/status workflow | |
| 7 | `20261208100000_core_dealer_application_info_requests.sql` | "request more info" on dealer applications | `see file header (additive columns/functions; run the file's own verification block)` |
| 8 | `20261208110000_core_business_ownership_transfer.sql` | business ownership transfer | `to_regclass('public.business_ownership_transfers')` |
| 9 | `20261208120000_core_dealer_verification_rls_hardening.sql` | RLS: pending dealer cannot self-approve | audit R6/R7 equivalent |
| 10 | `20261208130000_core_revoke_client_execute_on_privileged_functions.sql` | anon/authenticated cannot EXECUTE privileged RPCs | audit R10–R12 |
| 11 | `20261208140000_core_revoke_client_write_privileges.sql` | client roles lose direct writes | audit W50–W54 |
| 12 | `20261208150000_core_revoke_client_execute_on_aggregate_and_trigger_functions.sql` | same for aggregate/trigger fns | |
| 13 | `20261208160000_featured_campaign_no_overlap.sql` | exclusion constraint (needs `btree_gist`); **skips with a NOTICE if overlapping rows already exist** | `select conname from pg_constraint where conname='featured_campaign_no_overlap';` |
| 14 | `20261208170000_contact_messages_store.sql` | contact-form store, RLS on, anon/authenticated revoked | `select relrowsecurity from pg_class where relname='contacts';` = true |

Owner-governance (Stage 5B) schema is **not** in this list: it exists only as a candidate migration and its hosted state must be confirmed separately (L-1). Do not apply it blind.

## 3. Rules
* Back up (Supabase PITR/point-in-time marker or `pg_dump`) before step 1.
* If any file reports an error, **stop**, do not continue, send the error text.
* After the last file run the RLS checks in `backend/tests/journeys/rlsAudit.sh` logic as read-only SELECTs (`has_table_privilege`, `has_function_privilege`) — SQL in `RUNBOOK-20261207.md` §4.
* Never run journeys, seeds or `launch:check` against hosted.
