# Stage E — Database Security Audit Report (evidence-backed)
Date 2026-12-06 · Base ec490256 · Environment: disposable PostgreSQL 16 rebuilt from every repo migration (fresh replay: fails=0, with the hosted-only `rls_auto_enable()` and `supabase_realtime` stubs). **Hosted Supabase was not read or changed.** Hosted parity of every result below is UNVERIFIED.

## 1. What was inventoried (items 1–3, 7–8 of the directive)
| Inventory | Result |
|---|---|
| Public tables | 258, **all with RLS enabled**; 156 have RLS and **no policy** (deny-all to clients) |
| Tables with client-role (public/anon/authenticated) write policies | **36** tables, 80 policy rows (dumped and read one by one) |
| Table privileges before audit | Supabase default: anon + authenticated held INSERT/UPDATE/DELETE on essentially every table (148 tables) |
| Functions in `public` | 342; **152 SECURITY DEFINER**; every definer function has a pinned `search_path` (0 unpinned) |
| Definer functions executable by anon/authenticated | 13 at start → **5 after fixes**, all RLS helpers (`is_admin`, `kayad_policy_can_view_booking/branch/member`, `kayad_policy_org_role`) that RLS policies must call as the caller |
| Column-level privileges | Checked in `information_schema.column_privileges`: none survive for anon/authenticated after the fix |
| Architecture fact | The frontend has no Supabase client; the Express backend and `storage.service.js` use the **service role** only. No application path writes as anon/authenticated. |

## 2. Findings (all fixed locally; none applied to hosted)
| # | Finding | Severity | Evidence | Fix |
|---|---|---|---|---|
| F1 | Dealer could self-approve through owner-write policies on `dealer_verifications` | High | rlsAudit R6/R7 | migration 20261208120000 |
| F2 | 20 privileged `kayad_*` functions (wallet withdrawal, listing creation, refunds, VCC apply, private-seller gate…) executable by anon/authenticated | High | rlsAudit R11/R12 for 3 functions; all 20 checked individually (below) | 20261208130000 |
| **F3** | **Any signed-in user with the public anon key could write directly:** mark own inspection booking `fully_paid`, set `total_price=0`, insert a pre-paid booking; insert a pre-approved review or self-approve one (moderation bypass); insert a `resolved` dispute; create an ACTIVE staff row for a person who never accepted an invitation; self-publish an auction setup and insert an already-approved amendment | **High** | `rlsWriteAudit.sh`: **11 of 25 probes EXPLOITABLE before the fix** (W01, W02, W05, W10, W11, W22, W32, W40, W41 and two more) | migration **20261208140000**: revoke INSERT/UPDATE/DELETE/TRUNCATE (table and column level) from anon/authenticated on every public table + default privileges. Behaviour-neutral because the backend uses the service role. |
| F4 | `kayad_auction_engagement_counts/_insights` (aggregate bidder/registration/watch signals for any auction id) and 6 trigger functions were executable by clients | Low | function inventory | migration 20261208150000 |
| F5 | `cms_website_settings` and `cms_faqs` are world-readable by policy `true` | Info | policy dump | Acceptable for FAQs; **settings must never hold secrets** (table was empty locally; hosted contents unverified) |

After the fix: **`rlsWriteAudit.sh` 25/25 BLOCKED**, `rlsAudit.sh` 16/16 PASS, and 0 anon/authenticated write grants remain (table and column level).

## 3. Test coverage of the directive's checklist
| # | Item | Result |
|---|---|---|
| 1–2 | Owner-writable tables and their policies | 36 tables / 80 policies inventoried; the sensitive ones read in full (inspection_bookings, reviews, refunds, disputes, dealer_teams, auction_setups, amendments, inspection reports/reviews, vehicle_inspections) |
| 3 | Column-level update permissions | Verified none remain; before the fix every column was updatable (W01/W02 prove it) |
| 4 | Unauthorized owner updates | W01–W05, W10, W11, W20–W23, W32, W33, W40, W41 |
| 5 | Cross-tenant updates | W06 (other customer / booking), W12 (review), W30, W31 (other dealer's team), W53 |
| 6 | Dealer self-approval | R6, R7 |
| 7–8 | Definer inventory and EXECUTE grants for anon/authenticated/service_role | Full table generated from `pg_proc` + `has_function_privilege` for all 342 functions; service_role retains EXECUTE on the privileged set |
| 9 | The 20 corrected functions individually | All 20 verified: anon=false, authenticated=false, service_role=true, **no PUBLIC grant** (list: auction_refund_to_wallet_atomic, auction_request_refund_atomic, create_dealer_listing_atomic, dealer_mark_hold_refunded_atomic, offer_settlement_outcome, offer_settlement_payment_status, private_seller_assert_eligible, private_seller_gate_batch, private_seller_gate, psap_apply_event, psap_create, psap_event, psap_partner_in_good_standing, psap_provider_ids, reaward_auction_outcome_atomic, record_auction_visit, record_auction_watch_peak, vcc_apply, wallet_request_withdrawal_atomic, wallet_withdrawal_result_atomic — each prefixed `kayad_`) |
| 10 | Authorization checks inside sensitive functions | These functions take the acting user as a *parameter* and perform business checks (subscription, ownership, state) but do **not** authenticate the caller. That is safe only because they are service-role-only, which is now enforced and tested. A future grant to authenticated would be unsafe: documented as a standing rule. Row-lock/idempotency checks were covered by the ledger suite (E1/E2 51, concurrency green). |
| 11 | Storage policies (business documents, listing media) | **BLOCKED locally.** No migration in the repo defines `storage.objects` policies or bucket visibility; the local database has no `storage` schema; media goes to Cloudinary or the `kayad-images` bucket via the service key. Bucket public/private flags and object policies are hosted configuration and need a read-only hosted inspection (owner approval). Application-level evidence only: uploads are done server-side. |
| 12 | Suspension and session revocation | Live journey **J11 19/19**: a ban kills the open session (me/notifications refused), blocks fresh login and token refresh, the ban is audited with actor and target, and the pre-ban session does **not** revive after reinstatement; ordinary admins cannot ban dealers, admins or superadmins (SUSPENSION_REQUIRES_APPROVAL, ADMIN_RANK_REQUIRED, IMMUTABLE_ACCOUNT); profile update cannot change role; suspended dealer refused dealer APIs (J8, J11). |
| 13 | This report | — |

## 4. SELECT exposure sweep
Row counts as anon and as an ordinary user on every table that holds data (36 tables): anon sees only `cms_faqs` (15 rows, public); an ordinary user sees `cms_faqs` and only their own `communication_deliveries` row (1 of 26). users/user_auth/dealer_verifications/audit_logs/notifications: 0 for anon and for other users.

## 5. Residual risk
- Hosted may differ: the new migrations are not applied; the grants/policies actually live on hosted must be read before applying.
- RLS policies were left in place (inert without privilege). If a direct-client write path is ever introduced, each such policy needs column-level `WITH CHECK` review first (the audit shows several are too permissive).
- Storage policies unverified (item 11).
- `rls_auto_enable()` exists only on hosted (stubbed locally); its contract is unknown beyond "enables RLS on new tables".

## 6. Reproduce
`bash backend/tests/journeys/rlsAudit.sh` (after journeys), `bash backend/tests/journeys/rlsWriteAudit.sh`, `node backend/tests/journeys/accountEnforcement.live.mjs`. Disposable database only.
