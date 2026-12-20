> **Evidence rule.** Everything marked LOCAL was executed in a sandbox on a fresh PostgreSQL 16 replay. Everything marked HOSTED is **BLOCKED / UNKNOWN**: the sandbox cannot reach Supabase (DNS fails; the HTTPS proxy returns 403 for the project host), so the hosted database was **not inspected** and nothing below claims otherwise.

# Hosted vs local migration reconciliation
Machine-readable: `MIGRATION-RECONCILIATION.csv` (every migration; hosted status is `UNKNOWN_NOT_INSPECTED` for all rows until the owner runs the probe).

Never run unrestricted `supabase db push`, never apply all migrations blindly, never falsify `supabase_migrations.schema_migrations`.
Apply only the migrations the probe shows as missing, in timestamp order, one at a time, after a backup and explicit approval (see PRODUCTION-READINESS-AND-RELEASE-DECISION.md).

## Dependency map (apply in this order if missing)
1. `20261121110000_offer_settlement_binding`
2. `20261121140000_personal_listing_lifecycle_offer_settlement_lock`
3. `20261121160000_dealer_listing_lifecycle_and_numbers` (cars.listing_number, cars.sold_at)
4. `20261122120000_listing_creation_idempotency` (cars.creation_idempotency_key / creation_request_hash, kayard_create_dealer_listing_atomic)
5. `20261209100000_gov_lifecycle_core` (users.access_state, users.deletion_state)
6. `20261209110000_gov_backfill` (data change: needs its own dry-run review)
7. `20261209120000_gov_transition_functions`
8. `20261211100000_gov_backfill_never_submitted_draft` (data change)
9. `20261212100000_gov_slice2_application_revisions`
10. `20261213100000_gov_slice3_private_draft_inventory` (publish guard)
11. `20261214100000_unverified_account_lifecycle` (new, additive; no data change)
Earlier migrations (anything before 20261121) are assumed present only if the probe says so.
