# Core Platform Gap Register
Date: 2026-12-06 · Base: branch r18-mobile-nav-closure-v2 @ ec490256 · Nothing staged, committed, pushed or deployed · All evidence from a DISPOSABLE local stack (PostgreSQL 16 + PostgREST + the real Express backend + Vite + Chromium). Hosted Supabase was not touched.

| # | Gap | Severity | Status |
|---|---|---|---|
| 1 | Pending dealer could publish (progressive access) | High | Fixed, tested |
| 2 | Dealer could self-approve at DB level | High | Fixed (local), hosted unverified |
| 3 | Privileged `kayad_*` functions callable by anon/authenticated | High | Fixed (local), hosted unverified |
| 4 | No ownership transfer for businesses | High | Garage/inspection implemented and tested; dealer BLOCKED (DEC-B2) |
| 5 | No admin view of businesses/owners | Medium | Implemented (Businesses & Ownership) |
| 6 | No superadmin governance workspace | Medium | Read-only implemented; mutation controls absent |
| 7 | Request-info + approve CHECK violation | Medium | Fixed, regression J7 |
| 8 | Duplicate phone allowed | Medium | Open (DEC-A1) |
| 9 | Garage/inspection onboarding policy undefined | Medium | Open (DEC-C1/C2) |
| 10 | Full 13-area admin redesign and audit of existing admin pages | Medium | NOT DONE |
| 11 | Other owner-write RLS policies untested | Medium | Open |
| 12 | ~52 hosted-missing functions not re-classified | Medium | Open |
| 13 | `rls_auto_enable` / realtime publication need stubs on replay | Low | Documented |
| 14 | Browser multi-viewport coverage limited to admin pages | Medium | Open |
| 15 | No vitest for OwnershipTransferPage | Low | Open |
| 16 | 4 admin header buttons 34–36px | Low | Recorded, unchanged |
