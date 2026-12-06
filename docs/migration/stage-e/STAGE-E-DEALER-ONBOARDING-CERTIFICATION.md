# Dealer Onboarding — Certification Record
Date: 2026-12-06 · Base: branch r18-mobile-nav-closure-v2 @ ec490256 · Nothing staged, committed, pushed or deployed · All evidence from a DISPOSABLE local stack (PostgreSQL 16 + PostgREST + the real Express backend + Vite + Chromium). Hosted Supabase was not touched.
**Status: TESTED (not CERTIFIED).**

Verified end to end through the real UI and backend: dealer registers through the form (role dealer, status pending, D1) → admin sees the registered dealer immediately with no decision buttons (D2) → pending dealer refused listing changes by the backend (D3) → admin requests information via UI, dealer notified (D4) and sees the stage and message (D5) → resubmits → admin approves via UI (D6). Journey J7 covers approve/reject/suspend straight after request-info (fixes a CHECK-constraint defect found by the first browser run). Live journey coreJourney: 127/127.

Authority: request-info is available to any admin; approve/reject follow `dealerDecisionAuthority` (default owner_only). 

**Why not CERTIFIED:** dealer registration was run at 390px and admin review at 1280px only; document upload to cloud storage not testable locally (Cloudinary not configured); email delivery not live.

## Second-pass addendum (2026-12-06)
Added: dealer workspace routes and the dealer registration form pass the six-viewport matrix; J11 shows a suspended dealer's open session is refused for dealer APIs and that ordinary admins cannot ban dealers directly (SUSPENSION_REQUIRES_APPROVAL). Legacy admin approve/verify routes were checked: both are behind the same decision-authority gate. **Status stays TESTED.** The onboarding journey ran at 1280/390 only.
