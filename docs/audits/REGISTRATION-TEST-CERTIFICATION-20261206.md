# Registration — test certification (2026-12-06)
Environment: scratch copy of the project on Linux (Node 22), dependencies from `package-lock.json` (`npm ci --ignore-scripts`). No hosted services, no real email, no production data.

| Check | Status | Evidence |
|---|---|---|
| Baseline registration suites (pre-change) | VERIFIED | 7 suites: validation 54 tests + e2e 34 tests passed |
| Backend jest, all areas executed in batches (auth, onboarding, security, stage5c/5c1, regression, admin, auction, communications, escrow, inspection, payments, phase10, integration, reconciliation, rehearsal, resilience, support, transactions, utils, top-level) | VERIFIED with 1 pre-existing failure | all suites pass except `regression/stage5e1BrevoAdapterRetry` (1 test: expects `noreply@kayad.space`, code returns `no-reply@kayard.co.ke`; file untouched by this work, identical to the project copy) → **FAILED (pre-existing, not caused by this change)** |
| Backend vitest | VERIFIED | 11 files, 61 tests passed |
| Backend `node --test` set | VERIFIED | 34/34 passed |
| New registration remediation suite | VERIFIED | all passed in the registration run and the full batches |
| Frontend: new parity test | VERIFIED | 25/25 |
| Frontend: onboarding, context, PublicSweep1105 | VERIFIED | 16 files, 157 passed, 1 skipped |
| `tsc --noEmit` (root) | VERIFIED | exit 0 |
| Frontend full vitest suite, production build, ESLint | NOT TESTED | |
| Registration browser/E2E (mobile layout, resend UI) | NOT TESTED | |
| SQL migration executed on a disposable database; `ci/db-journeys` | BLOCKED | no Postgres in the workspace |
| Real Brevo/Turnstile calls | NOT TESTED | no credentials, by design |
| Multi-instance shared-limiter behaviour | NOT APPLICABLE / NOT TESTED | in-memory store; single instance |
| Hosted RPC / migration history | VERIFIED (read-only) | baseline report |
| Referral integrity tests | OWNER APPROVAL REQUIRED | rule not changed |
| Production readiness / live registration | NOT CLAIMED | |

Final re-run on the final files: 12 registration-related suites, **248 tests passed** (remediation, validation, e2e, dealer pending, repair, stage4 lifecycle, csrf). The complete backend sweep above was executed in batches, not as one process; it ran before one test file was repaired after a disk-full truncation (re-created and re-verified in the final run).
