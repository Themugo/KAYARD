# Ad Manager audit and remediation (2026-12-06)
Evidence tier: LIVE on a disposable local stack (hosted Supabase untouched). Status: TESTED, not certified.

| ID | Finding | Fix | Evidence |
|---|---|---|---|
| D1 | Public ad list exposed createdBy, counters and duplicate snake_case keys | `toPublicAd` projection in `advertising.service.js` | AD4-noleak; unit test |
| D2 | Unauthenticated, unthrottled event counter inflation (150 requests = 151 impressions) | `adEventLimiter`, UUID validation, per-visitor dedupe (`adEventDedupe.js`) | AD5-abuse: 150 requests → 54×202, 96×429, counter +1 |
| D3 | Legacy `/api/admin/ads` 500 (no `ads` table) | Removed routes, `Ad` model, `adsAPI` admin methods | AD7: 404 not 500 |
| D4 | Legacy route role inconsistency | Removed with D3 | — |
| D5 | Legacy PUT unfiltered mass assignment, forgeable metrics | Removed with D3 | AD7-legacy-put |
| D6 | Impression re-count on remount; no ad tests | sessionStorage guard in `adApi.ts`; 7 Jest tests; 43-check live journey | Jest 7/7; journey 43/43 |

Other checks run: role route matrix and admin governance suites (344 passed), 58 frontend admin/service test files (497 passed). Not re-run here: full backend suite, browser rendering of the ad panel, ad payments (none exist).
Open: a billed ad product (budgets, invoicing) is not built; decision for the owner.
