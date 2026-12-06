# Independent Business Operations — Certification Record
Date: 2026-12-06 · Base: branch r18-mobile-nav-closure-v2 @ ec490256 · Nothing staged, committed, pushed or deployed · All evidence from a DISPOSABLE local stack (PostgreSQL 16 + PostgREST + the real Express backend + Vite + Chromium). Hosted Supabase was not touched.
**Status: TESTED (not CERTIFIED).**

Live J8 (30/30): pending dealer refused create/publish/edit/delete/sold/pause but may read workspace and edit profile; after the one approval the dealer pauses, reactivates, edits, removes, marks sold, reads leads and invites staff with no admin approval rows; dealer B cannot see or touch dealer A; superadmin suspension refused on the backend; reinstatement restores access with data intact. Browser D7–D12 repeat the key points through the UI.

**Gaps:** listing creation with images could not be exercised (no Cloudinary locally; rows inserted by SQL); garage/inspection day-to-day operations (booking handling, staff) were covered only at API level by earlier suites, not re-certified; role definitions for business staff are an open owner decision (DEC-E1).

## Second-pass addendum (2026-12-06)
Security finding that bears directly on independence: before migration 20261208140000 any signed-in user could write booking payment/price, review moderation, dispute resolution, staff-activation and auction-publication state straight to the database with the public key (11 of 25 probes exploitable). All client writes are now revoked and 25/25 probes are blocked, so business state can change only through the audited backend. Cross-tenant checks (dealer A vs B, other customer vs booking) pass. **Status stays TESTED.**
