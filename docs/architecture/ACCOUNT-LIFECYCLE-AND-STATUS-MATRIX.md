# Account Lifecycle and Status Matrix — REVISED (v2, after owner decisions of 2026-12-07)

Status: **approved architecture, not yet implemented.** Evidence behind it is a static code read (see the audit); nothing here has been executed.

## 1. Three independent lifecycles (binding decision 1)
`users.status` is **not** extended to carry all meanings. It stays as the legacy gate (pending/approved/rejected/suspended) during migration and is *derived and maintained* from the three new sources of truth below, so existing readers (`protect`, Users list, dealer workflow) keep working.

| Lifecycle | Source of truth (new) | States |
|---|---|---|
| **Registration / application** | `registration_applications` (one row per attempt) | `draft`, `pending_review`, `correction_required`, `approved`, `rejected`, `reset_for_reapplication` |
| **Account access** | `users.access_state` (+ `account_restrictions` row for metadata) | `active`, `suspended`, `banned`, `deactivated` |
| **Deletion** | `account_deletion_requests` + `users.deletion_state` | `none`, `deletion_requested`, `pending_approval`, `anonymised`, `permanently_deleted` (tombstone) |

Legacy mapping used by the backfill and the compatibility view: `users.status` pending→pending_review, approved→approved, rejected→rejected, suspended→access `suspended`; `is_banned=true`→access `banned`; `deactivated_at is not null`→access `deactivated`; `deleted_at is not null`→deletion `anonymised` only after review (never assumed).

## 2. Transition tables
Every transition: runs inside one DB transaction (RPC), locks the target row (`FOR UPDATE`), is idempotent (same action + same current state returns `changed:false`), writes an append-only `account_status_events` row with a correlation id, and returns the server-confirmed state. Invalid transitions return `409 INVALID_LIFECYCLE_TRANSITION`. Reasons below are **mandatory** unless marked optional.

### 2a. Registration lifecycle
| From | Action | To | Actor | Reason | User notified |
|---|---|---|---|---|---|
| (none) | start | draft | applicant | – | – |
| draft | submit | pending_review | applicant | – | yes (receipt) |
| pending_review | approve | approved | admin / superadmin (`registration.approve`; dealers per `dealerDecisionAuthority`) | optional | yes |
| pending_review | request correction | correction_required | admin / superadmin (`registration.request_correction`) | yes (what to fix) | yes |
| correction_required | resubmit | pending_review | applicant | – | – |
| pending_review / correction_required | reject | rejected | admin / superadmin (`registration.reject`) | yes | yes |
| draft / pending_review / correction_required / rejected | **reset registration** | reset_for_reapplication, **then a new `draft` attempt row** linked to the same user, business and original attempt | admin / superadmin (`registration.reset`) | yes + optional evidence/notes + explicit confirmation | yes (with secure resume link; failure shown to admin with a resend path) |
| approved | (no reset through this lifecycle; use correction process) | – | – | – | – |
Reset rules: original rows and decision history preserved; **no new user, business or registration identity is created** (the new attempt reuses `user_id`, `business_id`); partial unique index allows **one open attempt per (user, kind)**; open registration/verification tokens revoked; password untouched; **reset never changes access state** (a banned, suspended or deactivated account stays so); blocked with a clear message if the identity has financial, escrow, dispute or transaction records *and* the applicant is `approved`.

### 2b. Account access lifecycle
| From | Action | To | Actor / permission | Reason | Extra | Sessions |
|---|---|---|---|---|---|---|
| active | suspend | suspended | `account.suspend` (personal: admin+superadmin; **dealers: only via the existing suspension request → Super Admin approval**) | yes | scope flags (login / publish / sell / bid / financial), optional end + review date | revoke if login blocked |
| suspended | unsuspend | active | `account.unsuspend` (dealers: existing reinstatement flow) | yes | restores only what was valid before | – |
| active / suspended | ban | banned | `account.ban` | yes + evidence reference + explicit confirmation | – | **always revoke** access + refresh tokens |
| banned | lift ban | active (or suspended if a suspension was in force) | `account.ban_lift` (Super Admin or a second reviewer) | yes | independent review recorded | – |
| active / suspended | deactivate | deactivated | `account.deactivate` (Super Admin) | yes | – | **revoke** |
| deactivated | reactivate | active | `account.reactivate` (Super Admin) | yes | – | – |
Protected identities (platform owner, Super Admin, **the last active Super Admin**) refuse suspend/ban/deactivate/delete/demote.

### 2c. Deletion lifecycle
| From | Action | To | Actor | Reason | Notes |
|---|---|---|---|---|---|
| none | request deletion | deletion_requested | the user or admin (`account.deletion.request`) | yes | account may be frozen (access `deactivated`) while pending |
| deletion_requested | submit for approval + run retention check | pending_approval | system | – | checks financial records, escrow, disputes, legal holds, audit requirements, ownership relations, transaction dependencies; result stored |
| pending_approval | approve **anonymise** (default) | anonymised | Super Admin (`account.anonymise`) | yes | PII replaced; financial/audit/dispute/transaction rows retained and re-pointed to the tombstone identity |
| pending_approval | approve **permanent delete** | permanently_deleted | Super Admin (`account.delete_permanent`) | yes + second confirmation | **only** if the retention check is clean; fails closed if it cannot be completed |
| pending_approval | decline | none | Super Admin | yes | user notified |
No cascade deletion of financial, regulatory, transaction, dispute or audit evidence under any path.

## 3. Account-type coverage
Personal, dealer (separate business identity, existing verification + suspension workflow retained), inspector / garage / professional (own application kinds in `registration_applications.kind`, no inherited dealer permissions), admin staff and Super Admin (never created by public registration; privileged workflow in the RBAC document).

## 4. Dealer alignment
Dealer suspension / reinstatement keep the request → Super Admin decision tables unchanged. Generic user endpoints (`toggle-ban`, deactivate, `/staff/:id {isBanned}`) are changed to **refuse dealer targets** with `409 USE_DEALER_SUSPENSION_WORKFLOW`, and the dealer decision writes the access lifecycle only through the same transition function, so the workflows cannot disagree.
