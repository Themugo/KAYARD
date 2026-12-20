# 19 — Final Release Readiness Decision

Statuses: PASS / FAIL / BLOCKED / NOT RUN / NOT VERIFIED. Nothing here claims more than the evidence in docs 13–16 supports.

## Verdict by tier
| Tier | Verdict | Basis |
|---|---|---|
| Source | **READY for review** | All R16 and R16B (approved decisions 1–4, doc 20) scope implemented in source with tests (doc 17 ledger, 23 entries). Capabilities not implemented are listed below and in each doc. |
| Local automated tests | **PASS** | R16B re-run: tsc clean; Vitest 248 files / 2,152 passed, 1 skipped; backend Jest 4,491 passed (per directory), backend Vitest 61, node:test 34; build PASS; validators 352/358 (doc 14). |
| Browser (local, API stubbed, Chromium) | **PASS** | Journey 50 194/194; R15 journeys 45 38/38 and 48 28/28 re-run after R16B (doc 15). |
| Disposable database | **PASS** | R16B: full `run.sh` ×3 with browser journey 43, each 57 journeys `overall=PASS`; journey 51 37/37; journey 49; full three-migration rehearsal failures=0 ×2 (docs 13, 14). |
| Hosted-copy rehearsal | **BLOCKED** | No snapshot/restored copy supplied. |
| Production migration | **NOT APPROVED / NOT APPLIED** | Needs hosted-copy rehearsal and written owner approval. |
| Production release | **NOT READY** | Depends on the two rows above, R15 being merged, and owner decisions. |
| Third-party providers (Daraja, Brevo) | **BLOCKED** | Owner credentials only in Render env; none were requested or used. No real payments exist in R16. |

## Not implemented (honest list)
Email/SMS delivery of the new notifications (in-app only; Brevo BLOCKED on credentials); scheduled auto-expiry of professional profiles (expiry is evaluated at access time only); public directory of individual professionals (deliberate); payments for garage jobs (estimates are quotations only); live recovery tracking/dispatch; contract tests generated from OpenAPI.

## Known gaps carried
* 28 older routes remain undocumented in OpenAPI (R16 added 19 operations, 8 schemas).
* Real devices, Safari/Firefox, screen readers, contrast audit: NOT RUN.
* "Site not opening on other devices": diagnosis data never supplied — NOT VERIFIED, not investigated.
* The owner's `feat/r15-clean` procedure result is still pending; R16 is built on the R15 20261130B tree.

## Decisions recorded (R16B, owner-approved 2026-11-30) — see doc 20
1. Approved, current professional profile required for assignment — **implemented**, SQL + JS, tested.
2. Public discovery stays business-only; no individual professional listing — **implemented**; opt-in directory preconditions documented, not built.
3. Homepage / palette / SEO validators — audited; two stale validators corrected, two dealer-dashboard palette drifts fixed, approved pages untouched.
4. Migrations NOT applied to production; hosted-copy rehearsal BLOCKED pending a snapshot (doc 21).

## Owner decisions still needed
1. **Legacy inspectors:** run the optional backfill (`scripts/sql/r16b-optional-backfill-legacy-inspectors.sql`) or require re-verification? Hosted had 0 `ghost_checker` users on 2026-11-30, re-count on the copy.
2. **Listing vs capacity:** should a business with zero eligible professionals be hidden from public discovery? Today capacity is gated at assignment only (residual risk).
3. **Drift:** `kayard_find_nearby_inspection_providers` exists on hosted but is not defined in repo migrations — NOT VERIFIED further.
4. Supply a restored hosted snapshot (doc 21 §A) and return the written approval (doc 21 §E).

## Conditions to move to production
1. Merge R16 and then R16B (branch → PR → Squash and merge).
2. Hosted-copy rehearsal passes (doc 13).
3. Owner approval, then follow doc 18 (backend before frontend; smoke with test accounts).
