# Admin Governance — Revised Implementation Plan (v2, for review before Stage E)

Basis: static code audit (CODE-READ only) plus the owner's binding decisions of 2026-12-07. **No implementation, migration, test or integration in this plan has been executed.** Nothing is deployed; nothing is applied to hosted Supabase; no registration policy is activated.

## 0. Pre-flight (user's machine, read-only)
`git status --short`, `git branch --show-current`, `git log --oneline -5`, `git remote -v` in `C:\Users\hp\Desktop\KAYARD-KE`. Work on a new branch from `origin/main`. No reset/clean/rebase/force-push/branch deletion/worktree pruning. The cloud tree is a copy with no `.git`.

## 1. Database changes (additive, re-runnable, timestamps after `20261208170000`)
| # | Migration | Contents |
|---|---|---|
| M1 | `…_gov_lifecycle_core` | `registration_applications` (id, user_id, business_id nullable, kind [personal, dealer, inspector, garage, other], attempt_no, prior_attempt_id, state CHECK in the 6 registration states, submitted_at, decided_by/at, decision_reason, snapshot jsonb); **partial unique index** one open attempt (`draft`,`pending_review`,`correction_required`) per (user_id, kind); `users.access_state` (CHECK active/suspended/banned/deactivated, default `active`) and `users.deletion_state` (CHECK none/…); `account_restrictions` (user_id, kind, scope jsonb, starts_at, ends_at, review_at, reason, evidence_ref, lifted_*); `account_status_events` (append-only: lifecycle, from, to, action, actor, reason, correlation_id, outcome, scope, created_at) |
| M2 | `…_gov_backfill` | Idempotent backfill from legacy columns per the mapping in the lifecycle doc; dry-run function that reports counts and any unmappable rows **before** writing; legacy columns untouched |
| M3 | `…_gov_transition_functions` | RPCs `gov_transition_registration`, `gov_transition_access`, `gov_request_deletion`, each `SECURITY DEFINER`, row-locked, idempotent, writing the event row; trigger keeping legacy `users.status`/`is_banned`/`deactivated_at` in sync (compatibility) |
| M4 | `…_gov_deletion` | `account_deletion_requests` (retention check result jsonb, decision, anonymised_at), `gov_anonymise_user` RPC (PII replacement, re-point retained rows to tombstone), permanent delete only through a clean retention check |
| M5 | `…_gov_policy_versions` | `registration_policy_versions` (version, preset CHECK open/approval/paused, effects jsonb, active, reason, created_by, created_at) with one active row; seeded from the current onboarding settings **as inactive proposal**; activation only by the owner via the API |
| M6 | `…_gov_privileged_access` | `privileged_access_requests` (requester, approver, role/permission, state, reason, break_glass bool, review_state, reviewed_by), `permission_changes` (append-only) |
| M7 | `…_gov_immutability` | triggers rejecting UPDATE/DELETE on `account_status_events`, `permission_changes`, and (after review of existing writers) `audit_logs` |
Revoke client-side EXECUTE/WRITE on all new functions and tables, following the pattern of `20261208130000/140000`. Every migration ships with a documented rollback script (drop new objects only; legacy columns are never dropped) and runs first on the local Postgres 54329 only.

## 2. Backward compatibility strategy
Phase 1 add and backfill; Phase 2 dual-write through the transition functions while old readers use the synced legacy columns; Phase 3 migrate readers (Users list, AdminSellers, `protect`) to the new state; Phase 4 (separate approval, later) decide whether to retire legacy columns. Public API shapes (`/admin/users`, `toggle-ban`) stay valid; `toggle-ban` becomes a thin wrapper that requires `reason` (400 without), and routes dealer targets to the dealer workflow.

## 3. Backend changes
- `backend/services/accountLifecycle.service.js` (single transition entry point), `registrationApplication.service.js`, `accountDeletion.service.js`, `privilegedAccess.service.js`, `registrationPolicy.service.js` (presets), `config/adminPermissions.js` + `requireAdminPermission`.
- New endpoints under `/api/admin/accounts/:id/…`: `registration/{approve,reject,request-correction,reset}`, `access/{suspend,unsuspend,ban,lift-ban,deactivate,reactivate}`, `deletion/{request,approve-anonymise,approve-delete,decline}`, `GET :id/governance` (profile, history, restrictions, sessions, notification state), `POST …/resend-verification`, `POST …/password-reset` (uses the existing secure flow, never sets a password), `POST …/unlock` (requires moving lockout to a database table first).
- `protect` enforces `access_state` and restriction scopes; seller, bidding and finance guards read the scope flags.
- Session revocation on suspend(login blocked)/ban/deactivate: token-version bump + `RefreshToken.revokeAllForUser`.
- Notifications: each transition declares its template; delivery status recorded from the communication gateway (`queued`/`delivered`/`failed`/`unverified`), shown to the admin, with a resend action.
- Failed-audit handling: transition and event row are in **one transaction**, so there is no "committed but unaudited" state for lifecycle actions; the legacy `auditAfterCommit` stays for non-lifecycle writes.

## 4. Policy presets (decision 2)
Presets: **Open Registration**, **Approval Required**, **Paused**. Invitation Only is documented as future and **not selectable** until invitation infrastructure exists and is tested.
| Preset | Personal | Dealer/business | Inspector/professional | Existing accounts | Review | Publishing/privileged |
|---|---|---|---|---|---|---|
| Open | register immediately, email verification still required for protected actions | application still requires verification + documents | own verification process | unchanged | none for personal | unchanged; dealer publishing needs verification |
| Approval Required | register as `pending_review`, no protected actions until approved | same, plus review | same | unchanged | admin review | privileged ops blocked until approved |
| Paused | new registrations refused (`403 REGISTRATION_PAUSED`) | new applications refused | new applications refused | **unchanged, can sign in** | pending ones remain reviewable | unchanged |
No preset bypasses verification, authorisation, legal or security controls, and none creates per-user role overrides. Policy publish = proposal → impact summary (counts of affected pending items) → confirmation → mandatory reason → new version → audit; a restore creates a new version from an older one. Owner only. The existing seven fields remain readable for compatibility until Phase 3.

## 5. Frontend workflow changes
Users workspace: real summary counts for each lifecycle (active, pending review, correction required, suspended, banned, deactivated, deletion pending, needs attention), lifecycle filters answered by the server, compact row menu with **View**, account governance drawer (Overview, Registration, Verification & documents, Access, Roles & permissions, Linked businesses, Security & sessions, History, Communications), confirmation dialogs capturing reason (and evidence/notes where required), disabled-state explanations, destructive actions visually separated. Dealers workspace: same drawer with business identity, verification, commercial status and the existing suspension request flow. Policy page: single primary selector, per-preset consequence summary, account-type matrix, version history, Save & Publish with impact confirmation. KAYARD navy/teal/white/mint tokens; focus management and keyboard operation; verified at 320/360/390/430, tablet and desktop.

## 6. Permission matrix
See `docs/security/ADMIN-RBAC-AND-PERMISSION-MATRIX.md` (v2): one permission per action, second-Super-Admin approval, break-glass, last-Super-Admin guard.

## 7. Revised Stage E scope (what is built first, in order)
E1 migrations M1–M3 + permission registry (local DB only). E2 access lifecycle (suspend/unsuspend/ban/lift/deactivate/reactivate) + session revocation + scope enforcement. E3 registration lifecycle incl. reset/reapply and correction. E4 deletion lifecycle (anonymise default, retention gate). E5 privileged access, break-glass, last-Super-Admin guard. E6 policy presets. Then UI (F), notifications/audit hardening (H), tests (I), certification (J). Each slice is delivered with its own tests before the next starts.

## 8. Risks
| Risk | Mitigation |
|---|---|
| Backfill misclassifies existing users | dry-run report first; legacy columns untouched; rollback script; local-DB rehearsal |
| Hosted schema differs from migrations | preflight comparison before any hosted apply (separate authorisation) |
| Dual state drifts | single transition function + sync trigger + consistency test comparing legacy and new columns |
| Concurrency / double clicks | row lock + idempotent actions + test with parallel calls |
| Dealer bypass through generic endpoints | refuse dealer targets; test every generic route |
| Anonymisation breaks reports/FKs | tombstone identity; retained rows re-pointed; integration test over finance/escrow/dispute joins |
| Lockout move to DB changes login behaviour | separate slice with its own tests; unlock action only after |
| Large `adminRoutes.js` | new routes in new modules; existing handlers edited minimally |

## 9. Test plan
Unit: every transition (valid and invalid), reason requirements, idempotency, last-Super-Admin guard. Integration (local Postgres): migrations up/down/up, backfill, retention check, anonymisation joins, concurrent approvals, interrupted operation recovery (kill between steps, verify no half state), failed-audit-write (event insert failure rolls the transition back). Security: unauthenticated, wrong role, each staff role × every new endpoint, self-escalation, second-approver rule, break-glass, direct API calls vs hidden buttons, banned/suspended sessions rejected, refresh tokens revoked, reset does not touch passwords or access state, duplicate registration blocked. Account types tested separately: personal, dealer, inspector/professional, admin, Super Admin. Browser (Playwright, local stack only): admin opens an application → requests correction → applicant resubmits → approve/reject; reset registration; suspend/unsuspend; ban/lift; deletion request → anonymise; policy publish; at 320/360/390/430/tablet/desktop.

## 10. Independent certification criteria
(1) all migrations apply, roll back and re-apply locally; (2) all new and existing tests pass, with raw output stored in `docs/testing/ADMIN-GOVERNANCE-END-TO-END-RESULTS.md`; (3) no admin write route without a registered permission (route-enumeration test); (4) every transition produces exactly one event row and one notification record; (5) no financial/audit/dispute/escrow row lost after anonymisation; (6) browser journeys pass at all viewports; (7) every item labelled UNIT / INTEGRATION / LOCAL-LIVE / BROWSER / NOT TESTED; (8) hosted behaviour explicitly marked NOT VERIFIED until separately authorised; (9) a reviewer other than the implementing session re-runs the suite from a clean checkout.

## 11. Rollback and recovery
Per-migration rollback scripts; feature flag `GOVERNANCE_LIFECYCLE_V2` gating new endpoints and readers, so code can be deployed dark; transition functions are replay-safe; nightly dry-run consistency check between legacy and new columns; restoring a policy version is a new version, never an edit.

## 12. Items needing your explicit confirmation before Stage E
a. Retain `users.status` as a synced legacy field during migration (plan above) rather than dropping it.
b. Lockout moved to a database table (needed for admin unlock) — approve as an included slice or defer unlock.
c. `lift ban` requiring a second reviewer (proposed) or Super Admin alone.
d. Break-glass available to the platform owner only, or any Super Admin.
