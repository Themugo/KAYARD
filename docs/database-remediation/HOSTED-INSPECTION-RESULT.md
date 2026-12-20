> **CORRECTION 2026-12-14 (later):** the scope in this report ("three migrations missing") is superseded by `DATABASE-RECONCILIATION.md`: hosted is missing ~53 tables and many functions from ~132 local migrations. Do not use the three-migration plan.

# Hosted inspection result — Phase 1 (read-only)

Project: `ubvgixwhfybbyjuvxboj` "KAYARD KE" (eu-central-1, Postgres 17.6, ACTIVE_HEALTHY). Inspected 2026-12-13.
Method: SELECT-only via the Supabase MCP (`execute_sql`, `list_migrations`, `query_logs`, `get_advisors`). **No hosted write was made.** No secrets were used or recorded.
The other project on the account (CALQULUS PMS) was not touched.

## 1. Headline: the handover claim is contradicted
The handover said only `20261214100000_unverified_account_lifecycle` is new. Hosted has **three** local migrations missing, not one.

| Local migration | Hosted state (VERIFIED by object probes) | Verdict |
|---|---|---|
| 20261210100000 dealer_invitation_delivery_state | 0 of 5 `dealer_teams.invite_*` columns, no CHECK | MISSING, additive |
| 20261212100000 gov_slice2_application_revisions | no `registration_application_revisions`, no `withdrawn_at`/`withdraw_reason`, no `registration_applications_one_open_per_business`, no `gov_owner_withdraw_application`, none of the 5 slice-2 triggers; state CHECK has no `withdrawn` | MISSING, **not purely additive** (see §4) |
| 20261213100000 gov_slice3_private_draft_inventory | all its objects exist via hosted 20261211143619 | DO NOT APPLY |
| 20261214100000 unverified_account_lifecycle | 0 columns, 0 functions | MISSING, additive |

Hosted also has versions with no same-version local file (matched by name): 20261211114235 `prepare_supabase_auth_profile_link`, 20261212044325 `personal_account_identity_consolidation` (= local 20261212120000).
Live evidence the deployed backend already needs slice 2: Postgres log `column registration_applications.withdrawn_at does not exist` (2026-12-12 04:16).

## 2. VERIFIED passes
- Database contract (15-row condensed equivalent of the 16-check script): all PASS (cars/users, `cars_status_check` accepts draft, idempotency/listing_number columns and unique indexes, `users.access_state`/`deletion_state`, `gov__dealer_may_publish`, `gov__cars_publish_guard`, `gov_publish_listing`, `kayard_create_dealer_listing_atomic`, `kayard_dealer_listing_lifecycle_atomic`, triggers `trg_gov_cars_publish_guard` and `trg_cars_assign_listing_number`, featured-campaign tables).
- Role model: `users_role_check` and `profiles_role_check` allow only user, dealer and the 10 staff roles. No retired roles in constraints, policies or views. `kayard_register_identity_atomic` rejects any `p_role` outside user/dealer; it keeps one unreachable `individual_seller` branch guarded by a missing table (harmless, cleanup candidate).
- Data: 8 users (dealer 3, superadmin 1, user 4). users.role = profiles.role for all; no orphans either way. 3 dealers are consistent across users/dealers/dealer_verifications (2 approved/onboarded, 1 pending with no verification row).
- Cars: 3, all `available`; no null `dealer_id`, none missing a listing_number, no duplicate (dealer_id, listing_number) or idempotency key. Bids 0, orphan bids 0. Escrows 0.
- `registration_applications`: 0 rows; no anon/authenticated grants.
- `cars.images`: 10 images in 3 cars, all JSON objects whose `url` is `https://res.cloudinary.com/...`. **Relative or http:// count = 0.** The frontend filter (`/^https:\/\//i` on `img.url`) keeps all 10. (A first query of mine treated elements as strings and wrongly reported 10 "relative"; the corrected query is above and is the evidence.)

## 3. Recurring hosted errors (Postgres logs 2026-12-12 02:58 → 12-13 00:21, excluding my own probe typos)
| Error | Count | Cause | Action |
|---|---|---|---|
| `bids.bid_count does not exist` | 14 (hourly) | `auctionIntegrityService.js` aggregates `bidCount`, adapter maps it to `bid_count` | code fix (Phase 3); no data exposure (0 bids) |
| `escrows.warning_sent does not exist` | 11 (hourly) | hosted column is `"warningSent"`; adapter maps to snake_case. Known blocker FIN-1: aborts the escrow cron before auto-release | **owner decision + dry run required.** Aliasing would switch on auto-release of delivered escrows >3 days and mass deadline notices. Escrows table is empty now. |
| `registration_applications.withdrawn_at` | 1 | slice 2 missing | fixed by 20261212100000 |
| `private_seller_capabilities` missing | 1 | retired-role code path | confirm no live caller (Phase 3) |
| `bids.paid_at` | 1 | code selects `paid_at` from bids; only payments/settlements have it. Source not isolated | UNVERIFIED source |
| `p.status` | 1 | not isolated | UNVERIFIED source |
| `analytics_sessions_pkey` duplicate | 1 | benign race | none |
No 42703 tied to dealer listing creation appears in Postgres logs. The earlier listing error (ref `L-mxil8cwl-42703`) is **still unattributed**; it needs the Render log.

## 4. What the slice 2 migration does that goes beyond DDL (owner must see this)
`20261212100000` contains data writes, so it is a "backfill" under your rules:
- Drops and recreates `registration_applications_state_check` (adds `withdrawn`). Table has 0 rows, so no violation risk.
- `UPDATE registration_applications SET business_id…` (0 rows today).
- **Baseline INSERTs.** On current data: 2 `registration_applications` rows for existing dealer_verifications (both approved), 1 draft row for the dealer without a verification, plus baseline revision rows for those that have `submitted_at`. No change to users, dealers, dealer_verifications or cars.
- Adds triggers on `dealer_verifications` (AFTER projection, BEFORE guard). The guard raises `APPLICATION_NOT_SUBMITTED` when approving/rejecting a verification whose `submitted_at` is NULL. Because the pending dealer has no verification row at all, approval of that dealer would go through the normal create-then-submit path; flag for acceptance testing.
- All new functions are revoked from PUBLIC/anon/authenticated and granted to service_role only. RLS enabled on the new table.
Rollback files exist in `supabase/rollbacks/`; for slice 2, rolling back after the backfill would leave 3 rows to remove (that rollback should be reviewed before apply).

## 5. Unverified-account dry run (read-only SELECT equivalent of `kayard_unverified_candidates(6,200)`)
The function is not installed, so this is a plain SELECT using the same logic (email_verified=false, role in user/dealer, TTL 6 h). **3 candidates, all past TTL:**
| # | role | masked email | age |
|---|---|---|---|
| 1 | user | m***@gmail.com | ~259 h |
| 2 | dealer | f***@gmail.com | ~259 h |
| 3 | user | f***@gmai.com (typo domain) | ~64 h |
The 4th "unverified/pending" account noted earlier is the pending dealer (email verified), so it is not a candidate. Whether each would be *purged* also depends on `kayard_unverified_purge_blocker` (HAS_DATA / DEALER_ACTIVITY); candidate #2 is a dealer, so its dealers row must be checked. **Owner review is required before the cleanup job is deployed**; with `UNVERIFIED_ACCOUNT_CLEANUP_ENABLED=false` nothing is deleted.

## 6. Security advisors (VERIFIED, `get_advisors security`)
- 143 × INFO `rls_enabled_no_policy` (RLS on, no policies: deny-all to anon/authenticated; backend uses service role). Not a leak; matches design. No tables with RLS disabled were reported.
- 12 × WARN `function_search_path_mutable` (gov__* helpers, kayard_append_only_guard, etc.). 1 × WARN `btree_gist` in public. Not changed (needs approval; low risk).

## 7. UNVERIFIED / not done
- Backup or PITR status (not visible through the available tools). **Owner must confirm before Phase 2.**
- Render logs and the `L-mxil8cwl-42703` root cause.
- Full 173 KB `HOSTED_MIGRATION_RECONCILIATION_READONLY.sql` not run (only the object-level probes above); the 16th contract check not run separately.
- Orphan checks beyond bids and users/profiles/dealers.
- Sources of `bids.paid_at` and `p.status` errors.
- Featured-campaign table contents.

## 8. Exact SQL proposed for Phase 2 (after approval; one at a time, in this order)
1. `supabase/migrations/20261210100000_dealer_invitation_delivery_state.sql` — 5 nullable columns on `dealer_teams` plus one CHECK (full text reviewed).
2. `supabase/migrations/20261212100000_gov_slice2_application_revisions.sql` — as reviewed in §4.
3. `supabase/migrations/20261214100000_unverified_account_lifecycle.sql` — 2 nullable `users` columns plus 5 service_role-only functions.
After each: `POST_APPLY_VERIFY_20261214100000.sql` (for #3) and the contract check; then `supabase migration repair --status applied <version> --linked` only after the SQL was genuinely applied. Do **not** apply 20261213100000. Not proposed: any `warningSent` aliasing, RLS/grant changes, or a search_path hardening.
