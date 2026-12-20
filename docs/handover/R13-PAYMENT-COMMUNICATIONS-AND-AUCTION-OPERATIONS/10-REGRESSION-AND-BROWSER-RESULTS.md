# 10 — Regression and browser results

**Environment.** Linux container (Claude workspace), Node 22.23, PostgreSQL 16 + PostgREST (disposable DB `kayard_ci`, loopback only, 221 migrations applied from empty), disposable Redis 7 on 6391, Brevo = loopback STUB, Cloudinary stub. Date 2026-11-29. **Evidence class: local + disposable database. No staging, no provider sandbox, no production.**

| Suite | Result |
|---|---|
| DB journeys, full suite, fresh stack (run 1 of final code) | **51/51 journeys PASS, 0 failing checks** |
| DB journeys, full suite (run 2, fresh stack, for determinism) | **51/51 journeys PASS, 0 failing checks** |
| New journeys: 40 payment receipts / 41 dealer balance methods / 42 admin delivery ops | 17 / 22 / 20 checks PASS |
| Journey 18 (corrected) | 69 checks PASS |
| Backend Jest, per directory, `--maxWorkers=1` | admin 56, auction 73, auth 17, communications 10, escrow 370, inspection 101, onboarding 36, payments 2, phase10 3, reconciliation 5, resilience 25, security 135, stage5c 48, stage5c1 4, support 70, transactions 22, utils 100, validation 108 — all pass; regression: 3143 pass + 1 flaky (`visitorAnalytics`, time-sensitive; **passes alone, 38/38**); rehearsal 21 skipped (needs hosted-like DB) |
| Frontend Vitest full | 2118 pass, 1 skipped, 1 failed (`PublishedDesignRuntime` — known load flake; **passes alone, 5/5**) |
| `tsc --noEmit` | clean |
| `vite build` | built OK (chunk-size warnings only) |

**Browser / screenshots: NOT DONE.** The new screens (`/dealer/payment-methods`, winner card, admin delivery panel) are covered by component tests (5 tests) and API journeys, not by a real-browser pass. Do a manual pass on the deployed preview.

**Not regression-tested at all:** Daraja, real Brevo, staging, production, hosted-copy migrations.

## Determinism
Two consecutive full journey runs gave identical 51/51 results with no rate-limit failures. Two flaky unit tests above are timing/load related, not product failures, and are reported rather than hidden.
