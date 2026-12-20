# 20 — R16B: Approved Product Decisions (2026-11-30) — Implementation Record

Statuses: PASS / FAIL / BLOCKED / NOT RUN / NOT VERIFIED. Evidence tier for everything below: source + local tests + **disposable** database. Nothing here is a statement about hosted state beyond the read-only facts quoted.

## Decision 1 — Professional verification gates assignment
**Rule.** A person may be assigned to professional work only while they hold a profile for the matching profession (`inspector` for inspection businesses, `mechanic` for garages) with `status = 'approved'` and (`expires_at` is NULL or in the future). Pending, rejected, suspended, revoked, expired, missing: all blocked. There is **no** fallback to the legacy `ghost_checker` role.

**Where enforced (server-side only; the UI merely reflects it).**
| Layer | Enforcement |
|---|---|
| SQL (authoritative) | `kayard_professional_valid(user, profession)`; `kayard_org_booking_assign` (→ `ORG_PROFESSIONAL_NOT_VERIFIED`, 409), `kayard_org_booking_access` (an inspector whose standing lapsed loses access to assigned bookings), `kayard__garage_assignable` / `kayard_garage_job_act` (→ `GARAGE_INVALID_ASSIGNEE`; an unassigned or blocked mechanic gets the uniform not-found). Migration `20261202100000_professional_assignment_gate.sql`. |
| JS mirror | `backend/professionals/standing.js` (`PROF_NOT_VERIFIED`, 409) used by `workforceService.assertStaffAssignable`, `legacyCompatibilityController.assign`, garage assignee lists. |
| Approval path | `kayard_professional_grant_from_application` — admin approval of a legacy inspector application records an approved profile (service_role only). |

**Allowed while pending (restricted access).** Create a profile, submit credentials, receive invitations, join a business (membership exists, role-limited). They simply cannot be assigned until approved. Admin keeps the existing `assertInspectorAccess` bypass.

**Notifications (best-effort, in-app).** Admins on submission; the professional on each decision; the business owners/admins on a member's decision; the assignee on assignment. Recipients are resolved server-side; rejection/suspension reasons are never forwarded to businesses.

**Behaviour change to be aware of.** Legacy inspectors holding only `ghost_checker` and no profile are no longer assignable. Hosted read-only count on 2026-11-30: 0 such users (0 providers, 0 staff, 0 applications). An optional, owner-decided backfill script exists: `scripts/sql/r16b-optional-backfill-legacy-inspectors.sql` (not a migration; dry-run by default; `-v commit=yes` to keep; idempotent; never overrides an existing profile; audit event per row).

## Decision 2 — Public discovery stays business-focused
* Public lists/profiles/slots/reviews return only businesses that are `status=active`, `verification_status=verified`, lifecycle `ACTIVE` and of a canonical business type (`inspection_company` or `garage_business`) — one predicate, `isEligibleProviderRow`, used by discovery, `getProviderById`, branches, slots and reviews.
* Individual inspectors and mechanics are **not** published. Tests: `backend/tests/inspection/r16bPublicDiscovery.test.js`.
* **Future opt-in directory — preconditions recorded, nothing built:** explicit, revocable per-person consent stored with timestamp and wording version; separate `directory_visibility` field defaulting to hidden; verified+current profile only; field allow-list (no email/phone/ID/employer without a second consent); admin takedown; audit events; search-engine indexing off by default; privacy notice and data-retention rule approved by the owner.
* Residual risk (owner decision, doc 19): a business can be public with zero eligible professionals; capacity is gated at assignment, not at listing.

## Decision 3 — Homepage, palette and SEO validators
The approved homepage, palette and SEO title were **not** changed. The three inherited validators were audited against the approved design; where the implementation was correct the validator was corrected. Details and per-check reasoning: doc 21 section "Validator triage" is not duplicated here — see the table in `evidence/validator-triage.md`. Two dealer-dashboard components that really drifted from the palette were corrected to the approved tokens (`overviewModel.ts`, `DealerDashboard.tsx`).

## Decision 4 — Migrations are NOT applied to production
Status: **BLOCKED (no restored hosted snapshot)** and **NOT APPROVED**. What was done instead:
* Three migrations (two R16 + one R16B) and three rollback scripts (`supabase/rollback/`, never auto-applied, data-loss guarded by `kayard.allow_data_loss='on'`).
* `ci/db-journeys/r16_full_rehearsal.sh` (disposable, loopback-only): 223 pre-R16 migrations → synthetic legacy seed → hashes → apply all three twice → ownership/membership/credentials/tenant-isolation checks → behaviour-change proof → optional backfill → guarded rollbacks → forward re-apply. Result: **failures=0**, two consecutive runs (`evidence/r16-full-rehearsal.json`, `evidence/r16-full-rehearsal.txt`).
* The rehearsal caught a real defect in the migration-1 rollback script (a truncated `ADD CONSTRAINT` statement); fixed and re-verified (RB4, RB6).
* Snapshot mode: `REHEARSAL_DUMP=<dump>` runs the same hash/apply/rollback sequence on an owner-supplied restored copy. Runbook and approval template: doc 21.
