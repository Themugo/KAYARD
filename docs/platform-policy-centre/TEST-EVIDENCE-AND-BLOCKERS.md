# Test evidence and outstanding blockers (stage 3, 2026-12-18)

## Executed (output seen)
| Check | Result |
|---|---|
| `npx tsc --noEmit -p .` | clean |
| Backend jest, one directory at a time, `--maxWorkers=1` | admin 57, auction 76, auth 19, cache 2, communications 10, escrow 397, hardening 50, inspection 228, onboarding 37, operations 3, payments 2, policy 68, reconciliation 6, registrationRemediation 68, **regression 3,300 (190 suites)**, resilience 25, security 135, support 70, transactions 22, uploads 4, utils 100, validation 109, verification 2, 4 top-level suites 62: all passed |
| rehearsal | 21 SKIPPED (needs a real database) |
| Vitest full | 264/265 files; the 1 failure (permission mirror parity) was a real defect, fixed; re-ran `src/__tests__/utils` + `pages/admin` (60 files, 586 tests) after the fix: passed. A full vitest re-run after the last label tweak was NOT repeated; admin dir re-run: 41 files / 349 tests passed |
| Validators | all pass except the 3 env-gated (communications-provider-certification, live-runtime, local-supabase); `validate-admin-dealer-verifications` was updated to the new guard and passes 22/22 |
| SQL | the two rewritten functions were run on a disposable local PostgreSQL 16 with STUB tables (not the real migration chain): recorded terms (10) beat policy (5); legacy escrow uses persisted policy; invalid persisted policy -> 3; purchase path records terms. |
| Chromium (Settings Onboarding + General tabs, mocked API) | 390px and 1280px: no horizontal overflow, no runtime errors. The red "could not load saved settings" banner in the screenshot is a MOCK artifact (General-tab config mock shape), not a product defect. Screenshots in /tmp only; script `ci/image-visual/capture-settings.mjs` is in the zip |

## NOT done / blockers
- Hosted database: migration `20261218120000` NOT applied or verified on hosted Supabase (needs owner approval at the gated deploy). Read-only facts used: 0 escrows, `escrow_rules.releaseDays = 3`, `dealer_commission = 5`.
- Escrow release: owner decided 1 day (2026-12-18) and a release-on-buyer-confirmation switch (default OFF). The hosted row still persists 3 until the owner saves the policy (PUT /admin/escrow/release-policy); nothing was written to hosted.
- Invitation-only mode: unavailable (rejected by API).
- Bid commitment single source and per-bid recorded terms.
- Policy Centre UI (8 sections), generic `/admin/policies` API with history, escrow-release admin UI.
- Listing-policy parity audit of bulk upload, auction conversion and dealer-dashboard routes; image-cap handlers (create/update) covered by a shared-helper unit test only.
- Provider/webhook/refund/dispute policy audit.
- Browser E2E of the dealer-onboarding, personal-account and permission workflows; 768px and larger widths.
- Docs not yet written: ACCOUNT-AND-REGISTRATION, LISTING-AND-MARKETPLACE, POLICY-DATABASE-RECONCILIATION, POLICY-AUDIT-AND-SECURITY, END-TO-END-TEST, REGRESSION, PRODUCTION-READINESS reports.
- Live-provider checks: none run.

**Not production ready**: browser E2E, hosted DB verification and live-provider checks are outstanding.

## Behaviour changes to know before merging
1. Admins can no longer approve/reject dealers unless granted `dealer_application_approve`; they cannot see dealer applications unless granted `dealer_application_review` (existing admin verification list/detail now 403 without it).
2. Approving a dealer needs a reason (>= 5 chars).
3. Commission 0% is now honoured; unset/invalid still means 5%.
4. The escrow cron now releases by each escrow's recorded eligibility time instead of `createdAt + 7 days`.

## Update 2026-12-18 (release on buyer confirmation)
Executed: tests/escrow 414, tests/policy 68, regression 190 suites / 3,302, admin/auction/hardening/security/transactions/reconciliation/utils/validation/onboarding/support all pass, tsc clean. SQL re-run on local PG with stub tables: recorded terms beat policy, legacy uses persisted, invalid -> 1; settle function contains the new flag (settle path not re-executed).
Admin UI: Settings > General now has an Escrow release card (toggle, days 1-90, mandatory reason, owner-confirmation note). Vitest: admin + utils folders 61 files / 592 tests pass; new card 6 tests. Chromium (mocked API) at 360/390/768/1280: card renders, no horizontal overflow. Not run: owner end-to-end save against a real backend.
Not done: SQL-created escrows record the flag from the persisted rules.

## Auction screens and staff activation (executed, output seen)
- Backend per directory: policy 128, auction 76, admin 57, security 135, hardening 50, validation 109, utils 100, escrow 414, regression 190 suites / 3,303 tests: all pass.
- Frontend Vitest pages+features+utils+components+App routing: 209 files / 1,934 tests pass; navigation/utils/App 22 files / 244 pass; `tsc --noEmit` clean.
- New tests: PersonalAuctionSetup (8), AdminSettingsPersonalAuctions (6), staff Auctions tab (1), backend staff-permission route tests, team-catalogue tests.
- Chromium, MOCKED API: Settings → Auctions tab and `/account/auction-setup` at 360/390/768/1280, no horizontal overflow; console shows only mock resource-load errors. Found and fixed: the personal page showed "Page not found" in its header chip (route missing from `knownRoutes.ts`/`pageTitle.ts`).
- NOT RUN: staff Auctions tab and the dealer wizard in a browser; any real backend/DB; a real bid-to-settlement run. Migrations `20261218120000` and `20261218150000` are not applied to hosted, so no personal account can auction until the grant migration is applied.
