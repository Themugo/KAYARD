# Independent Business Operations — Certification Record
Date: 2026-12-06 · Base: branch r18-mobile-nav-closure-v2 @ ec490256 · Nothing staged, committed, pushed or deployed · All evidence from a DISPOSABLE local stack (PostgreSQL 16 + PostgREST + the real Express backend + Vite + Chromium). Hosted Supabase was not touched.
**Status: TESTED (not CERTIFIED).**

Live J8 (30/30): pending dealer refused create/publish/edit/delete/sold/pause but may read workspace and edit profile; after the one approval the dealer pauses, reactivates, edits, removes, marks sold, reads leads and invites staff with no admin approval rows; dealer B cannot see or touch dealer A; superadmin suspension refused on the backend; reinstatement restores access with data intact. Browser D7–D12 repeat the key points through the UI.

**Gaps:** listing creation with images could not be exercised (no Cloudinary locally; rows inserted by SQL); garage/inspection day-to-day operations (booking handling, staff) were covered only at API level by earlier suites, not re-certified; role definitions for business staff are an open owner decision (DEC-E1).
