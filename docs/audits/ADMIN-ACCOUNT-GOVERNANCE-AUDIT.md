# Admin Account Governance — Audit (Stages A–B)

Date: 2026-12-07. Evidence tier for every finding: **CODE-READ** (static inspection of the tree; nothing was executed, no database was queried). Findings are leads to verify, not certified defects, until a test reproduces them.

## A. Repository preservation report

- Tree inspected: `KAYARD-KE` working copy in the cloud workspace. It has **no `.git` directory**, so the branch, commit, remote and working-tree state **could not be determined here**. The authoritative repository is `C:\Users\hp\Desktop\KAYARD-KE` (remote `Themugo/KAYARD`). Run the commands in the plan (section F) there before Stage E.
- Prior safety material present: `docs/recovery/*` (7 reconciliation reports; the verified Git bundle is referenced there). Nothing here was reset, cleaned, rebased or deleted. All work to date is additive and uncommitted by me.
- Database architecture confirmed: PostgreSQL/Supabase, 242 migrations, reached through a Mongo-compat shim (`backend/db`, models in `backend/models`). No competing database to be introduced.
- Hero R2 work (previous task) is a separate branch candidate (`hero-r2-photography`) and must not be mixed with this work.

## B. Architecture map (what exists)

| Area | Where |
|---|---|
| Admin API | `backend/routes/adminRoutes.js` (3,157 lines, guarded by `protect, adminOnly` at line 190), `adminApplicationsRoutes.js`, `adminGovernanceRoutes.js` |
| Users list | `GET /admin/users` (357); UI `src/pages/admin/AdminUsers.jsx`, `AdminSellers.jsx`, `AdminPersonalAccounts.tsx` |
| Ban | `POST /admin/users/:id/toggle-ban` (455) |
| Dealer approval | `POST /admin/users/:id/approve-dealer` (544), `verify-dealer` (1439), `services/dealerApproval.service.js` |
| Dealer suspension | request + Super Admin decision workflow: `services/dealerSuspensionRequest.service.js`, tables `dealer_suspension_requests`, reinstatement migration |
| Deactivate / delete | `PUT /users/:id/deactivate` (1608), `DELETE /users/:id` (1533, retention check `inspectAccountDeletion`) |
| Staff & permissions | `/staff*` routes (1647–2092), `config/roles.js` (role hierarchy, `PERM`, `ASSIGNABLE_PERMISSIONS`), per-user `granted_permissions` / `revoked_permissions` columns, staff levels |
| Protected identities | `middleware/protectAccount.js`, `config/owners.js` (platform owner "webhoist") |
| Onboarding policy | `services/onboardingPolicy.service.js` (7 fields), `GET/PUT /admin/settings/onboarding`, owner-only with `expectedRevision` compare-and-set; UI `AdminSettingsOnboarding.jsx` |
| Session enforcement | `middleware/auth.js` `protect`: checks token version, refresh revocation, `isBanned`, `deactivatedAt`, `status === "suspended"` on every request |
| Lockout | `middleware/accountLockout.js` |
| Audit | `utils/auditAfterCommit.js` → `audit_logs`; `GET /admin/audit-log`; Super Admin `governance/audit` |
| Notifications | `services/notification.service.js` → in-app row + `communicationGateway.service.js` for email/SMS |
| Tests | `backend/tests/regression/stage5f5RoleRouteMatrix.test.js`, `staffLevelsAndImmutability.test.js`, journeys `accountEnforcement.live.mjs`, `coreJourney.live.mjs`; browser `registration.e2e.cjs`, `applications.e2e.cjs` |

Strengths worth preserving: rank boundary on ban (owner > superadmin > admin), self-ban refusal, idempotent ban with server-confirmed state, token-version bump + refresh revocation on ban, deletion preflight + freeze + re-check with fail-closed behaviour, owner/superadmin immutability, permission grants validated against an assignable catalogue and role eligibility, dealer suspension with separation of duties, policy writes with revision CAS and owner-only authority.

## C. Operation trace (condensed)

| Operation | Roles | Endpoint | DB change | Reason captured | Audit | User notified | Reversible |
|---|---|---|---|---|---|---|---|
| Ban / unban | admin, superadmin (rank-limited; dealers need superadmin) | POST `/users/:id/toggle-ban` | `users.is_banned`; token version bump; refresh revoked on ban | **No** | Yes (no reason) | **No** | Yes |
| Approve dealer | admin, superadmin | POST `/users/:id/approve-dealer` | `users.status`, dealer records | optional `reason` | Yes | to verify | Via suspension flow |
| Dealer suspend / reinstate | admin requests, superadmin decides | dealer suspension services | `dealer_verifications`, `users.status='suspended'`, request tables | Yes (≥10 chars) | Yes | Yes (service imports `sendNotification`) | Yes |
| Deactivate | superadmin | PUT `/users/:id/deactivate` | `users.deactivated_at` **toggle** | **No** | Yes | **No** | Yes |
| Delete | superadmin | DELETE `/users/:id` | hard delete of `users` row after retention check | **No** | Yes | n/a | **No** |
| Staff role / permissions | superadmin + owner | PUT `/staff/:id`, `/staff/:id/permissions` | role, grant/revoke arrays, `is_banned` | optional | Yes | to verify | Yes |
| Onboarding policy | owner only | PUT `/settings/onboarding` | `system_settings` revision | **No** | Yes (before/after) | n/a | Manual |
| Registration reset / reapply | — | **none** | — | — | — | — | — |

## D. Defect register

Severity per the prompt. All CODE-READ; verify with a test before fixing.

### P0
None confirmed from reading. Hard-delete and the staff `isBanned` path are guarded; see P1-1/P1-2 for the closest candidates. A live permission-matrix test (Stage I) is required before this can be stated as "no P0".

### P1
1. **No Reset Registration / Reapplication workflow exists.** No route, table or UI (only an unrelated personal-account capability panel matches). Erroneous or abandoned applications cannot be corrected without direct database edits. Required by prompt section 5.
2. **Ban and suspension are conflated.** `users.is_banned` yields the message "Account suspended" in `protect` (auth.js:153), while a separate `status='suspended'` exists for the dealer/identity workflow. There is no ban reason, evidence, duration, restriction scope (login/publish/sell/bid/financial) or review date. Admin toggle also returns only "banned/unbanned".
3. **Destructive/sensitive actions take no mandatory reason.** Ban, deactivate and delete (and `/staff/:id` with `isBanned`) accept no required reason; audit rows therefore cannot say why. Policy change has no reason either.
4. **Account deletion is a hard delete with no request workflow.** `DELETE /users/:id` removes the row when the retention check passes; no soft delete, anonymisation, erasure request, cooling-off or alternative offered to the admin beyond a 409 body. No "deletion requested" state.
5. **Deactivate is a non-idempotent toggle.** A double click or stale screen inverts the intended action (the Phase-15 idempotency fix was applied to ban only). Refresh tokens are not revoked on deactivation (the per-request `deactivatedAt` check blocks API use, but refresh/session records remain).
6. **Lifecycle state is not modelled.** `users.status` holds only pending/approved/rejected/suspended; "draft", "email verification pending", "incomplete", "additional information required", "archived", "deletion requested" do not exist as states, and transitions are not enforced by one function. Other writers (`/staff/:id`, `seller-settings`, identity RPC `kayard_identity_set_status`) change state independently.
7. **Registration policy is seven independent dropdowns, not presets.** No Open / Approval Required / Invitation Only / Paused model; no invitation system found; no policy version history table beyond audit `before/after`; no impact summary or reason. Only the owner (webhoist) can change it.

### P2
8. **Account lockout is in-memory** (`accountLockout.js` `failedAttempts` Map): resets on restart, not shared across instances, and no admin "unlock" action exists.
9. **No user notification** on ban, unban, deactivation, reactivation (none in toggle-ban / deactivate). Dealer suspension does notify. Delivery state is not shown to the administrator.
10. **Users summary is incomplete and partly dealer-only:** `pendingApproval` counts dealers only; no active / suspended / requires-attention counts; status filter whitelist is pending/approved/rejected, so suspended accounts cannot be filtered server-side.
11. **Row actions are overloaded and thin:** AdminUsers shows Approve/Plan/Ban buttons; no detail drawer, history, documents, linked businesses or sessions view. AdminSellers shows Price/Save/Approve/Suspend inline.
12. **Audit write is fail-open by design** (`auditAfterCommit`): the mutation commits, then the audit insert may fail (logged, retried once for critical actions). No shared transaction; no correlation/request id; no DB-level immutability (RLS has select/insert policies, but nothing blocks UPDATE/DELETE for service-role writers). Acceptable as documented, but not "durable" in the sense the prompt requires.
13. **Role checks are scattered** (`authorize("admin","superadmin")`, `allowRoles(...)`, `adminOrSuper`, `ownerOnly`, `requirePermission(...)`, hierarchy list in `roles.js`) rather than one registry mapping action → permission. Many `adminRoutes.js` routes rely only on the router-level `adminOnly` (any staff role) plus ad-hoc checks, so each route needs verification (the existing `28-ADMIN-WRITE-AUTHORIZATION-REGISTER.md` covers part of this).
14. **No privileged-access workflow:** superadmin elevation is "owner flow only" (a comment), but there is no request/approve record, strong-auth step, mandatory reason or notification; no guard found for "last protected Super Admin".
15. **Permissions are per-user arrays on `users`** with change history only inside audit rows; no `permission_changes` table, no reason requirement, no expiry.

### P3
16. Stale doc comments (e.g. "STAGE 5F.5" notes) inside routes make the control flow hard to review; split `adminRoutes.js` into modules during Stage E.
17. Personal-accounts and Users pages duplicate status badge logic (`AdminUsers.jsx`, `AdminPersonalAccounts.tsx`).

## E. What was not done / limits

- No database or running stack was queried; no browser journey was run for this audit.
- Registration, email-verification, password-reset and session controllers (`authController.js`, `authRoutes.js`) were mapped but not traced line by line; they are Stage B continuation items.
- Dealer commercial/commission screens and inspector applications were located, not audited.
- Hosted Supabase was not touched.

## Addendum (E1, 2026-12-07) — corrections to this audit
- A database function `kayard_identity_set_status` (migration `20261207150000_stage_e_identity_status_workflow.sql`) already provides reasoned status changes, last-Super-Admin protection and approval-by-another-Super-Admin. The first audit missed it. **No backend code calls it** (only a comment in `middleware/auth.js`), and its `admin_action_requests` table is absent from the local schema. Finding P1-3 ("no mandatory reason") therefore applies to the **routes that are actually used**, not to that unused function.
- `user_auth` already has `login_attempts` / `lock_until` columns; the in-memory lockout (P2-8) can be moved onto them.
