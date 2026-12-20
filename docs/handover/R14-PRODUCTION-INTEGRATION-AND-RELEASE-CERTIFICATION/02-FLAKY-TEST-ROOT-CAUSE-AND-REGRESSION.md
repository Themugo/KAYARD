# 02 — Flaky test root cause and three-run regression

## Test 1 — `PublishedDesignRuntime` (frontend) — FIXED, root cause proven
- Cause: the assertions on CSS variables (`--brand`, `--font-display`, `--font-sans`) ran immediately after render, but the runtime applies them in a passive effect. Under load the effect had not flushed, so the assertion raced it.
- Fix: the assertions in `src/__tests__/context/PublishedDesignRuntime.test.tsx` are wrapped in `await waitFor(...)` with a comment explaining the race. No production code changed.

## Test 2 — `visitorAnalytics` "event time is the server's" (backend) — HARDENED, root cause NOT proven
- The flake did not reproduce in any run in R14, so the cause was not observed. The likely candidate is a comparison against a `Date.now()` taken at a different moment than the request, which fails under scheduling delay.
- Hardening: `backend/tests/regression/visitorAnalytics.test.js` now takes `before` and `after` timestamps around the request and asserts the stored time lies within `[before-1, after+1]`. This removes the timing dependence of the assertion.
- Honest status: PASS in 3/3 runs, but because the original failure was not reproduced, "permanently corrected" is NOT VERIFIED for this test. It is verified only that the assertion no longer depends on a fixed instant.

## Three consecutive full runs (2026-11-29, 14:02 to about 16:00 EAT)
Commands per run: `npx vitest run`; backend `jest --experimental-vm-modules --forceExit --maxWorkers=1` per `backend/tests/*/` directory (the whole backend suite in one process runs out of memory); `ci/db-journeys/run.sh` against the disposable Postgres+PostgREST.

| Run | Frontend (Vitest) | Backend (Jest, per directory) | DB journeys |
|---|---|---|---|
| 1 | 2119 passed, 1 skipped | 4350 passed, 0 FAIL | 51/51 PASS |
| 2 | 2119 passed, 1 skipped | 4350 passed, 0 FAIL | 51/51 PASS |
| 3 | 2119 passed, 1 skipped | 4350 passed, 0 FAIL | 51/51 PASS |

Browser journey 43 (opt-in, `KAYARD_CI_BROWSER=1`) is separate: 36/36 PASS (docs 03 and 04).

## Test-only isolation added to `run.sh`
`redis-cli flushall` between journeys and `INVITATION_RATE_LIMIT_MAX=100000`, to stop the invitation rate limiter (429) leaking between journeys. Production limits are unchanged.
