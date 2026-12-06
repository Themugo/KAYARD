# Personal Registration — Certification Record
Date: 2026-12-06 · Base: branch r18-mobile-nav-closure-v2 @ ec490256 · Nothing staged, committed, pushed or deployed · All evidence from a DISPOSABLE local stack (PostgreSQL 16 + PostgREST + the real Express backend + Vite + Chromium). Hosted Supabase was not touched.
**Status: TESTED (not CERTIFIED).**

| Area | Evidence |
|---|---|
| Registration through the real form (Full name, Email, Phone, Password) → role user, status approved, no approval step | Browser P1 (390px) |
| No dealer/business/application rows created | Browser P2 |
| Duplicate email refused, one account only | Browser P3; live J1 (incl. case variants) |
| Verify → sign in through real login page → session | Browser P4 |
| Personal user refused admin API (403) and admin UI | Browser P5, P6 |
| Cannot self-enrol as dealer | Browser P7 |
| Logout ends session | Browser P9 |
| Role escalation payload (superadmin) refused | Browser P10; live J1 |
| Idempotency / lost response | Live J1-21..23 |
| No horizontal overflow | Browser P8 (390px) |

**Why not CERTIFIED:** registration forms were exercised at 390px only (not 320/360/430/tablet/desktop); duplicate **phone** is still allowed (DEC-A1); email/SMS delivery was not tested against live providers; profile-completion, private-selling and account-recovery journeys were not re-run in a browser this stage.

## Second-pass addendum (2026-12-06)
Added: the registration form for each role renders with its fields and no overflow at 320/360/390/430/820/1440 (portal matrix); the personal persona's pages (/, /profile, /saved, /notifications, /dashboard, /account/ownership, /sell) pass the six-viewport matrix. Account enforcement J11: ban kills open sessions, blocks login and refresh, does not revive after reinstatement; profile update cannot change role. **Status stays TESTED, not CERTIFIED:** the register-to-login journey itself ran at 390px only; duplicate phone (DEC-A1) is open; no live email/SMS provider.
