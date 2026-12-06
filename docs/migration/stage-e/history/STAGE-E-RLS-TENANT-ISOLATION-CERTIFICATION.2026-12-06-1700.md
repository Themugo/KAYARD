# RLS & Tenant Isolation — Certification Record
Date: 2026-12-06 · Base: branch r18-mobile-nav-closure-v2 @ ec490256 · Nothing staged, committed, pushed or deployed · All evidence from a DISPOSABLE local stack (PostgreSQL 16 + PostgREST + the real Express backend + Vite + Chromium). Hosted Supabase was not touched.
**Status: TESTED locally on a replayed database; hosted state UNVERIFIED. Not CERTIFIED.**

Findings fixed (additive migrations, repeat-applied, rollback SQL in headers):
1. `20261208120000` — a pending dealer could self-approve at the DB level (owner insert/update policies on `dealer_verifications`); policies dropped, write privileges revoked from anon/authenticated.
2. `20261208130000` — 20 privileged `kayad_*` functions were executable by anon/authenticated (Supabase default privileges survive `REVOKE FROM PUBLIC`); e.g. `kayad_create_dealer_listing_atomic` ran and only stopped at a subscription check. Now service_role only. RLS helpers, triggers and engagement counters deliberately left.
3. New transfer tables/functions are denied to clients from creation.

Evidence: `rlsAudit.sh` 16/16 on the freshly rebuilt DB (dealer sees only own rows; users/user_auth denied; no self-approval; transfers and privileged functions denied); live isolation checks in J8 (dealer B vs A).

**Fresh-DB replay:** all migrations including the three new ones replay with **fails=0**, using local stubs for the hosted-only `rls_auto_enable()` function and the `supabase_realtime` publication. This is a stub, not parity — the replay is "clean with documented stubs", not a claim of hosted equivalence.
**Not done:** the other owner-write policies (inspection_bookings customer update, reports, reviews…) were listed but not tested; the ~52 hosted-missing functions were not re-classified this pass (earlier register stands); hosted parity of the grants is unknown. **Rollback:** each migration header carries reverse SQL; rollback was documented, not executed.
**Chronology note:** the 20261208xxxxxx timestamps (and the 20261207 ledger set) are future-dated relative to today (2026-12-06) but ordered after the committed chain (latest 20261206090000); rename before hosted application if a stricter clock rule applies.
