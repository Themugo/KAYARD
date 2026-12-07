# Admin RBAC and Permission Matrix — current state and proposal (Stage C)

## Current model (CODE-READ)
- Roles (`config/roles.js` hierarchy): user, individual_seller, dealer, ghost_checker, moderator, ad_manager, marketing, escrow_officer, technical_support, hr, accounts, admin, superadmin; virtual `webhoist` (platform owner, bypasses checks).
- Permission keys in `PERM` plus per-user `granted_permissions` / `revoked_permissions`; staff "levels" (owner-defined sets).
- Enforcement mix: router-level `protect, adminOnly`, `authorize(...)`, `allowRoles(...)`, `requirePermission(PERMISSIONS.X)`, `ownerOnly`, `protectAccount`, rank checks inline.
- Protections that exist: owner/superadmin immutability, no self-ban/self-delete, assignable-permission catalogue, role eligibility for permissions, rank boundary on ban, dealer actions requiring Super Admin.

## Gaps
Scattered role-name checks; permission changes lack mandatory reason/history table; no privileged-access request flow; no "last Super Admin" guard found; no per-action permission for suspend/reinstate/reset/deletion review.

## Proposed central registry (`backend/config/adminPermissions.js`)
| Permission | admin | superadmin | owner | Notes |
|---|---|---|---|---|
| `users.view`, `personal_accounts.view` | ✔ | ✔ | ✔ | |
| `account.edit_basic` | ✔ | ✔ | ✔ | no role/email on protected |
| `registration.approve/reject/request_info` | ✔ | ✔ | ✔ | |
| `registration.reset` | ✔ (eligible only) | ✔ | ✔ | blocked when financial records exist |
| `account.suspend` / `account.reinstate` | request (dealers) | ✔ | ✔ | keeps existing separation of duties |
| `account.ban` / `account.ban_review` | personal only | ✔ | ✔ | |
| `account.deactivate`, `account.archive` | — | ✔ | ✔ | |
| `account.deletion.review` / `account.delete` | — | ✔ | ✔ | after retention check |
| `dealer.verification.manage`, `dealer.status.manage`, `dealer.terms.configure` | per `dealerDecisionAuthority` | ✔ | ✔ | |
| `staff.manage`, `permissions.grant/revoke` | — | ✔ (non-privileged) | ✔ | mandatory reason |
| `privileged.grant` | — | — | ✔ + second approver + recent re-auth | notification to all owners |
| `policy.manage` | — | — | ✔ | versioned |
| `audit.view` / `reports.export` | scoped | ✔ | ✔ | |
Rules: backend enforces every permission independently; the UI only hides. A single `requireAdminPermission(key)` middleware replaces ad-hoc role comparisons route by route; a test iterates every route in `getRoutes.snapshot.txt` against the matrix.

## Test plan
Role × permission matrix test (every admin route × every staff role), self-escalation attempts, privileged grant without second approver, last-Super-Admin removal, direct API calls bypassing UI, tenant isolation for dealer teams.

---
## REVISION v2 (owner decisions, 2026-12-07)
Each lifecycle action has its **own** permission key (no shared "manage users"): `registration.approve`, `.reject`, `.request_correction`, `.reset`; `account.suspend`, `.unsuspend`, `.ban`, `.ban_lift`, `.deactivate`, `.reactivate`; `account.deletion.request`, `.anonymise`, `.delete_permanent`; `policy.manage`; `permissions.grant`, `.revoke`; `privileged.grant`, `.approve`, `.break_glass`.
- Reset registration: admins with `registration.reset` and Super Admins.
- Dealer suspend/unsuspend: only through the existing request + Super Admin decision; generic endpoints refuse dealer targets.
- **Privileged grants / Super Admin elevation:** request by an authorised Super Admin (or the owner), **approval by a second authorised Super Admin** (never the requester), recent re-authentication on both, mandatory reason, notification to all Super Admins/owners, append-only record.
- **Break-glass** (no second Super Admin available): strong re-authentication, mandatory justification, explicit high-risk confirmation, immediate security notification, immutable audit record, and an **independent post-hoc review task** that stays open until a different Super Admin/owner closes it; break-glass events are flagged in the audit view.
- **Last active Super Admin guard:** suspend, ban, deactivate, demote, anonymise and delete are refused at the transition function and at the role-change function (`409 LAST_SUPER_ADMIN`), counted inside the same transaction to avoid races.
- Enforcement is one middleware `requireAdminPermission(key)` backed by one registry; a test enumerates every route in `backend/tests/journeys/getRoutes.snapshot.txt` and fails if an admin write route lacks a registered permission.
