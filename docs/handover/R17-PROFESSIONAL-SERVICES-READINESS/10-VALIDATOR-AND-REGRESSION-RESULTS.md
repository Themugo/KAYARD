# 10 — Validator & Regression Results (R17 Phase 10)

All results are from this tree on a **disposable local** Postgres/PostgREST stack. Logs: `evidence/r17-*.txt`. Hosted/production were not touched.

## Static / build
| Check | Result |
|---|---|
| `tsc --noEmit` | PASS (rc=0), re-run after final edit |
| `vite build` | PASS (rc=0) |

## Unit / integration suites
| Suite | Result |
|---|---|
| Frontend Vitest (final, after all edits) | **248/248 files, 2157 passed, 1 skipped** (`r17-vitest-final.txt`) |
| Backend Jest per directory (first sweep) | 4,518 passed, 2 failed → both were genuine R17 fallout (old fixture vs new eligibility gate), **fixed** (13/13); `regression + inspection + admin` re-run after fix: **194 suites, 3,428 passed, 0 failed** |
| Backend Jest `rehearsal` dir | 21 skipped by design (needs a restored database — doc 09) |
| Backend Vitest (`vitest.config.js`) | 11 files, 61 passed. These include the 9 top-level files that `jest.config.js` deliberately ignores; the "FAIL" lines for them in the Jest top-level pass are the ignore-pattern artefact, not test failures |
| Backend `node:test` | 27/27 pass |

Defects the sweep caught in R17's own changes (all fixed, listed in doc 12): stale dark-theme layer; off-palette colours (brand validator); outdated booking-test fixture; journey-50 admin screen crashing when the new "attention" endpoint returned no `items` (component hardened + harness mock added).

## Validators (358 `validate-*.mjs`)
**355 PASS, 3 FAIL (all environmental, none a code defect).** First sweep: 354 pass + `brand-palette-convergence` (fixed → PASS). Those previously failing in R16B and now resolved:

| Prior failure (R16B) | Now | Classification |
|---|---|---|
| validate-wave3-convergence | **PASS** | resolved — 28 undocumented routes documented in `openapi.yaml` from the real route/service code (no invented schemas); OpenAPI 1175/1175 |
| validate-release | **PASS** | resolved (same cause) |
| validate-system-handover-core | **PASS** | resolved (same cause) |
| validate-communications-provider-certification | FAIL | **BLOCKED — owner credentials**: "email certification requires its provider credential set" (Brevo/Daraja) |
| validate-live-runtime | FAIL | **BLOCKED — environment**: needs hosted `SUPABASE_URL` / service-role key (deliberately not provided) |
| validate-local-supabase | FAIL | **BLOCKED — environment**: `supabase start` needs Docker, unavailable in this sandbox |

## Database journeys (`ci/db-journeys/run.sh`, `KAYARD_CI_BROWSER=1`) — three consecutive runs, reported separately
| Run | Journeys passing | Overall |
|---|---|---|
| 1 | 58/58 | PASS |
| 2 | 58/58 | PASS |
| 3 | 58/58 | PASS |

Disclosure: run 1 began before the final colour-token/dark-theme/admin-panel UI edits; runs 2–3 began after the colour change but before the admin-panel hardening. Those edits are presentation-only (no SQL, API or service change) and were re-verified by: Vitest full (248/248), tsc, brand validator, and the browser journey below. A fourth full journey run was not repeated for them.

Standalone browser journeys: 45 PASS, 48 PASS, **50: first run 178/194 (a real defect, fixed) → re-run 194/194**.
Journey 52 (R17): **67/67**. Journey 51 (gate), 49 (garage), 44, 46, 47 inside each run: PASS.

## Rehearsals
* `r16_full_rehearsal.sh` (forward / rollback / re-apply, incl. M4): failures=0.
* `r17_snapshot_mechanism_test.sh`: failures=0 — proves the replay/rollback **mechanism** only (doc 09).

## Not run / cannot be claimed
Restored-hosted rehearsal (BLOCKED), live email/SMS/M-Pesa certification (BLOCKED), `supabase start` stack (Docker).
