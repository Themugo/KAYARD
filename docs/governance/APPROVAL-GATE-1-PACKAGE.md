# Approval Gate 1 — Dealer Onboarding, Lifecycle, Progressive Verification and Policy Governance
2026-12-07 15:55 Nairobi. Phases A–C complete. **No code, migration, hosted or git change was made for this gate.** Builds on (does not repeat): `SLICE-0-BASELINE-AND-APPROVAL-GATE.md`, `docs/audits/UNIFIED-ONBOARDING-POLICY-INVENTORY.md`, `ADMIN-DROPDOWN-DUPLICATION-AND-CONFLICT-MATRIX.md`, `docs/architecture/UNIFIED-REGISTRATION-POLICY-ARCHITECTURE.md`, `DEALER-APPLICATION-LIFECYCLE.md`, `docs/security/OWNER-AND-ADMIN-PERMISSION-MATRIX.md`, `docs/implementation/ONBOARDING-IMPLEMENTATION-PLAN.md`.
Evidence labels: STATIC (code), LOCAL-DB, LOCAL-RUN, HOSTED-DB (read-only), BROWSER, PRODUCTION (none claimed).

## 1. Baseline (Phase A) — unchanged since Slice 0
Real repo `feat/dealer-staff-e1-20261210` @ `0103eb314`, 1 ahead of `origin/main` `6d54a0fbd`, working tree clean (STATIC, checked 15:30). Present: E1 + governance E1 migrations. Absent: F1 queue fix, Phase A–B docs, Slice 0 and this file (cloud copy only). Not re-checked in the 25 minutes since.

## 2. Decisions this prompt resolves (now treated as binding requirements)
| Earlier open item | Now stated | Effect |
|---|---|---|
| D-1 who may reset | **Owner only**; admins request corrections, cannot reset or submit for the owner | Supersedes the earlier recorded "permissioned admins may reset". I will record the change in memory only if you ask. |
| D-2 admin hard-delete | **Removed for all account roles** | Endpoint `DELETE /api/admin/users/:id` becomes 410/removed; retained-record preflight is reused by the owner deletion workflow. |
| Registration documents | None required at registration; all document requirements are configurable stage rules | Confirms recommended direction. |
| Publishing | Requires approval + publishing checks; draft inventory allowed | Matches current publishing enforcement; **draft inventory is not yet allowed** (see 4). |
| Resubmission | New immutable revision supersedes open one atomically | Confirmed. |
| Correction-required | Stays open until withdrawn or resubmitted | New rule, added to lifecycle. |
| One owner, one business | Canonical dealer identity per owner | Already true in data model (`dealers.user` unique; hosted too, HOSTED-DB). Needs a business-level key only if multi-business is ever approved. |
Still unanswered: launch document requirements (the prompt makes them configurable, so launch can ship with **none required** and the owner tightens later), retention periods, phone block vs flag (prompt: flag), hosted migration approach, break-glass scope (already recorded).

## 3. Canonical five-stage journey vs what exists today
| Stage | Today (evidence) | Gap |
|---|---|---|
| 1 Register | `POST /api/v1/auth/register` creates user + (dealer rows created lazily on `GET /dealer/onboarding`) (STATIC). Name blocklist, duplicate email 409. | Hosted lacks business-name uniqueness; no DB-level "one open application". |
| 2 Draft | `PUT /api/dealer/onboarding` saves profile (STATIC). Verification row only created on submit. | A never-submitted dealer is `users.status=pending`, indistinguishable from submitted in old UI (fixed in F1 cloud copy). No `draft` record exists in hosted. |
| 3 Submit | `/api/verification/submit` upserts the single `dealer_verifications` row (STATIC). | **Overwrites history**; no revision, no supersession, no policy version recorded, no idempotency key. |
| 4 Review | Admin approve/reject via atomic SQL function with blockers (STATIC, LOCAL-RUN). | No correction-required loop on the owner side; info-request fields exist on verification row but no owner revise-and-resubmit path. Queue is per user account, not per business (reproduced LOCAL-RUN). |
| 5 Progressive verification | See section 4. | Gates are one flag (`verification_status = approved`), not per capability. |

## 4. Progressive verification matrix (current enforcement vs target)
| Capability | Current enforcement (STATIC) | Target gate (configurable) | Gap / risk |
|---|---|---|---|
| Register | open unless `dealerOnboardingMode=closed` | preset | works |
| Business profile | `PUT /dealer/profile` allowed for pending dealer | always for owner | works once a verification row exists; **a dealer with no verification row gets 403 "Dealer verification required" on dealer routes** (`dealerVerification.js:~120`), which can block the dashboard before first submit. NOT-VERIFIED per route. |
| Submit application | needs verified email | policy-defined requirements at submission stage | requirements evaluated at *decision* time today, not submit time |
| Business approval | admin decision, blockers computed | permission `dealer.verification.decide` | three overlapping authority gates |
| Inventory drafting | `POST /dealer-platform/inventory` is behind `requireDealerVerification`, which lets pending dealers do GET + profile only | allowed under policy | **Blocked today for every unapproved dealer** — contradicts the launch table |
| Inventory publishing | same middleware: approved only | approval + publishing checks | works, but one flag |
| Auctions | dealer routes behind `requireDealerVerification`; bidder phone verification enforced in `bidController` and `auctionRegistration.service` (identity check configured `identityVerified:false`) | identity + phone checks per policy | **No identity-verification provider exists** (STATIC: `identityVerified:false` default, no KYC integration). "Identity checks" can only mean the existing ID-number entry reviewed by an admin unless a provider is integrated; I will not describe it as automated KYC. |
| Finance / escrow | same middleware plus escrow routes | business + identity + financial verification | "Financial verification" has no defined data or reviewer today; needs definition (decision below) |
| Other regulated | professional accounts use separate governance | per-category profile | not unified |
A single capability service (`DealerCapabilityService.evaluate(user, capability)`) returns `{allowed, reasons[], nextStep, policyVersion}`; middleware and the dealer dashboard both call it, replacing the single approved-flag check. Existing approved dealers evaluate as allowed for all capabilities at activation (grandfather default) so nobody is locked out.

## 5. Policy inventory and conflicts
12 policy-bearing controls inspected; only two stores hold live policy; 13 conflicts logged (see the two audit docs). Prompt asks for 10 fields per control; the inventory covers all but "safe to change without deployment" and "frontend consumer", which I will add as columns when the catalogue is built (Slice 5). Settings for auctions, finance, staff and partner onboarding are enforced in code with no admin control; they are listed but not yet traced row by row (NOT-VERIFIED). **Hosted** `onboarding_policy` stores `approval_required` which code reads as self-onboarding (HOSTED-DB + STATIC).

## 6. Target architecture (Phase C), mapped to the services the prompt names
| Service | Reuses | New |
|---|---|---|
| DealerRegistrationService | `authController.register` | extracted, preset-aware |
| DealerBusinessIdentityService | `dealers` table, `uq_dealers_user_canonical`, name normaliser | duplicate-signal service (flag only) |
| DealerApplicationService + RevisionService | E1 `registration_applications`, `gov_transition_registration` | `revision_no`, `superseded_by`, `withdrawn`/`superseded` states, `policy_version`, `submit_application()` SQL function (row lock, idempotency key) |
| DealerVerificationService | `dealerVerificationService.js` | writes revision documents instead of overwriting |
| DealerPolicyService | `onboardingPolicy.service`, `dealerPaperwork.service` | `policy_versions`, preview, atomic activate, validation of contradictory rules |
| DealerApprovalService | `dealerApproval.service` (`assessDealerApplication`, F1 `applicationStage`) | per-revision decisions; refuse superseded |
| DealerCapabilityService | `requireDealerVerification` | per-capability evaluation |
| DealerAuditService | `auditAfterCommit` | transactional audit/outbox |
Database object list and one-actionable-application constraint: partial unique index on `(business_key) WHERE state IN ('pending_review','correction_required')`; draft is separate and non-actionable. Notifications: `notification_outbox(id, event, recipient, channel, state queued|provider_accepted|delivered|failed|retry_required, attempts, provider_ref, …)`; states recorded only from provider evidence.

## 7. Migration plan summary (all LOCAL-first; hosted needs your separate authorisation)
Order, each with forward, `.down.sql`, precondition and postcondition checks and reconciliation queries:
1. `M1` Correct E1 backfill: never-submitted dealers become `draft` (local data: 38 mislabelled vs 11 real submissions).
2. `M2` `registration_applications` revision columns, `withdrawn`/`superseded`, one-actionable partial index, `submit_application()`.
3. `M3` `policy_versions` + activation function + v2 mirror.
4. `M4` document catalogue + requirement assignments (stable id, stage, account type, effective date, active, version).
5. `M5` `notification_outbox`; `audit` outbox hook.
6. `M6` `account_deletion_requests`; anonymisation function; owner-only guards in transition functions.
7. `M7` durable `login_lockouts` (already requested earlier).
**Hosted:** do not bulk-apply 123 pending migrations. Proposal: a read-only schema diff first, then a minimal reconciliation migration set limited to what Slices 1–4 need, applied only with your explicit go-ahead. Hosted data today: 3 dealer users, 2 pending (no submission, shared phone), 1 verification, 4 dealer rows with 1 orphan (HOSTED-DB).

## 8. Owner-rights enforcement points
Remove `DELETE /api/admin/users/:id`; add `POST /api/dealer/application/withdraw`, `/reset`, `/resubmit`, `POST /api/account/deletion-request` (+ confirm with re-auth); `gov_transition_*` rejects admin actors for owner-only transitions in SQL; last-Super-Admin guard on every status/role/delete path; session revocation on suspend/ban/deletion. Admin correction request endpoint with structured reason code, owner-visible text only, internal notes hidden.

## 9. Tests required to certify
Baseline in your repo first: `npm run test:jest`, `npx vitest run`, `tsc`, lint, build, `dealerStaffE1.live.mjs`. New LOCAL-RUN journeys: registration idempotency; concurrent 5x submit => one actionable; approve vs withdraw race; owner-only 403s; admin delete gone (404/410); draft excluded from queue; superseded refused; policy rollback creates version N+1; existing approved dealers unaffected after policy change; capability gates separately (draft allowed, publish blocked, auction/finance separate); outbox state truthfulness; migration apply/rollback/re-apply with row-count equality. BROWSER at 320/360/390/430/tablet/desktop. No result is claimed until executed.

## 10. Risks
Hosted is far behind the repo, so local passing proves nothing about hosted. Draft inventory change loosens a gate (needs the listing to stay non-public; to verify that car create has a non-public draft state — NOT-VERIFIED). Identity/finance verification are manual-review constructs today. Policy engine must not allow disabling email verification, ownership checks, last-Super-Admin protection or audit.

## 11. Approval requested
| # | Decision | Recommendation |
|---|---|---|
| 1 | Authorise Phase D–H implementation **on a new local branch from `origin/main` + your E1 commit**, local DB only | Yes, in slices: M1/Slice 1 first |
| 2 | Draft inventory for unapproved dealers (non-public) | Yes, after I confirm drafts cannot be public |
| 3 | Launch documents | None mandatory at registration; Government ID + physical address configurable at "before publishing"; leave off until you turn them on |
| 4 | Auction/finance "identity" and "financial verification" | Define as admin-reviewed entries for now; defer provider integration; label honestly in UI |
| 5 | Retention periods for deletion | Your legal input; until given, deletion = anonymise personal data, block if open financial/dispute records |
| 6 | Hosted | Read-only schema diff next; no apply without separate go-ahead |
| 7 | Commit F1 + docs to your repo first | Needed so the branch contains them; you run git |
**STOP — awaiting Gate 1 authorisation.**
