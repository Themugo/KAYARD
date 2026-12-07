# Slice 0 — Baseline, Reconciliation and Approval Gate
Date 2026-12-07 15:30 Nairobi. **Read-only. No application code changed, no migration applied, no hosted data changed, nothing committed or deployed.**
Evidence labels: CODE-READ, LOCAL-TEST, LOCAL-BROWSER, HOSTED-READ-ONLY, HOSTED-VERIFIED, NOT-VERIFIED.

## 1. Repository baseline (real repo, via the linked computer)
| Item | Value | Evidence |
|---|---|---|
| Path | `C:\Users\hp\Desktop\KAYARD-KE` (mounted as `mnt/KAYARD-KE`) | CODE-READ |
| Branch / HEAD | `feat/dealer-staff-e1-20261210` @ `0103eb314` "Dealer staff E1…" | CODE-READ |
| Remote | `origin` = github.com/Themugo/KAYARD.git; branch also exists as `origin/feat/dealer-staff-e1-20261210` (whether it points at `0103eb314` was not compared) | CODE-READ |
| `origin/main` | `6d54a0fbd` (Hero R2, #289). Branch is **1 commit ahead, 0 behind** | CODE-READ |
| Working tree | `git status --short` returned empty: clean (tracked and untracked) | CODE-READ |
| Worktrees | main + 3 old worktrees on `C:/Users/hp/Desktop/KAYARD-hero-push`, `-homepage-r2`, `-homepage-ref`, all marked *prunable* (folders missing). **Not pruned.** | CODE-READ |
| Ignored files / local branches in full | NOT-VERIFIED (long listing; not needed for this gate) | NOT-VERIFIED |
| Correction | My earlier note "last known branch `hero-r2-photography`" is superseded: you have since moved to the E1 branch and committed E1. | |

## 2. Local stack health
Local Postgres 16 `core_e` (127.0.0.1:54329) and API :5055 respond `database: ok` after restart (container had recycled; data dir untouched). LOCAL-TEST. This is the cloud workspace copy, not your Windows machine. Vite not running.

## 3. Packages found and reconciliation
| Work item | Reported | In your real repo | Verified | Action |
|---|---|---|---|---|
| Dealer staff E1 (invites, delivery state, approval gate, cancel, reasons) | Complete | **Present**: commit `0103eb314`; `dealerStaffE1.live.mjs`, migration `20261210100000_dealer_invitation_delivery_state.sql` present; `requireApprovedDealer` used 15x in `dealerPlatformRoutes.js` | LOCAL-TEST in cloud copy only (59/59 live, 11 Jest suites, Vitest). Not re-run in your repo. Full backend Jest **NOT-VERIFIED**. | Preserve. Re-run suites in your repo. |
| Governance lifecycle E1 (registration_applications, account_status_events, transition functions) | Designed + local migrations | Migrations `20261209100000/110000/120000` present in your repo | Rehearsed locally. **Known defect**: backfill marks never-submitted dealers `pending_review` (38 vs 11 real). Hosted: tables absent. | Preserve; correct backfill (new migration, not edit). |
| Governance audit docs | Delivered | Present (`ADMIN-CONTROL-CENTRE-FULL-AUDIT.md` etc.) | CODE-READ | Preserve. |
| Dealer queue F1 (draft state, duplicate flag, friendly messages) | Complete | **ABSENT**: `dealerQueueF1.live.mjs` missing; `applicationStage` count = 0 in `dealerApproval.service.js` | LOCAL-TEST in cloud copy: live 7/7, Vitest 352/352, tsc clean | Not yet committed by you. Needs your copy-and-commit step. |
| Policy Phase A–B docs | Delivered | **ABSENT** (`UNIFIED-REGISTRATION-POLICY-ARCHITECTURE.md` missing) | CODE-READ | Same. |
| Dealer application history | Proposed | Not implemented | — | Implement if approved (Slice 2). |
| Owner-only deletion / withdraw / reset | Required | **Not implemented**; admin hard-delete exists (section 9) | CODE-READ | Correct (Slice 4). |
| Admin policy consolidation | Proposed | Not implemented | — | Implement if approved (Slice 5). |
Cloud copy therefore = your repo + F1 + Phase A–B docs. Both zips (`…ADMIN-GOVERNANCE-F1…`, `…POLICY-PHASE-AB…`) contain them.

## 4. Policy control inventory (summary; full table in `docs/audits/UNIFIED-ONBOARDING-POLICY-INVENTORY.md`)
12 policy-bearing controls found among 45 admin files with selects; the rest are filters (CODE-READ). Live stored policy is only two `system_settings` rows: `onboarding_policy` and `dealer_paperwork_policy`.
Hosted values (HOSTED-READ-ONLY): onboarding_policy rev 2 with `dealerOnboardingMode=approval_required`, `dealerDecisionAuthority=admins`, `listingDecisionAuthority=admins`, `privateSellerRegistration=enabled`; **no** `privateSellerPackageMode`; **no** paperwork row (nothing required).
This prompt's list also asks for controls beyond the two stores (auctions, finance, partner onboarding, staff permissions). Those are enforced in code with no admin control (CODE-READ, see inventory section 2). A policy-domain-by-domain table for domains 6, 7, 9 and 10 is **not yet written** (NOT-VERIFIED); it will be Slice 0 addendum if you want it before approving.

## 5. Policy conflicts (top items; full matrix in `ADMIN-DROPDOWN-DUPLICATION-AND-CONFLICT-MATRIX.md`)
C-1 label says dealers publish after submitting verification, gate refuses inventory writes until approval (CODE-READ `dealerVerification.js`). C-2 hosted stores `approval_required`, code reads it as self-onboarding. C-3 three overlapping approval-authority gates. C-4/C-5 ignored and unimplemented options. C-9 hosted requires no documents. C-13 dealer state split across four stores.

## 6. Onboarding journeys and defects (CODE-READ unless stated)
| Journey | Path | Gate / defect |
|---|---|---|
| Personal registration | `POST /api/v1/auth/register` → users | Open; email verification before seller actions. `privateSellerRegistration` is not read. |
| Dealer registration | same, role=dealer + businessName + location | Blocked if `dealerOnboardingMode=closed` or policy unreadable (503). Duplicate email 409; identical normalised business name blocked **locally only** (hosted lacks the index, HOSTED-READ-ONLY). Phone not unique: same person can open a second dealer account with a business-name variant (reproduced LOCAL-TEST). |
| Business profile | `PUT /api/dealer/onboarding` | Creates `dealers` row; `POST /application` blocked when closed. |
| Verification submit | `/api/verification/submit` | Single `dealer_verifications` row per user; resubmission overwrites, so **no history**. |
| Correction / withdraw / reset / resubmit | none for owner | **Gap**: no owner withdraw, no owner reset; admin-side info request exists. |
| Approval / rejection | `/api/admin/users/:id/approve-dealer`, verification routes | Server blocks unsubmitted (409). F1 fixed the UI (cloud copy only). |
| Suspension / ban / reactivation | verification routes + suspension request workflow; `toggle-ban` | Suspension request + Super Admin approval preserved. Ban/unban single-actor today; second-person ban-lift **not implemented**. |
| Staff invitation | `/api/dealer-platform/team/*` | E1 fixed (committed). |
| Professional accounts | provider governance routes | Separate verification route (premises/alternative); not consolidated. |
What stops a dealer: closed mode; unverified email; no verification row (all dealer routes 403 "Dealer verification required"); pending/under_review (read + profile only); rejected/suspended/banned. Publishing and inventory writes need `approved`.

## 7. Owner-rights violations (CODE-READ)
| Endpoint | Problem |
|---|---|
| `DELETE /api/admin/users/:id` (adminRoutes ~1562, `authorize("superadmin")`) | Admin-initiated account deletion. Has a retained-record preflight (`inspectAccountDeletion`, fails closed) and refuses superadmin/self, but is **not** owner-initiated, not role-limited to non-dealers, no recent-auth check seen. Conflicts with the owner-only rule. |
| Owner self-deletion | **No endpoint exists** (grep found none). Owners cannot exercise the right. |
| Owner withdraw / reset / resubmit | None exist. |
| E1 governance transition functions | Whether `gov_transition_registration` enforces owner-only for withdraw/reset in SQL has **not been checked** (NOT-VERIFIED); to be read in Slice 1. |
**Existing-requirement conflict to resolve:** your memory-recorded decision (2026-12-07 earlier) says "Reset registration allowed for permissioned admins and Super Admins". This prompt says reset is **owner-only** and admins must not reset on the owner's behalf. I have not chosen; see decision D-1.

## 8. Lifecycle gaps
No `withdrawn`/`superseded` states; E1 has `reset_for_reapplication` but no owner trigger. Partial unique index "one open per (user, kind)" exists locally but is keyed on user, not business. No revision number or supersession chain wired to the live submit path (live path still overwrites `dealer_verifications`). Backfill defect above. `users.status` consumers not fully enumerated (NOT-VERIFIED).

## 9. Admin route and navigation inventory
Sidebar already has **7 groups** (`command-centre, marketplace, accounts-onboarding, finance, customer-care, growth, platform-security`); AdminView hosts 12 modules; 47 admin page files; `adminRoutes.js` has ~80 route handlers (CODE-READ). The prompt asks for 8 groups (adds Partners & Operations). Full route-to-navigation mapping exists in `docs/audits/ADMIN-NAVIGATION-AND-FUNCTIONALITY-MAP.md` (from the earlier audit) but has not been re-checked against the branch (NOT-VERIFIED). Known duplicates: onboarding policy page mounted in two places.

## 10. Database migration gaps and risks
Repo has 246 migrations, 8 rollback files. Hosted latest applied `20261…` is `20260922060457`, so **123 repo migrations are unapplied on hosted** (HOSTED-READ-ONLY). Hosted lacks `dealers_business_name_unique`, `uq_dealers_user_canonical`, `registration_applications` (HOSTED-READ-ONLY). Hosted contains 2 pending dealer accounts sharing a phone and name, neither submitted, plus one orphan dealer row. Risks: applying governance migrations to hosted requires a reconciliation runbook first; unique indexes need data reconciliation before enforcement; E1 backfill defect would mislabel hosted pending dealers if applied as-is.
Other gaps: audit writes use `auditAfterCommit` (post-commit, can be lost, CODE-READ); no notification outbox for governance events (a `chat_message_outbox` exists, unrelated); login lockout is **in-memory per IP** (`accountLockout.js`), not durable, not per-account; `requireAdminPermission` registry not wired to the 47 write routes.

## 11. Target architecture
As proposed in `UNIFIED-REGISTRATION-POLICY-ARCHITECTURE.md`, `DEALER-APPLICATION-LIFECYCLE.md`, `OWNER-AND-ADMIN-PERMISSION-MATRIX.md`: versioned `policy_versions` with atomic activation and preview; document catalogue + requirement assignments (stable id, applies-at stage, account types, effective date, version); one open application per business with revision/supersession; owner-only operations; one permission registry; outbox for audit and notifications. Required docs list in this prompt (13 files under `docs/governance/`) will be created slice by slice; this file is the first.

## 12. Slice plan
0 this report. 1 Governance foundations (fix backfill, wire permission registry, transition matrix, transactional audit). 2 Identity + application history (business id, revisions, supersession, duplicate review). 3 Onboarding (progressive registration, catalogue-driven requirements, submit/correct/resubmit). 4 Owner rights (withdraw, reset, deletion request, anonymisation, remove admin delete). 5 Policy engine. 6 Review queue (F1 plus one-row-per-business). 7 Staff E1 certification in your repo. 8 Navigation (8 groups, route map). 9 Security (privileged grants, second-person ban-lift, durable lockout, session revocation). 10 Certification. Each slice ends with files, migrations, tests run, results, risks, rollback, verdict.

## 13. Tests needed to establish the baseline (not yet run in your repo)
`npm run test:jest` (backend, full), `npx vitest run`, `npx tsc --noEmit`, `npm run lint`, production build, `dealerStaffE1.live.mjs` against a local DB, and a schema diff of local vs hosted (read-only). Node version per `engines` (cloud copy ran Node 22.23.5; whether that matches your required version was not checked).

## 14. Approval table
| # | Decision | Recommendation | Source of rule | User approval |
|---|---|---|---|---|
| 1 | Initial registration preset | Open Registration | New (hosted currently `approval_required`) | **Yes** |
| 2 | Initial documents | None mandatory at registration; configurable later stages | New | **Yes** |
| 3 | Draft inventory | Permit where policy allows | New | **Yes** |
| 4 | Public publishing gate | Independently configurable; default after approval (today's enforcement) | New | **Yes** |
| 5 | Duplicate phone | Flag for review, never auto-merge | Existing (this prompt + earlier plan) | Confirm |
| 6 | Resubmission | New revision supersedes previous open revision | Existing (earlier prompts) | Confirm |
| 7 | Owner-only withdraw/reset | Enforce | **Conflicts** with your recorded earlier decision allowing admin reset | **Yes — D-1** |
| 8 | Owner-only account deletion | Enforce | Existing | Confirm |
| 9 | Deletion default | Anonymise subject to retention | Existing (recorded) | Confirm |
| 10 | Admin hard-delete | Remove generic admin account deletion (all roles) | Existing + new | Confirm (D-2: dealers only vs all) |
| 11 | Invitation Only | Defer | Existing (recorded) | Confirm |
| 12 | Bid suspicious-queue | Keep honest not-provisioned state | Existing | Confirm |
| 13 | Hosted migrations | None without separate authorisation | Existing (recorded) | Confirm |
| 14 | Retention periods | Policy decision, not invented | New | **Yes** |
| 15 | Break-glass, second-person ban-lift, durable lockout | As recorded 2026-12-07 | Existing (recorded) | Confirm scope for Slice 9 |

**STOP — awaiting your approval before Slice 1.**
