# Admin Governance Certification Report — Slice E1 only
Environment: local (Postgres 16 `core_e`, API :5055, Node 22, Vitest, Jest). NOT hosted, NOT production.
| Suite | Result |
|---|---|
| `backend/tests/journeys/dealerStaffE1.live.mjs` (59 checks, Local API/DB) | 59 passed / 0 failed |
| `coreOperations.live.mjs` (regression) | 30 / 0 |
| Vitest full frontend | 253 files, 2241 passed, 1 skipped, 0 failed |
| Jest team regression (invitation lifecycle 33, roles 13, least-privilege 37, route policy 13, employment 26, org selector 5, column contract 5, profile/team auth 41, delegation 10, emails 7, dealer isolation 179, launch flows 6) | all passed after deliberate contract updates (below) |
| Governance E1 SQL (58) / permission unit (11) | previously passed (earlier slice) |
| ESLint on changed files | 0 errors (156 pre-existing `any` warnings) |
| tsc (changed files) | no errors in changed files |
| Migration rollback → re-apply on scratch DB | passed, rows preserved |
Tests changed on purpose (contract changes, not weakened): reason now required for suspend/end-employment (4 Jest, 3 Vitest), route count 23→24 with approval-gate assertion, ordering regex, mock export list, wording of truthful delivery notices.
Not run/unverified: browser (Playwright) journeys and responsive widths for the Team page; real e-mail provider; hosted DB; **the full backend Jest suite did NOT complete**: I stopped it after it stalled (only 9 suites reported in ~20 min). Those 9 reported failures (runbook/k8s/onboarding-readiness suites) failed on ENOENT because my test tree lacks `runbooks/` and k8s files; they are unrelated to E1 but were not re-run in your full repo — UNVERIFIED. Run `npm run test:jest` in your repo before merging.
