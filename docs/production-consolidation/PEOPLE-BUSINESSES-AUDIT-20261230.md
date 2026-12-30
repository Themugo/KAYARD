# People & Businesses audit and approval-ready plan — 2026-12-30

Status: **audit only. No implementation, no hosted changes.** Evidence is from reading current code on main e34ba79c0; it is not verified against hosted data or by browser. Design input: `docs/people-businesses/DESIGN-HANDOFF-20261229.md`.

## 1. What exists today

| Area | Current behaviour (code) | Gap |
|---|---|---|
| Account model | `user` (personal: buys and sells), `dealer` (approval gate), staff roles. `broker`, `individual_seller`, `buyer` retired. | Legacy tables/columns (private seller capability, legacy `Dealer` rows for personal sellers) still exist; one-time dealer approval then listing release (`approveDealer` → `releaseHeldListings`). |
| Unverified/incomplete accounts | Migration `20261214100000_unverified_account_lifecycle.sql` provides a purge that sweeps foreign keys generically. | **Not applied on hosted** (hosted is behind the repo, see HOSTED-READONLY-AUDIT). No evidence it runs in production. |
| Hard delete | `DELETE /api/admin/users/:id` is superadmin only and passes `inspectAccountDeletion` (`backend/utils/accountDeletionGuard.js`), which refuses when dependent records exist and relies on FK errors as a backstop. | The guard uses a hand-maintained table list; the unverified-purge uses a generic FK sweep. Two eligibility definitions can drift. |
| Suspend/ban/deactivate | Admin toggle routes exist (ban, deactivate). | No mandatory reason on these toggles (the auction force-end already requires one). No unified restriction record with expiry/appeal. |
| Duplicate accounts | Duplicate detection exists only for **vehicles** (`duplicateController`). Email is normalised in the app, but the database unique constraint on email is case-sensitive and no `lower(email)` unique index was found; **phone has no uniqueness constraint**. | No duplicate-account detection, no merge workflow. |
| Business (dealer) ownership | Dealer rows tied to owner user; team membership via `dealerWorkspace`/`dealerWorkspaceAccess`; non-owners get the team workspace. | No admin view of ownership transfer, no ownership-history record (not verified further). |
| Registration | Dealer application, verification and approval are one-time; fail-closed. | Incomplete dealer applications have no explicit expiry/lifecycle state. |

## 2. Account lifecycle map (proposed)

`registered (unverified)` → `verified` → `active` → (`restricted` | `suspended`) → `deactivated` → `anonymised`; unverified accounts with **zero** activity may be purged after a policy window; verified or active accounts are never hard-deleted. Dealers add `application_draft` → `submitted` → `approved` (one-time) with `rejected`/`restricted` branches; approval is not repeated per listing.

## 3. Permission matrix (proposed; today most rows collapse to superadmin or `MANAGE_USERS`)

| Action | Staff able (proposed) | Reason required | Reversible |
|---|---|---|---|
| View people / businesses | admin, technical_support, hr (`MANAGE_USERS`) | no | n/a |
| Restrict / suspend | admin, superadmin | **yes** | yes |
| Approve / reject dealer | dealer-application reviewer permission | reject: yes | reject reversible |
| Merge duplicate accounts | superadmin only, two-person confirm | yes | no (needs snapshot) |
| Purge unverified, zero activity | scheduled job + superadmin trigger | policy | no |
| Anonymise | superadmin | yes | no |
| Hard delete verified/active | **never** | n/a | n/a |

## 4. Deletion eligibility matrix (proposed)

Eligible to purge only when: unverified **and** no listings, offers, bids, escrow, messages, leads, reviews, dealer membership, support tickets, audit references **and** older than the policy window. Everything else → restrict or anonymise. Eligibility should be one shared function used by both the admin guard and the purge job.

## 5. Duplicate resolution policy (proposed)

Never auto-merge on name or phone. Detect candidates by normalised email, verified phone, dealer registration number; show side by side; a superadmin merges with a recorded reason and a pre-merge snapshot; ownership of listings/bids/escrow is re-pointed in one transaction; the retired account is anonymised, not deleted.

## 6. Recommended implementation order (after approval)

1. Shared deletion-eligibility function (no behaviour change; add tests).
2. Mandatory reason + audit record on restrict/suspend/deactivate.
3. `lower(email)` unique index and an explicit phone uniqueness decision (**needs a data check first; hosted write needs per-migration approval**).
4. Read-only duplicate candidate report in admin.
5. Merge workflow with snapshot (largest risk).
6. Hosted application of `unverified_account_lifecycle` after review.

## 7. Risks and unverified items

- Hosted data was not inspected for duplicates (counts only: 9 users, 4 dealers).
- `businessOwnershipRoutes` was skimmed, not tested; ownership transfer behaviour is unverified.
- Any constraint change on live `users` may fail on existing rows; check before proposing.
