# Core Platform Gap Register (second pass)
Date: 2026-12-06 · Base: branch r18-mobile-nav-closure-v2 @ ec490256 · Nothing staged, committed, pushed or deployed · Evidence from DISPOSABLE local stacks only. Hosted Supabase untouched.
| # | Gap | Severity | Status |
|---|---|---|---|
| 1 | Pending dealer could publish | High | Fixed, tested |
| 2 | Dealer self-approval at DB level | High | Fixed locally (hosted unverified) |
| 3 | Privileged `kayad_*` functions callable by clients | High | Fixed locally; all 20 verified individually |
| 4 | **Any signed-in user could write payment/price/moderation/staff/auction state directly (11/25 probes exploitable)** | **High** | **Fixed locally (migration 20261208140000); hosted unverified** |
| 5 | Aggregate auction-signal and trigger functions client-executable | Low | Fixed locally |
| 6 | Garage/inspection ownership transfer | High | Implemented, tested |
| 7 | Dealer ownership transfer | High | BLOCKED — design options written, owner decision DEC-B2 |
| 8 | Business directory for admins | Medium | Implemented, tested |
| 9 | Superadmin governance: roster, audit history, security signals | Medium | Implemented, tested; admin-role mutation stays owner-gated (DEC-G1) |
| 10 | Full 13-area admin redesign | Medium | NOT DONE (areas mapped; 4 new, rest existing/unchanged) |
| 11 | Click-level audit of every legacy admin control | Medium | NOT DONE (route-level audit done) |
| 12 | Bids "suspicious" tab has no data source | Medium | Open (DEC-G2) |
| 13 | Storage bucket/object policies | Medium | BLOCKED (hosted-only) |
| 14 | Hosted grants/policies/definitions unread; 8 owner-governance functions undefined locally | High | BLOCKED on DEC-F2 |
| 15 | Duplicate phone allowed | Medium | Open (DEC-A1) |
| 16 | Garage/inspection onboarding policy | Medium | Open (DEC-C1/C2) |
| 17 | Non-owner superadmin sees 403s on owner-only widgets | Low | Open |
| 18 | Journeys (not just page loads) at every viewport | Medium | Open |
| 19 | Migration timestamps future-dated (12 files) | Medium | Documented, DEC-F1 |
| 20 | ~52 hosted-missing functions | Medium | Reclassified (P1 18 / P2 11 / P3 23); hosted action pending |
