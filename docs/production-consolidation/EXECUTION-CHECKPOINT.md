# Execution checkpoint — clean main reconciliation (2026-12-27)

Base: `origin/main` 6aa7d8e (support Resolution Centre redesign). Verdict: **PARTIALLY CERTIFIED — not release-ready.**
Nothing here was pushed, merged, deployed or applied to a hosted database.

## Done in this checkpoint (evidence = commands run locally, Node 24 sandbox, locked dependencies)
- Cleanup: removed generated logs (`docs/as-consolidation/evidence`, `docs/escrow-redesign/evidence`) and two generated 12 MB occurrence registers; no code, test or script reads them. Functional images in `public/` and `src/` untouched. No history rewritten.
- `tsc --noEmit`: was failing on main (`BookingConfirmation.tsx` TS2740); fixed, now 0 errors.
- Inspection backend tests: `as02VehicleSchema.test.js` imported `vitest` under jest (failed in the backend run) -> jest globals; `r17CapacityAndPrivacy` slot test updated for duration-aware availability. 19 suites / 281 tests pass.
- Frontend tests: main had 3 failing files (dark-theme layer stale, support tests written for the pre-redesign button, inspections test for an old label). Fixed by regenerating the dark layer and aligning the tests to the redesigned UI (support flow is now Review case -> Create support case). The dark-theme "intermittent failure" is this stale-generated-file effect, not flakiness: the test rewrites the file, so the first run fails and the next passes.
- Backend jest, 9 chunks over every test file: all exit 0 (5,134 passed, 21 skipped).
- Production build: `vite build` succeeds.
- AS-04/AS-06 candidate migrations `20261227090000_inspection_appointment_overlap.sql` and `20261227091000_inspection_booking_replay.sql` rehearsed on a disposable PostgreSQL 16 with all 279 migrations replayed: journey `83_inspection_appointment_integrity` 17/17 (derived window, overlap rejected, adjacent allowed, 8-way concurrent race has exactly one winner, cancelled releases window, status-only reinstatement cannot reclaim an occupied window, grid/duration/package-owner checks, customer-scoped replay key with 6 concurrent retries -> one booking + one history row, helpers not executable by anon/authenticated).

## Still failing / open
- `validate-inspection-qa-contract.mjs` fails its stored-PDF-artifact assertion (documented in `docs/as-consolidation/EXECUTION-STATE.md`). Not weakened: restoring the stored artifact or an explicit approval of the private streamed-binary contract is required.
- AS-06 UI gate stays closed. Durable owner-scoped draft, atomic final revalidation, AS-08 atomic report transaction / evidence authorization / QA flow, AS-09..AS-24 and provider white-label are not implemented.
- Not run: browser journeys, 8-width responsive certification, 300/1,000-vehicle and 4,000-review datasets, GitHub Actions, CodeQL, Gitleaks, hosted DB inspection.
- Hosted DB lags main (see earlier hosted audit): the two candidate migrations above and earlier unapplied migrations need explicit approval one by one.

## Next exact action
Review and merge the cleanup branch via PR (squash), then implement the AS-06 durable draft and AS-08 atomic report transaction against the rehearsed schema, then the remaining packages.

## Checkpoint 2026-12-28 — CI green on top of main 3404f324 (#362)
- Rebased the clean-up on current main: generated logs/registers removed, BookingConfirmation typing, jest-compatible AS-02 test, duration-aware slot test, journey 83, auction live-room hardening.
- New failure on main from #361: admin force-end now requires an intervention reason; test updated and a missing-reason case added.
- Gitleaks: 230 historical findings reviewed (hash manifests, placeholders, anon JWT, fixtures); baseline in `.gitleaksignore` by fingerprint; full-history scan = no leaks. No rule weakened, history not rewritten.
- Run locally: tsc 0 errors; vite build OK; vitest 284 files / 2,496 passed; backend jest 9 chunks exit 0 (5,199 passed, 21 skipped); journey 83 PASS; validators pass.
- Not run: GitHub Actions, browser/responsive certification; `validate-inspection-qa-contract` stored-PDF assertion remains open.
