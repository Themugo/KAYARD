# 14 — Automated Test Results

All results are from the disposable local environment. Raw logs: `evidence/`.

| Suite | Result | Notes |
|---|---|---|
| Backend Jest, run per `tests/*/` directory (`--maxWorkers=1`) | **4,437 passed, 0 failed**, 21 skipped | A single all-in-one run is OOM-killed (exit 137), so directories run separately. The 21 skipped are the opt-in `tests/rehearsal` suite. `helpers`, `integration`, `node` hold no Jest tests (rc=1, empty). `evidence/backend-per-directory.txt` |
| Frontend Vitest (full, final run after dark-theme regeneration) | **247 / 247 files; 2,143 passed, 1 skipped, 0 failed** | `evidence/frontend-vitest.txt` |
| `tsc --noEmit` | **PASS** (rc=0) | |
| Production build (`npm run build`) | **PASS** (rc=0) | chunk-size warning only |
| DB journeys `run.sh` with `KAYARD_CI_BROWSER=1`, three consecutive full runs | **overall=PASS ×3** | journeys 43, 44, 46, 47, 49 `fails=0` each run (`evidence/journeys-run1..3.txt`) |
| Journey 49 (garage + professionals, real SQL) | **55 / 55** | |
| Journey 50 (browser, 8 widths, API stubbed) | **194 / 194** | `evidence/journey-50-browser.txt` |
| Migration rehearsal (pre-R16 schema, applied twice) | **13 / 13** | `evidence/r16-migration-rehearsal.json` |

## R16-specific tests
* `backend/tests/inspection/r16GarageProfessional.test.js` — 15 test cases (inspector-standing policy, garage role model, schema strictness, route guards).
* `src/__tests__/features/garage/garagePortals.test.tsx` — frontend portal tests (customer view hides internals, role-restricted tabs, estimate flow, admin queue guards).
* `backend/tests/inspection/automotiveServices.test.js` updated for garage requestability.
* Journey 49 asserts tenant isolation, unassigned-mechanic "not found", estimate decimal safety, append-only events, state-machine conflicts.

## Per-directory backend counts
admin 56 · auction 73 · auth 17 · communications 10 · escrow 370 · inspection 147 · onboarding 36 · payments 2 · phase10 3 · reconciliation 5 · regression 3,144 · resilience 25 · security 135 · stage5c 48 · stage5c1 4 · support 70 · transactions 22 · utils 100 · validation 108 · top-level 62.

## Defects found and fixed while testing (all re-verified)
Journey 49 initially failed 5 assertions (error code location in the assertion; an unassigned mechanic got 403 revealing a job's existence → SQL now raises not-found); a stale generated dark-theme stylesheet failed `darkThemeLayer.test.ts` → regenerated.

## Not run
Hosted-copy rehearsal (BLOCKED), Daraja/Brevo provider tests (BLOCKED), journeys 45/48 post-R16, real-device and cross-browser tests, load/performance tests.

## R16B re-run (2026-11-30, disposable local)
| Suite | Result |
|---|---|
| `tsc --noEmit` | PASS (exit 0) |
| Vitest (frontend) | PASS — 248 files, 2,152 passed, 1 skipped |
| Backend Jest, per directory (`--maxWorkers=1`) | PASS — 4,491 passed, 0 failed (inspection 199 incl. `r16bPublicDiscovery`; rehearsal dir 21 skipped by design). A single full Jest run is OOM-killed, hence per directory. |
| Backend Vitest / `node --test` | PASS — 61 / 34 |
| `vite build` | PASS |
| Validators | 352 pass / 6 fail (was 349/9). Fixed: the 3 homepage/palette/SEO validators (doc 20, `evidence/validator-triage.md`); `validate-inspection-marketplace`, `validate-public-auto-services-boundary` repointed at the shared eligibility predicate (they pinned the old inline string). Remaining 6: `communications-provider-certification` and `live-runtime` BLOCKED (credentials), `local-supabase` BLOCKED (Docker), `wave3-convergence` documentation debt (1147/1175 routes in OpenAPI), `release` and `system-handover-core` fail only through wave3. `validate-supabase-migrations` PASS with `supabase/rollback/` present. |
| DB journeys `run.sh` ×3 (browser journey 43 on) | PASS ×3 — 57 journeys each, `overall=PASS` |
| Journey 51 (professional gate) | 37/37 in each run |
| `r16_full_rehearsal.sh` | failures=0 ×2 (doc 13) |
