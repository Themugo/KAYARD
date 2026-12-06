# Stage E Handover (second pass)
Date: 2026-12-06 · Base: branch r18-mobile-nav-closure-v2 @ ec490256 · Nothing staged, committed, pushed or deployed · Evidence from DISPOSABLE local stacks only. Hosted Supabase untouched.

**Working tree:** all changes uncommitted at `C:\Users\hp\Desktop\KAYARD-KE`. HEAD unchanged; stash `stash@{0}` untouched.

**New this pass:** migrations 20261208140000 (revoke all client write privileges), 20261208150000 (revoke client EXECUTE on aggregate/trigger functions); backend `/api/admin/governance/{privileged-accounts,audit,security-signals}`; Platform Governance tabs; vitest for the ownership page and governance tabs; regenerated `src/styles/dark-theme.generated.css`; scripts `rlsWriteAudit.sh`, `accountEnforcement.live.mjs`, `browser/portals.e2e.cjs`, `browser/adminCrawl.e2e.cjs`; docs: SECURITY-AUDIT-REPORT, DEALER-OWNERSHIP-DESIGN-OPTIONS, MIGRATION-CHRONOLOGY-INVESTIGATION, HOSTED-MISSING-FUNCTION-RECLASSIFICATION (.md/.csv). Earlier versions of the register and certification are in `history/`.

## Exact commands
- Backend jest (ESM; **run in chunks, a single process is OOM-killed**): `cd backend && env -i PATH=$PATH HOME=$HOME NODE_ENV=test node --max-old-space-size=2048 --experimental-vm-modules ./node_modules/jest/bin/jest.js --forceExit --silent --maxWorkers=2 <20 files>` (file list from `... jest.js --listTests`). Do **not** source the stack env (it sets NODE_ENV=development and breaks test seams).
- Frontend: `npx vitest run` (needs the full tree incl. `public/`). Backend: `cd backend && npx vitest run --config vitest.config.js` and `node --test --test-force-exit tests/response-lifecycle.test.js tests/node/personalListingEligibilityProjection.test.js tests/node/dealerLifecycleUnits.test.js`.
- Disposable stack: PostgreSQL 16 on 54329 (`build_core_e.sh` replays all migrations; stubs for `rls_auto_enable()` and the realtime publication), PostgREST + proxy, Express on 5055 (set `RATE_LIMIT_MAX=100000` for crawlers), Vite on 5173 (**restart Vite after source changes** — it served stale modules twice). Restart the backend between login-heavy runs.
- Journeys: `node backend/tests/journeys/<name>.live.mjs`; DB audits: `bash backend/tests/journeys/rlsAudit.sh` (after journeys) and `rlsWriteAudit.sh`; browser: `seedCore.mjs > creds.json` then `E2E_CREDS=creds.json node core.e2e.cjs | portals.e2e.cjs | adminCrawl.e2e.cjs` with Playwright.
- Ledger: `bash supabase/stage-e/run_all.sh`.

**Never:** apply anything to hosted, point tests at a production connection string, or grant write privileges back to anon/authenticated without a per-table column review.

**Next phase:** (1) owner decisions in the register; (2) read-only hosted inspection with approval, then renumber and apply migrations in a controlled window; (3) 13-area admin redesign + click-level audit; (4) journey-level viewport coverage; (5) dealer ownership per approved option; (6) resolve Brevo sender test and the Bids tab.

## Addendum 2026-12-06 (registration, structure, size)
* Registration suites: `REQ=1 bash stack.sh` (production verification policy) then `REQ_VERIFY=1 node backend/tests/journeys/registrationMatrix.live.mjs` (83/83) and `node backend/tests/journeys/browser/registration.e2e.cjs` (132/132; Vite on :5173; `E2E_ROLES=` and `E2E_VIEWPORTS=` narrow a run). Without `REQ=1` verification is optional (development policy, 79/79).
* Repository tidy-up: see `docs/STRUCTURE.md`; moves done by `scripts/restructure-2026-12-06.sh` (git mv, history preserved; `reports/` is now `docs/reports/`). Six duplicate components under `src/components/features/common/` are now one-line re-exports of `src/components/*` (tsc clean for those files, 51 related vitest tests pass).
* Size: see `STAGE-E-REPOSITORY-SIZE-INVESTIGATION.md` (83 % of the old zip was screenshots; ship the lean source zip plus a separate evidence archive).
