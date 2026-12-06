# Stage E Handover
Date: 2026-12-06 · Base: branch r18-mobile-nav-closure-v2 @ ec490256 · Nothing staged, committed, pushed or deployed · All evidence from a DISPOSABLE local stack (PostgreSQL 16 + PostgREST + the real Express backend + Vite + Chromium). Hosted Supabase was not touched.

**Working tree:** all changes are uncommitted in `C:\Users\hp\Desktop\KAYARD-KE`; HEAD unchanged; stash `stash@{0}` untouched. The pre-existing 60 working-tree changes are preserved (now 83 entries including this stage's files).

**New migrations (not applied to hosted):** 20261208100000 info requests; 20261208110000 ownership transfer; 20261208120000 dealer_verification RLS hardening; 20261208130000 revoke client EXECUTE on privileged functions.

**Run locally:** start the disposable stack, then `backend/tests/journeys/*.live.mjs`, `rlsAudit.sh` (run after the journeys so dealer data exists), and browser `seedCore.mjs` then `core.e2e.cjs`. Restart the backend between runs (process-local rate limiters). Restart Vite if it serves stale modules. Jest needs `node --experimental-vm-modules` and `NODE_ENV=test`; `render.yaml` at repo root is needed by one registration test.

**Do not:** apply to hosted before the owner confirms DEC-F1/F2; never point automated tests at a production connection string.

**Next phase:** (1) decisions DEC-A1…F2; (2) full admin redesign and audit; (3) multi-viewport browser runs for personal/dealer/garage/ownership; (4) owner-write RLS audit and hosted function classification; (5) vitest for OwnershipTransferPage; (6) dealer ownership model (DEC-B2).
