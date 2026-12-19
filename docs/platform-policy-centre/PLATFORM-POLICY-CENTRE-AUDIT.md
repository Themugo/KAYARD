# Platform Policy Centre — baseline audit (2026-12-18)

Scope of this delivery: **stages 1-4 and the read-only part of stage 6** of the master prompt, plus the Settings clean-up shipped earlier today. It is NOT the full Policy Centre.

## Baseline
- Working tree is a ZIP extraction, not a git repo; GitHub clone is the reference. Work lands via a new branch + squash PR.
- Existing authoritative stores: `system_settings` (keys `onboarding_policy`, `dealer_listing_policy`, `system_status`), `platform_config` (commission, limits, escrowRules, support), `platform_config`-adjacent paperwork policy. No second policy table was created.
- Existing audit: `AuditLog` / `logActionFromReq`; onboarding policy writes are compare-and-swap with revision.

## Findings (verified by reading code)
1. **Escrow release conflict (real defect):** auto-release uses env `ESCROW_AUTO_RELEASE_DAYS` (default 7, `escrowCron.js`). Buyers are shown `platform_config.escrowRules.releaseDays` (default 3, `escrowRoutes.js`). Different numbers, neither authoritative. Needs an owner decision on the single source before any UI unlock.
2. `bidCommitmentPct`, `escrowReleaseDays`, `allowGuestBrowsing`, `privateSellerRegistration`: saved, never read. UI now locked/removed.
3. `privateSellerPackageMode` accepts `optional`/`required` at the API even though paid checkout does not exist; they block selling. Prompt requires the backend to reject them. Not changed yet (open).
4. `dealer_application_review` / `dealer_application_approve` permissions **do not exist**. Authority is the coarse `owner_only | admins` enum via `requireDecisionAuthority`.
5. Invitation-only has no infrastructure (no table, validation or route check).
6. Commission fallbacks differ between `escrow.service.js` and `reconciliationService.js` (5%).

## Delivered now
- `backend/services/policyRegistry.service.js`: read-only registry with honest status per policy and live values of the onboarding and listing policies.
- `GET /api/v1/admin/policies/enforcement-status` (superadmin only).
- `backend/tests/regression/policyRegistry.test.js` (8 tests: uniqueness, no "enforced" claim without an enforcer, role denial, live projection).

## Not done (needs separate stages, several need your decisions)
Granular review/approve permissions and delegation UI; invitation-only mode; a policy-mutation API with history; Policy Centre UI with sections/statuses; bid commitment and escrow single-source; rejecting unsupported package modes in the API; listing policy parity across bulk/update/upload routes; hosted DB reconciliation; E2E at 390/768/1280; full regression of every listed module; the 14 required documents (only this one and the matrix are written).

## Stage 2 (2026-12-18, later)
- Backend now refuses to STORE `privateSellerPackageMode` = optional/required (`WRITABLE_FIELDS`); reads of legacy values are unchanged and fail closed. Test added in ownerOnboardingSettings.test.js.
- Escrow, further detail: auto-release runs only if `ESCROW_AUTO_RELEASE_ENABLED=true`, at `ESCROW_AUTO_RELEASE_DAYS` (7). The admin Escrow Custody "Release window (days)" field and the public `/escrow/program` endpoint show `escrowRules.releaseDays` (3), which drives nothing. NOT changed: it is a money path and needs the owner's single-source decision (recommended: keep env as authoritative, show the effective value, and lock/remove the dead admin field).

## Stage 3 (2026-12-18, owner decisions 1 and 2)
Done: escrow release resolver + recorded terms + admin API; `dealer_application_review/approve` permissions; paid package modes refused by the API (stage 2); one commission service; admin photo cap enforced on create/update as well as add-photos; invitation-only kept unavailable and rejected by the API.
Not done: invitation-only implementation; bid-commitment single source; Policy Centre UI and generic policy API with history; escrow release admin UI; listing-policy audit of bulk/auction-conversion routes; provider/webhook audit; hosted-DB migration verification (migration NOT applied; SQL verified only on a disposable local PostgreSQL 16 with stub tables); browser E2E; 390/768/1280 evidence.
