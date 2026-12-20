# DATABASE-RECONCILIATION (2026-12-14, read-only SELECTs on `ubvgixwhfybbyjuvxboj`)

## CORRECTION OF THE EARLIER PHASE 1 CONCLUSION  — severity: CRITICAL
`HOSTED-INSPECTION-RESULT.md` concluded that three local migrations were missing on hosted
(`20261210100000`, `20261212100000`, `20261214100000`). **That scope was too narrow.** It compared the *contract objects used by
listing creation*, not the whole migration chain. A version-by-version and object-by-object comparison now shows:

* Hosted `schema_migrations` jumps from `20260922060457` to `20261106120000`, then only the governance/listing set
  (`20261208…`–`20261212044325`). **132 local migrations dated after `20260922060457` have no hosted history row.**
* An existence probe of every table / function those migrations create (86 tables, 206 functions) found on hosted:
  * **53 tables missing**, including `wallets`, `wallet_transactions`, `wallet_withdrawals`, `ledger_transactions`, `ledger_lines`,
    `fin_control_state`, `fin_control_events`, `fin_emergency_authorizations`, `auction_registrations`, `auction_security_holds`,
    `auction_platform_fees`, `auction_comments/likes/follows`, `private_seller_capabilities`, `private_seller_auction_proposals`,
    `professional_profiles`, `professional_qualifications`, `provider_service_capabilities`, `garage_*`, `reports`, `report_versions`,
    `report_corrections`, `statements`, `chat_message_outbox`, `chat_message_idempotency`, `site_designs`, `hero_slides`,
    `hero_placements`, `business_ownership_transfers`, `dealer_suspension_requests`, `dealer_payment_accounts`,
    `dealer_balance_payment_methods`, `dealer_team_temporary_grants`, `admin_alerts`, `announcements`, `feedback`,
    `service_job_refund_requests`, `vehicle_custody_capabilities`, `registration_application_revisions` (slice 2).
  * **19 of 44 spot-checked functions missing**, including `kayard_fin_post`, `kayard_fin_reverse`, `kayard_settle_auction_winner_payment_atomic`,
    `kayard_default_auction_winner_atomic`, `kayard_reaward_auction_outcome_atomic`, `kayard_complete_escrow_refund_atomic`,
    `kayard_wallet_request_withdrawal_atomic`, `kayard_dealer_mark_hold_refunded_atomic`, `kayard_append_chat_message_idempotent`,
    `kayard_claim_chat_outbox`, `kayard_identity_set_status`, `kayard_professional_valid`, `kayard_provider_capacity`,
    `kayard_reconciliation_issue_rows`, `kayard_unverified_candidates`, `kayard_org_member_invite`, `kayard_garage_job_act`,
    `kayard_ownership_transfer_initiate`, `kayard_support_create_case`.
* Present on hosted (so not everything is missing): `kayard_place_bid_atomic`, `kayard_offer_action`, `kayard_create_dealer_listing_atomic`,
  `kayard_dealer_listing_lifecycle_atomic`, `kayard_personal_listing_lifecycle_atomic`, `kayard_register_identity_atomic`,
  `gov_publish_listing`, `gov_transition_registration`, the offer-settlement functions, `kayard_transition_escrow_atomic`, etc.
  Some pre-0922 hosted history rows ("remote_schema_effect_capture", "phase*") installed equivalent objects under other versions.

### Consequence
* The hosted database is **not** at the schema the code expects. Features whose objects are missing (wallets/withdrawals,
  ledger posting, auction registration + security holds, private-seller capability, professional/garage workflows,
  report versions, chat outbox/idempotency, site designs/hero admin, ownership transfers, dealer payment accounts, unverified-account
  lifecycle) cannot work on hosted today. With 0 bids / 0 escrows / 3 cars, nothing financial has run yet, which is why logs show few errors.
* "Apply three migrations" is **not** a sufficient plan. Applying 132 migrations blindly is forbidden. Required plan:
  1. Backup / PITR confirmation.
  2. Create a Supabase **branch** (or restore a copy) of hosted; replay the missing chain there in timestamp order.
  3. For each local migration, classify: (a) effect already on hosted under another version → `migration repair --status applied` only after
     an object-level diff proves it; (b) genuinely missing → apply on the branch, run `POST_APPLY_VERIFY` + contract check;
  4. Owner reviews the branch diff, then approves production application one migration at a time.
* Evidence: `evidence/hosted-missing-tables-20261214.json`, `evidence/hosted-missing-functions-20261214.json`.

## VERIFIED vs UNVERIFIED
* VERIFIED: the missing-object lists above (executed SELECTs, 2026-12-14).
* UNVERIFIED: columns/constraints/indexes/grants inside objects that do exist; whether hosted tables that exist have the same columns as local
  (full column diff requires a local replay compared with `information_schema` — prepared as the next step).
* NOT DONE: no migration applied; no `migration repair`; hosted unchanged.

## Local replay (VERIFIED, executed on disposable PostgreSQL 16, database `kayard_recon`)
* All **256/256** migrations (including the new `20261215100000_function_search_path_hardening.sql`) apply cleanly in order on a fresh database after `ci/db-journeys/bootstrap.sql`.
* `POST_APPLY_VERIFY_20261214100000.sql`: columns ✔, functions ✔, not callable by anon/authenticated ✔.
* `20261215100000` : 12/12 functions get `search_path` → rollback resets all → re-apply works.

## Column-count drift between hosted and a local replay (73 shared tables compared) — VERIFIED
| table | hosted | local | note |
|---|---|---|---|
| ad_slots | 20 | 23 | hosted behind |
| auction_outcomes | 27 | 46 | hosted behind (auction settlement/fulfilment columns) |
| dealer_teams | 22 | 27 | = `20261210100000` (5 invitation delivery columns) |
| dealers | 14 | 16 | hosted behind |
| escrow_audits | 8 | 19 | hosted behind |
| inspection_bookings | 50 | 51 | hosted behind |
| inspection_providers | 55 | 62 | hosted behind |
| inspection_reports | 47 | 44 | **hosted has 3 columns the repo chain never creates** |
| platform_config | 35 | 41 | hosted behind |
| registration_applications | 17 | 19 | = `20261212100000` (withdrawn_at, withdraw_reason) |
| support_tickets | 25 | 36 | hosted behind |
| users | 55 | 57 | = `20261214100000` (2 bounce columns) |

## REPO-CHAIN DEFECT (new, HIGH): objects on hosted that no migration in the repo creates
`auction_integrity_flags`, `auction_risk_profiles`, `bid_logs`, `transactions`, `admin_action_requests`, `admin_control_registry`, `admin_control_state`
exist on hosted but a clean replay of `supabase/migrations/` does not create them (they came from out-of-repo "remote_schema_effect_capture"
history or dashboard changes). Backend code uses `auction_integrity_flags`/`auction_risk_profiles`/`transactions`. Consequence: a database rebuilt from the repo
(staging branch, disaster recovery, CI journeys) lacks them. Required: export their DDL from hosted (read-only `pg_dump --schema-only` or catalog queries)
and add an idempotent migration — NOT done here (needs DDL capture from hosted; `pg_dump` needs DB credentials).

---
# UPDATE 2026-12-14 (authorised follow-up): complete dependency and object reconciliation
## A. Function-level diff, hosted vs a clean replay of the 256 repo migrations (VERIFIED, executed)
* Hosted public application functions: **147**. Clean replay: **253**.
* **131 repo functions are missing on hosted** (all of the missing-function families above).
* **25 hosted functions are created by NO repo migration** (the "admin control plane" and several dispute/listing/inspection RPCs):
  `kayard_admin_approve_action, kayard_admin_authorize_capability, kayard_admin_execute_{auction,escrow,identity,listing,payment}_action, kayard_admin_get_control_plane,
  kayard_admin_request_action, kayard_admin_set_control_state, kayard_admin_set_provider_status, kayard_admin_resolve_inspection_dispute_atomic,
  kayard_admin_resolve_service_job_dispute_atomic, kayard_add_inspection_dispute_evidence_atomic, kayard_add_service_job_dispute_evidence_atomic,
  kayard_audit_logs_append_only, kayard_create_private_listing_atomic, kayard_create_support_ticket_atomic, kayard_escrow_eligibility,
  kayard_get_inspection_quote, kayard_get_inspection_report_access, kayard_open_inspection_dispute_atomic, kayard_open_service_job_dispute_atomic,
  kayard_purchase_inspection_report_download, kayard_transition_service_job_atomic` (evidence/function-diff-20261214.json).
* They operate on the 7 hosted-only tables (admin_control_registry, admin_control_state, admin_action_requests, auction_integrity_flags,
  auction_risk_profiles, bid_logs, transactions). 11 of the 25 definitions were read from hosted catalogs and are consistent (SECURITY DEFINER,
  `search_path = public, pg_temp`, separation-of-duties checks, audit_logs inserts). Hosted DDL of the 7 tables was read (columns, PK/FK/CHECK, indexes, RLS on, 0 policies).
* **Recovery path (prepared, NOT executed):** `supabase/preflight/CAPTURE_HOSTED_ONLY_DDL_READONLY.sql` emits the exact CREATE statements from hosted catalogs; the
  owner pastes the output into one new idempotent migration (so a rebuilt database matches hosted). I did not retype 25 function bodies by hand to avoid transcription error.
* Consequence for the rehearsal: the Supabase branch (a copy of hosted) already contains these 32 objects; replaying the repo chain onto it must NOT recreate/overwrite them.
  Classification therefore matters: see section C.

## B. Migration → missing object map (evidence: `MIGRATION-OBJECT-MAP-20261214.csv`)
Top groups (missing objects per creating migration): `20261104120000` wallets & withdrawals (5), `20261104150000` auction engagement (6), `20261201110000` garage (4),
`20261207100000` ledger + `kayard_fin_post/reverse` (4), `20261207110000` fin_control_* (3), `20261011100000` chat outbox (3), `20261020160000` private-seller auction
custody (3), `20261124100000` announcements/feedback/reports (3), `20261201100000` professional profiles (3), `20261208110000` ownership transfers (3), and 30 more single-object migrations.
12 of the 65 objects have no direct code reference (reached via SQL/RPC or by other functions): auction_daily_visits, auction_watch_peaks, business_ownership_transfer_events,
chat_message_idempotency, fin_control_events, fin_control_state, fin_emergency_authorizations, ledger_lines, ledger_transactions, service_job_refund_requests, kayard_fin_post, kayard_fin_reverse.

## C. Dependency-ordered rehearsal plan (replay order = timestamp order; each step verified on the branch)
| Wave | Migrations (timestamp range) | Depends on (already on hosted) | Risk | Verify |
|---|---|---|---|---|
| 1 additive foundations | 20260926…20261012 (hero, config, comms, identity hardening, escrow hardening, auction rules/registration/holds, RLS enables, client-role least privilege) | cars/users/escrows/payments/bids | MED: `20261011120000 client_role_least_privilege`, `20261011093000 revoke_client_execute` change grants — must not break PostgREST service-role calls | POST_APPLY_VERIFY + advisors + journeys 14/16/29/32/35 |
| 2 private seller + auction custody | 20261020…20261106 (private seller capability, garage org, analytics, site designs, wallets, auction engagement, featured campaigns*) | wave 1 | MED: wallets/withdrawals (financial tables) | journeys 38/41, advisor RLS |
| 3 offers/listings | 20261110…20261129 (offer workflow/settlement, personal listing lifecycle, dealer lifecycle, storefront, listing idempotency*) | wave 2 | HIGH: hosted already holds *reconciled* variants (20261211143511) — skip/repair per classification | journeys 05/07/09/12/15 |
| 4 professionals + ledger | 20261201…20261207 (garage roles, professional gate, capacity, retire individual_seller RPC, stage-E ledger/fin controls/subscription/refund integrity) | wave 3 | HIGH: ledger posting + financial controls; fin_control state default must be inactive | journey 19, reconciliation scripts, dry-run only |
| 5 core + governance | 20261208…20261214 (dealer info requests*, ownership transfer, RLS hardening, revoke privileges, governance*, invitation delivery, slice 2, identity consolidation*, unverified lifecycle) | wave 4 | HIGH: `20261212100000` backfills 3 rows; `20261214100000` cleanup stays disabled | gov consistency report |
| 6 | 20261215100000 search_path hardening | any | LOW | advisors |
`*` = effect already on hosted under a different version (see hosted history); classify (a) repair-only after object-level proof, or (b) apply.

## D. Error attribution (investigation results)
* `p.status`: all 6 hosted functions that reference `p.status` were read; every `p` resolves to a table that has a `status` column on hosted
  (`inspection_providers`, `payments`, `users` rowtype). So no stored function on hosted can raise it → the one logged occurrence came from ad-hoc/client SQL or from a function in a
  migration not on hosted (candidate: `20261202100000 kayard_professional_valid` uses `professional_profiles p` + `p.status`; table absent on hosted → would raise "relation does not exist", not "column p.status"). Status: **UNVERIFIED, no live defect found**; re-test after the rehearsal.
* `L-mxil8cwl-42703`: the reference decodes to **2026-12-11T06:11:20Z**; hosted `schema_migrations` shows `kayard_listing_idempotency_contract_reconciliation` applied at **14:35 UTC the same day**
  — 8 h *after* the failure. A 42703 (undefined column) on dealer listing creation before that migration fits the missing idempotency columns. Hosted Postgres logs for 12-11 are outside retention,
  so this is **circumstantial, not proven**. Local evidence: dealer listing creation with photos passes journeys 09/11/12/13/15 on a replayed schema (see END-TO-END report).

---
# UPDATE 2026-12-15 — reverified figures and provenance (hosted READ-ONLY SELECTs only; nothing written)
## A. Figures re-measured today (supersede earlier numbers)
| Item | Earlier figure | Re-measured 2026-12-15 | Note |
|---|---|---|---|
| Hosted migration-history rows | 148 (implicit) | **148**, latest `20261212044325` | VERIFIED hosted |
| Repo migration files | 256 | **256** (incl. `20261215100000`) | VERIFIED |
| Repo versions with NO hosted row | "132" | **148** = 122 after `20260922060457` + 26 earlier-era | The earlier "132" counted only part of the set; evidence `evidence/migration-history-diff-20261215.json` |
| Hosted versions with NO repo file | 2 | **40** (hosted applied its own phase15–22 etc. under different timestamps) | explains the hosted-only objects, see B |
| Hosted public tables / functions | – / 147 | **234 / 148** (function count differs by 1 because of the extension-ownership filter used; re-run `function-diff` before relying on 147 vs 148) | UNVERIFIED which of the two is exact |
| Missing tables (53), missing functions (19 of 44 spot-checked; 131 repo functions missing in full diff), hosted-only tables (7) / functions (25) | | **not re-diffed today** — carried from `evidence/*-20261214.json` | UNVERIFIED today |
**Conclusion:** a missing history row never proves its objects are absent — the 26 earlier-era versions, and probably part of the 122, were applied under other versions. Per-object comparison (the 53/131 lists) remains the authority.

## B. Provenance of the hosted-only objects (NEW, VERIFIED hosted)
Hosted **stores the full SQL of its own migrations** (`supabase_migrations.schema_migrations.statements`). The 40 hosted-only versions are `phase5…phase22`, `p0a_*_schema_reconciliation`, `remote_schema_effect_capture_20260922`, `admin_control_schema_effect_capture_20260922`, `phase22_canonical_reconciliation_20260922`, plus `prepare_supabase_auth_profile_link` and `personal_account_identity_consolidation` (2026-12-11/12).
* **19 of 25** hosted-only functions have a CREATE statement recorded in those migrations (a 20th, `kayard_admin_authorize_capability`, is referenced in 20260920082224 but its CREATE was not matched) (e.g. `kayard_admin_execute_*_action` ← phase15–20; inspection/service-job disputes ← phase21–22; `kayard_create_private_listing_atomic` ← phase7). Mapping: `evidence/hosted-only-provenance-20261215.json`.
* **5 functions have NO recorded creation SQL** (`kayard_admin_approve_action`, `kayard_admin_get_control_plane`, `kayard_admin_request_action`, `kayard_admin_set_control_state`, `kayard_audit_logs_append_only`); `kayard_admin_authorize_capability` is only *referenced* (20260920082224). They were created outside migration history (e.g. SQL editor) — **confirmed gap**; capture with `supabase/preflight/CAPTURE_HOSTED_ONLY_DDL_READONLY.sql`.
* **7 hosted-only tables** have DDL in hosted history (`admin_*` ← 20260920082107/082224 and capture 20260922060428/060457; `auction_integrity_flags`, `auction_risk_profiles`, `bid_logs` ← 20260919102410 and capture 20260922060249; `transactions` ← 2026-07/08 baseline).
* To export that history for review (read-only): `supabase/preflight/EXPORT_HOSTED_MIGRATION_SQL_READONLY.sql`. I did **not** pull ~230 KB of SQL into the session; it should be committed under a `hosted-provenance/` folder as *history, not re-runnable migrations*.
* The recovery chain must **preserve** all 32 hosted-only objects (no drops) and the replay onto a branch must not recreate them differently. Rehearsal of the full recovery chain on a disposable DB is **BLOCKED** until the hosted DDL export exists (a disposable DB built from the repo chain alone does not contain the hosted-only objects, so it would not be a faithful rehearsal).

## C. Local rehearsals done today (disposable PostgreSQL 16, not production)
* All 256 migrations apply with 0 failures. `20261212100000` **rolled back (down script) and re-applied**: guard trigger removed (0) then restored (1) with the corrected body. Retargeted brand migration `20261121170000` re-run a second time: no error (idempotent).
* Earlier: `20261215100000` (search_path) applies, rolls back and re-applies.

## D. Unresolved database questions (unchanged status)
`p.status` — UNVERIFIED (no stored function can raise it; source is outside hosted functions). `L-mxil8cwl-42703` — circumstantial only. `bids.bid_count` ×6 and `escrows.warning_sent` ×3 still in hosted logs (fixes local, undeployed). Backup/PITR — **not evidenced**: no Supabase tool in this session reports PITR/backup state.

## 2026-12-16 update (Phase 2E)
Re-measured on a clean replay (256/256 migrations) vs hosted: hosted-only functions **25** and repo-only **131** confirmed; hosted-only tables **21** (earlier "7" corrected: 14 more tables have no repo DDL, 13 of them with CREATE in hosted history, `inspection_provider_availability` with none); repo-only tables **52** (earlier 53). The five undocumented admin/audit functions were read in full (HOSTED-READ) and must be preserved. `kayard_audit_logs_append_only` backs trigger `trg_audit_logs_append_only` (audit immutability). Capture v2 script added. The database is **NOT reconciled**. Full detail: `PHASE-2E-EVIDENCE-CLOSURE-20261216.md`.
