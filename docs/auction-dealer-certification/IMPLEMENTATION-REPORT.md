# KAYARD — Dealer & Auction Functional Reconciliation
**28 December 2026 | executed locally in ChatGPT Plus | verdict: PARTIALLY IMPLEMENTED — not production certified**

## 1. Scope and baseline
The owner's combined dealer/auction business-model directive supersedes the earlier visual mockup task. No auction-page redesign, new account type, duplicate dashboard, new payments, escrow activation, production setting changes or hosted database writes. The only UX change outside the business controls is retaining the existing compact marketplace list view on phone widths.
- Verified repository: Themugo/KAYARD; main at baseline `5418643b19f065bca8cb919f7ac49d9060150673`, tree `b82542e37d338d6dfd7af805dc4d109a2e102529`.
- Working copy reconciled to remote source/assets/migrations; 43 non-runtime mismatches (35 excluded old logs, eight documentation/line-ending differences). Not a new git clone or a claim of byte-for-byte identity for the non-runtime files.
- Node 22.22.2, existing dependencies reused, disposable PostgreSQL 17.6. No commit, push, merge, deploy, real payment, customer message or hosted migration.
- Existing application remains source authority; database changes are additive, one new migration. Do not reset main to this ZIP.

## 2. Audit findings and corrections
| Severity | Observed defect / affected role | Correction and evidence | Status |
|---|---|---|---|
| Critical | Personal auction seller grant checked without independent global setting. New activities could proceed from an individually granted account even though selling was globally intended OFF. | Existing settings registry, independent admin permission, explicit OFF default, server and transactional DB guard, owner status, real grant, audit and concurrency tests. | PASS for tested paths |
| High | Personal seller proposal/evidence alternate entry paths did not consistently enforce the two controls. | Gate new proposals, evidence, submission, setup publication and new start; preserve withdrawal and existing live obligations. | PASS local tested paths |
| High | Dealer policy retrieval failures could be interpreted as FREE; expired cancelled subscriptions could remain usable. | Fail closed for new privileged writes when policy unavailable, preserve valid configured FREE, expiry correction, local paid scenario. | PASS tested paths; full paid-feature catalogue not certified |
| High | Publication and schedule mirror used separate writes. | New regular publication trigger mirrors the canonical car schedule in the same transaction; removed redundant service write; existing manual collector mirror retained. | PASS DB fixture |
| High | Legacy administrative start had inconsistent defaults; winner override could select a lower paid bid. | Shared published start contract for dealer/admin/legacy paths; close RPC rejects non-highest eligible paid selection, deterministic ties. | PASS tested paths |
| High | Admin exceptional interventions lacked a consistent required explanation. | Protected endpoint middleware requires 5–1000-character reason and records it through existing canonical audit model before executing; blocks on audit-write failure. No UI workspace duplication. | PASS unit; live admin permissions matrix pending |
| High | Phone users could enter grid mode via toggle or URL and reported crashing. | Existing list component forced at CSS viewport <=767px; toggle not mounted, grid branch not rendered, query and resize preserve desktop preferences. | PASS rendered and unit tests; exact device crash not reproduced |
| Existing | Some auction source validators fail on baseline (transport marker, registration closed marker, lifecycle late registration marker); mobile-discovery validator also has three older source contract mismatches. | Did not suppress these failures. Verified same failures on unchanged baseline. | FAIL baseline and final; runtime coverage still needed |

## 3. Architecture and roles
| Actor | Rule and enforcement / source |
|---|---|
| Personal Account | Existing unified `user` account remains ordinary buyer and seller; no new role. Existing personal listings and bidding untouched. Historical legacy seller recognition retained when checking auction ownership. New auction selling requires global ON + granted individual + good standing and existing vehicle-level eligibility. |
| Dealer Account | Existing approval projection `gov__dealer_may_publish`, dealer verification and listing locks remain authority for new publication/start. Independent dealer operations preserved. FREE does not require subscription; paid path requires actual current entitlement. Existing onboarding/approval APIs retained. |
| Bidder | Existing registration/commitment/bidding and sanitized public audience mechanisms retained. Personal seller OFF does not disable bidding or settlement for an ongoing sale. |
| Admin | Independent global setting through `MANAGE_SETTINGS`; individual grant permissions unchanged. Admin action is exceptional reason-required, audited; existing manage-auction/bid authorization remains. Not a new operational dashboard. |
| Data | Existing `users`, `dealers`, `dealer_verifications`, `system_settings`, `personal_auction_grants`, `cars`, `auction_setups`, `private_seller_auction_proposals`, `dealer_subscriptions`, `bids`, `audit_logs`. Existing financial/settlement structures retained. No new tables. |

### Dual-control truth table
| Global | Individual | Eligible personal account | New auction selling |
|---|---|---|---|
| OFF | either | either | Denied |
| ON | absent/revoked | either | Denied |
| ON | granted | no | Denied |
| ON | granted | yes | Existing per-vehicle rules still required |
Unknown or unavailable stores must not grant authority. Global switch default OFF for new installation; existing grants retained. No live switch changed. Existing live auctions retain their lifecycle, funds, bidder obligations, withdrawal/collection rights. New starts are guarded. Browser-facing setting history is not exposed.

## 4. Auction lifecycle and financial boundaries
Existing setup draft -> ready -> published -> scheduled car draft -> live -> ended/settlement/fulfilment paths are reused; no parallel scheduler, auction or financial state machine. Regular publication uses a transactional trigger; manual collection remains on its existing route. Manual initiation uses the actual persisted start/end and monetary terms and refuses unpublished/early/expired schedules. Existing configured 15-minute minimum remains unchanged; a relevant scheduled 15-minute fixture succeeds in PostgreSQL. Close uses actual eligible paid bid ordering with highest amount first, then timestamp and ID for ties. No fictional fee, deposit, price, balance or certificate.
Settlement ledger, commitment collection, refunds, winner credit, re-award and communication infrastructure were not rebuilt. Targeted financial/settlement/static regressions pass, but independently operated payment callbacks, live escrow state, bank/manual verification, provider notifications, job recovery and complete multi-actor funds/collection lifecycle remain NOT VERIFIED. Escrow remains subject to existing real programme status.

## 5. Phone-only presentation
`VehicleMarketplace.tsx` derives rendered view from phone media match without overwriting the canonical desktop choice. Under 768 CSS px: list always, no view switch, no desktop grid controls. Deep link `?view=grid` retains preference for a later resize but does not mount a grid on phone. At 768 and above, existing list/grid and grid column selection preserved. Existing listing data, photos, navigation, filters, sorting, pagination, sponsor/partner components, auth-aware saves and seller-contact actions retained. Both themes unchanged; adjusted existing mobile toolbar layout only.
Browser checked using local production build and replay of previously captured public catalogue responses, not live authenticated production. Six viewports (360, 390, 430, 767, 768, 1440) tested, 12 records each, no horizontal overflow or uncaught page errors in checked session. Desktop switching checked. Real phone hardware crash cause unknown.

## 6. Database migration and release ordering
`supabase/migrations/20261228100000_personal_auction_dual_control.sql` adds global setting with default OFF, service-only policy change RPC, restrictive RLS to protect that setting/history, transaction guard functions/triggers and regular schedule mirror; revises existing close function with winner enforcement.
- Real PostgreSQL 17.6 bootstrap and fresh sorted replay: 283/283 migrations, 0 errors. Transaction fixture in `ci/db-journeys/82_auction_dual_control.sql`: OFF with granted account rejected; ordinary listing edit survives; free dealer start; idempotent switch; revoke blocks; enabled+granted draft allowed; blocked new evidence, existing withdrawal allowed; paid missing/expired denied and active allowed; dealer approval loss denies new activity; lower bid rejected and highest selected; RPC not executable by anon/authenticated. Fixture changes rolled back.
- Two local PostgreSQL sessions: concurrent policy disable blocks waiting new setup; concurrent grant revocation waits for authorized write, subsequent attempts refused. No hosted DB.
- Migration is required before deploying updated backend. Production data and migration history must be compared first. No automated downgrade shipped: reversing guards would weaken safety, and removing the setting could erase its audit history. A rollback needs reviewed forward corrective SQL and a tested backup/restore plan. No existing migration edited.
- Remaining security concerns: existing platform-owned/legacy owner flows and full direct-role RLS/tenant matrix not independently certified; provider/payment RPCs not re-certified. Paid mode with no existing configuration row and concurrent first-time policy insertion not tested. All paid feature-specific entitlements require an owner-approved canonical feature mapping (existing package features do not identify an authoritative auction feature key).

## 7. Verification
| Scope | Command/result |
|---|---|
| Frontend typecheck | npm run typecheck: exit 0 |
| Lint (project's tsc-based lint) | npm run lint: exit 0 |
| Full frontend | npm test: 284 files, 2492 passed, 1 skipped, 0 failed; 78.65s |
| Production build | npm run build: exit 0 (existing bundle-size warning) |
| Backend focused regression | node --max-old-space-size=3072 --experimental-vm-modules ./node_modules/jest/bin/jest.js --runInBand --forceExit tests/policy tests/auction tests/regression/dealerListingPolicy.test.js tests/regression/sellerSelfPublication.test.js tests/regression/privateDraftInventory.test.js tests/regression/authorizationPolicy.test.js tests/regression/auctionReminderWindow.test.js tests/transactions/transactionLifecycleIntegrity.test.js; 33 suites, 349 passed, 0 failed, 8.36s |
| Full backend baseline | Entire Jest baseline failed to finish: Node heap exhaustion with 3072 MB (~410s, exit 134); final full backend suite not run to completion. NOT VERIFIED |
| Responsive validators | Inventory layout 16/16, responsive 10/10; platform UX PASS; mobile-discovery 13/16 same as baseline |
| Auction validator | Auction 360 28/28; source check reconciled to actual stronger completed-bid display and atomic mirror; no disabled behavior assertions |
| Migration checks | 283 unique versions; integrity static PASS; fresh PostgreSQL 283/283 PASS |
| Domain validators | 14/17 passed; auction-bid-surface, auction-eligibility-refresh and auction-lifecycle-integration fail both baseline and final. Existing static source failures require investigation; no claim late registration is certified. |
| Browser | Six local replay viewports verified; no page errors/overflow; desktop list/grid toggling works; NOT hosted authenticated E2E |
Detailed selected non-sensitive logs and test evidence are in the evidence directory. Tests were adapted only where the required behavior changed (phone no longer has a view switch) or a stale literal contradicted a stronger actual source check; no existing tests deleted.

## 8. Final acceptance matrix
| Gate | Verdict | Remaining requirements |
|---|---|---|
| AD-00 baseline | PARTIAL | Baseline reconciled for runtime source; historic docs/logs differ; full original audit inventory still incomplete |
| Personal dual global/individual | PASS scoped | Complete authenticated admin/participant browser journeys and all alternate legacy paths still needed |
| Dealer one-time approval / FREE mode | PASS scoped | Regression and actual local SQL; full business onboarding/reverification/team interaction matrix pending |
| Paid-mode lifecycle | PARTIAL | Missing/expired/active tested locally; package-specific feature taxonomy, checkout/reconciliation/renewal/cancel/concurrency unverified |
| Auction scheduling / ownership | PARTIAL | Atomic publish and shared schedule verified; complete live scheduler, redis and all role transitions not verified |
| Bidding / financial / settlement | PARTIAL | Highest bid close and targeted regressions; actual concurrent bid-v-close, payment/refund/re-award/fulfilment and provider callbacks still pending |
| Admin governance | PARTIAL | Independent policy, reason/audit implemented; full role permission matrix and intervention outcome audit/replay unverified |
| DB/security | PARTIAL | Migration/local transaction/concurrency pass; complete role/RLS/API/storage isolation and hosted migration compatibility pending |
| Phone-only list | PASS scoped | Real rendered production build on six widths and existing actions unit-tested; user's hardware crash not reproduced |
| Final release | NOT CERTIFIED | Full backend run, remaining static defects, authenticated local runtime and isolated payment/provider verification required |

## 9. Handoff instructions
1. Preserve current working tree and latest main; use changed-files manifest to reconcile on a new branch, not blindly overwrite newer upstream code. Review final diff.
2. Use Node 22.22.2 and lockfile-based dependency install. Run root scripts and all backend test batches without heap exhaustion.
3. Rehearse new migration and SQL journey on disposable PostgreSQL. Investigate inherited failing validators and test role, ownership, payment, notification, Redis/outbox and real browser flows. Keep FREE mode and personal global OFF unless separately approved.
4. Only after owner authorization and required acceptance checks: commit/push, review PR, compare hosted migration history, apply migration in authorized release order and verify independent production runtime. Do not deploy just because the build passes.
5. No other Auto Services, support or escrow design work started.

**Verdict: PARTIALLY IMPLEMENTED.** Functional corrections and phone layout verified at the levels stated; not a claim of universal end-to-end or production certification. The user may continue this handoff directly in ChatGPT Plus.
