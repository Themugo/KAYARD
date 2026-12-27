# Test evidence — 27 December 2026

Environment: Node v24.24.0, npm 11.21.3; project .nvmrc and .node-version 22.22.2; wrong runtime for complete certification. No local PostgreSQL, PostgREST, Redis or browser dependency stack. No hosted data, API calls or production credentials used. Logs in evidence/.

| Exact command | Result |
|---|---|
| `npm ci --offline --no-audit --no-fund` | EXIT 1 EBADENGINE frontend; required Node >=22.22.2 <23 |
| `cd backend && npm ci --offline --no-audit --no-fund` | EXIT 1 ENOTCACHED zod dependency |
| `node --test docs/as-consolidation/appointment-coverage.test.mjs docs/as-04/scheduling.test.mjs docs/as-02/vehicleSelection.test.mjs docs/as-07/confirmation.test.mjs docs/as-08/reportIntegrity.test.mjs` | 46 passed, 0 failed, 0 skipped; 18 new pure helper tests and 28 inherited helper tests. Not actual HTTP/DB/browser tests. |
| `node scripts/validate-auto-services-mobile-polish.mjs` | 14/14 static |
| `node scripts/validate-public-auto-services-boundary.mjs` | 17/17 static |
| `node scripts/validate-auto-services-business-hardening.mjs` | 16/16 static |
| `node scripts/validate-inspection-marketplace.mjs` | 37/37 static + real KenyaDate boundary assertion |
| `node scripts/validate-inspection-qa-contract.mjs` | EXIT 1, 8/9; inherited uploaded PDF artifact assertion remains failed (binary stream is not persisted artifact). |
| `node scripts/validate-supabase-migrations.mjs` | EXIT 0, only static filenames/versions/DDL/forbidden-content |
| `npm run typecheck` | EXIT 127, tsc missing |
| `npm run lint` | EXIT 127, tsc missing |
| `npm run test` | EXIT 127, vitest missing; no frontend tests executed |
| `npm run build` | EXIT 127, vite missing |
| `cd backend && npm test` | EXIT 1, Jest module missing; no full backend suites executed |
| `node --check` | 12 changed JS/MJS files passed: bookingService, reportService, appointmentIntegrity, serviceCoverage, bookingReplay, providerController, inspectionRoutes, providerMarketplace.schema, inspection marketplace validator, journey 70, journey 71, bookingServiceBranch test |
| Real local DB CI (journey 70 and full suite) | NOT RUN: psql/PostgREST/Redis and dependencies missing; updated real concurrency and replay asserts, no weakening |
| Browser responsive/theme/auth/console and E2E | NOT RUN: supported app runtime/build unavailable |

**Static or helper evidence is not a substitute for real API, DB, RLS, storage or browser verification.** No test was removed. The old source assertion for date generation was strengthened into executable EAT rollover assertions, and booking fixtures were updated to reflect newly mandatory duration/coverage/vehicle details and explicitly check deduplication and overlaps.
