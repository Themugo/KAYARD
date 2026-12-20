# Admin Governance — Stage E1 Evidence Report

Date: 2026-12-07. Scope: **E1 only** (M1–M3 migrations, transition functions, permission registry). Local development Postgres 16 (`core_e`, 127.0.0.1:54329) only. No hosted Supabase, no production, no deploy, no policy activation, no git operations (the tree has no `.git`).

Evidence tiers: **LOCAL-DB** = executed against the local Postgres; **UNIT** = executed, pure code; **NOT TESTED** = not executed.

## 1. Files changed (all NEW; no existing source file was modified)
| File | Purpose |
|---|---|
| `supabase/migrations/20261209100000_gov_lifecycle_core.sql` | M1: `users.access_state`, `users.deletion_state`, `registration_applications`, `account_restrictions`, `account_status_events` (append-only), `account_event_notifications`, `governance_settings` |
| `supabase/migrations/20261209110000_gov_backfill.sql` | M2: `gov_backfill_dry_run()`, `gov_backfill_apply()` (+ helpers); definitions only |
| `supabase/migrations/20261209120000_gov_transition_functions.sql` | M3: `gov_transition_access`, `gov_transition_registration`, legacy sync, legacy-write guard, `gov_consistency_report`, evidence writer |
| `supabase/rollbacks/*.down.sql` (3) | one rollback script per migration |
| `supabase/tests/gov_e1_lifecycle.test.sql` | 58 database tests (single transaction, rolled back) |
| `backend/config/adminPermissions.js` | central governance permission registry |
| `backend/middleware/requireAdminPermission.js` | route guard: auth → permission → reason/evidence/confirmation |
| `backend/tests/node/adminPermissions.test.js` | 11 unit tests (14 roles × 22 keys matrix) |
| `backend/scripts/adminWriteCoverage.mjs` | baseline report of admin write routes and their guards |
| `docs/testing/ADMIN-GOVERNANCE-E1-RESULTS.md`, addendum in `docs/audits/ADMIN-ACCOUNT-GOVERNANCE-AUDIT.md` | documentation |

Nothing calls the new functions or middleware yet (wiring is E2), so existing behaviour is unchanged.

## 2. Database changes and migration status (LOCAL-DB)
All three migrations applied to local `core_e`; backfill run once for real, then again to prove idempotency.
- Dry run: 694 users; 427 registration rows to create; access_state would be active 683 / suspended 11; unmapped status values: none; 267 staff accounts skipped.
- Apply #1: `access_state_updated 11, backfill_events 11, registration_rows_created 427`. Apply #2: `0, 0, 0`.
- After backfill: `registration_applications` 427 (approved personal 293, approved dealer 81, pending_review dealer 38, rejected dealer 10, approved other 5); `account_status_events` 11 (provenance only); `gov_consistency_report()` 0 drift rows.
- Each migration file re-run a second time on the populated database: succeeded (re-runnable).
- Legacy `users.status/is_banned/deactivated_at` were not changed by the backfill; `legacy_lock_mode = 'off'`.
- Hosted Supabase: **not touched, not verified.** A preflight against the hosted schema (see `docs/admin-console-closure/25-…`) and separate authorisation are required before any hosted apply.

## 3. Rollback evidence (LOCAL-DB, disposable copy of `core_e`)
Executed: copy DB → md5 checksum of `(id,status,is_banned,deactivated?,role)` for all 694 users → run the three `.down.sql` in reverse order → checksum → re-apply the three migrations → backfill → drift report → checksum → run the 58 SQL tests → re-run migrations again.
- Checksum before down / after down / after re-up: identical (`92217b2b9ba338846740a0e3444ad922`).
- After down: 0 governance tables, 0 new `users` columns, no `gov_*` functions (the one name matching `gov%` is the pre-existing `governance_touch_updated_at`).
- After re-up: backfill `11 / 11 / 427`, drift 0, **58/58 PASS**, migrations re-runnable.
- Caveat: rolling back M1 deletes governance history; export it first. Once E2 is live, rollback also means restoring from backup.

## 4. Tests executed and exact results
### 4a. Database tests — `supabase/tests/gov_e1_lifecycle.test.sql` (LOCAL-DB): `SUMMARY pass=58 fail=0`
- ACC-01…23: suspend / unsuspend / ban / deactivate / reactivate; legacy sync in the same transaction; 2 refresh tokens revoked and token version +1; restriction rows with scope; event + pending-notification + `audit_logs` rows; idempotent repeats; `login:false` suspension does not revoke sessions. Refusals: missing reason, ban without evidence, self-action, Super Admin target, admin acting on admin, dealer suspend/ban on the generic path (`GOV_USE_DEALER_WORKFLOW`; allowed only with the dealer-workflow flag), admin deactivating, invalid transition (suspend a banned account), `lift_ban` (`GOV_APPROVAL_REQUIRED`), unknown action, non-admin actor.
- REG-01…20: start/submit/correction/resubmit/approve/reject; applicant cannot approve own application; reasons mandatory; approved application cannot be reset; invalid transitions refused; **reset keeps attempt 1 as `reset_for_reapplication` and creates attempt 2 as a linked draft for the same user (1 user row for that e-mail)**; repeat reset is a no-op; DB unique index blocks a second open attempt; reset leaves password and reset token untouched and clears only the e-mail verification token; **reset does not reactivate a banned account**; a banned applicant cannot start or change an application; staff have no public application.
- EVT-01/02 events cannot be UPDATEd/DELETEd. LEG-01…06: guard off by default; in `enforce` mode direct writes to `status`, `is_banned`, `deactivated_at` are refused while the transition functions still work and unrelated updates are unaffected; drift report empty for governed fixtures. PRIV-01/02: no EXECUTE for `anon`/`authenticated`, no table access.
- Development history (honest): earlier runs failed 5, then 1, then 1 tests. Most were defects in my tests (statements sharing one snapshot; a wrong fixture). **Two were real defects, now fixed and re-tested:** (1) the `gov.sync` bypass flag stayed on for the rest of the transaction, so a direct legacy write after a transition call in the same transaction would have bypassed the guard; (2) found by the concurrency test: two simultaneous resets created a third attempt.
### 4b. Concurrency and failure injection (LOCAL-DB, committed data on a disposable copy, parallel `psql` sessions)
| Scenario | Result |
|---|---|
| Two admins approve the same application simultaneously | one `changed:true`, one `changed:false`; 1 approve event |
| Two admins suspend the same account simultaneously | one changed, one no-op; 1 suspend event, 1 active restriction |
| Two admins reset the same application simultaneously (after fix) | `attempts=2 open=1 reset-events=1` |
| Connection killed mid-transaction before COMMIT | no ban, no event, no restriction |
| `audit_logs` write forced to fail | transition rolled back (`access_state=active status=pending`, 0 events) |
### 4c. Unit tests — `backend/tests/node/adminPermissions.test.js` (UNIT): `tests 11, pass 11, fail 0`
Registry completeness (own permission per action, no catch-all); hand-authored role × permission matrix (14 roles × 22 keys); owner-only `policy.manage`; revocations honoured, individual grants never confer governance powers; banned/deactivated/restricted staff hold nothing; guard 401/403/next; permission checked before input validation; mandatory reason, evidence, confirmation, second confirmation; unknown key fails at route-definition time; second-approver/re-auth flags.
### 4d. Not run
Existing frontend/backend suites were **not re-run** (no existing file changed and nothing calls the new code; that is an inference, not a result). Browser journeys: NOT TESTED (no UI in E1).

## 5. Security and permission checks
- Functions are `SECURITY DEFINER` with pinned `search_path`, `EXECUTE` revoked from `PUBLIC/anon/authenticated`; new tables have RLS enabled with no client grants (PRIV-01/02).
- Database-enforced invariants: mandatory reasons (≥10 chars), ban evidence, no self-action, active-admin actor, Super Admin refused, admin-on-admin refused, dealer suspend/unsuspend/ban only with the dealer-workflow flag, deactivate/reactivate Super Admin only, restricted accounts cannot change applications, approval does not lift a restriction, reset never touches access state or passwords.
- Permissions decided in the backend registry and enforced by `requireAdminPermission`; the UI is not trusted.
- `account_status_events` is append-only and has no FK to `users`, so it survives anonymisation.
- Caveat: `p_via_dealer_workflow` is a parameter of a service-role-only function; E2 must ensure only the dealer suspension service passes `true` (test planned).

## 6. Known defects and unresolved risks
1. **Dual writers still exist** (`toggle-ban`, deactivate, `/staff/:id`, dealer approval, `kayard_identity_set_status`). A direct write makes `access_state` drift from legacy columns until E2 (demonstrated: 1 drift row). `gov_consistency_report()` detects it. Enforce mode is implemented and tested but **off**, so the running app is not broken; until E2 this contradicts "no dual sources of truth".
2. `kayard_identity_set_status` was missed by my first audit; unused by backend code; overlaps the new functions; retire or wrap in E2.
3. Backfill is a mapping, not verification (suspended legacy dealers become access `suspended` with an `approved` application). Hosted data may differ.
4. `registration_applications.user_id` is `ON DELETE CASCADE` so the current hard-delete route keeps working; hard delete removes application rows (not events). E4 replaces hard delete.
5. Reset clears the e-mail verification token only; the secure resume link and user notification are E3. A `pending` notification record is written; **nothing is sent in E1**.
6. **Dealer approval gate:** `gov_transition_registration('approve')` does not check dealer document/verification completeness (today the dealer approval service does). Do not wire dealer approval to it until that gate exists.
7. Second-approver, re-authentication and break-glass flows are registry flags only (E5). `lift_ban` is refused by the database in E1.
8. Login lockout (your decision 2) is not in E1 as defined. `user_auth` already has `login_attempts` / `lock_until` while `accountLockout.js` uses an in-memory map; reuse them.
9. `adminWriteCoverage.mjs` is approximate: 47 write routes matched, 0 use the registry, 2 lack an explicit guard (`POST /alerts/:id/read`, `/alerts/read-all`).
10. Local data only; replay of repository migrations plus seed data, not the hosted database.

## 7. Rollback procedure
1. Back up the database; export `account_status_events` if it holds evidence.
2. Run `supabase/rollbacks/20261209120000_gov_transition_functions.down.sql`, then `…110000_gov_backfill.down.sql`, then `…100000_gov_lifecycle_core.down.sql`.
3. Verify no `gov_*` functions, no governance tables, no `access_state`/`deletion_state`, and the legacy checksum query matches the pre-migration value.
4. No application rollback needed in E1.

## 8. E1 acceptance assessment
| Criterion | Status |
|---|---|
| Migrations apply, roll back, re-apply locally; re-runnable | Met (LOCAL-DB, checksum-verified) |
| Backfill dry-run and idempotent apply | Met |
| Transition functions: valid/invalid/idempotent/reason rules | Met (58/58) |
| Concurrency, interrupted operation, failed audit write | Met for the listed scenarios |
| Permission registry and guard, role × permission matrix | Met (UNIT 11/11) |
| Legacy field synchronised transactionally | Met inside the new functions; **not met system-wide until E2** (risk 1) |
| Hosted behaviour, browser journeys, notification delivery | Not tested / outside E1 |
E1 is implemented and evidenced on the local database with the interim gaps above. It is not wired to the application, not applied to hosted databases, and not production-ready.

## 9. Decisions requested before E2
(a) Schedule the lockout slice as E2a or after E2? (b) Retire or wrap `kayard_identity_set_status` in E2? (c) Confirm dealer approval stays in the dealer approval service and calls the registration transition only after it passes. (d) Authorise E2.
