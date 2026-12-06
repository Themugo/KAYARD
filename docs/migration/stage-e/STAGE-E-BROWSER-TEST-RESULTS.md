# Browser Test Results (second pass)
Date: 2026-12-06 · Base: branch r18-mobile-nav-closure-v2 @ ec490256 · Nothing staged, committed, pushed or deployed · Evidence from DISPOSABLE local stacks only. Hosted Supabase untouched.
Real Chromium (Playwright) against the real Vite app and the real Express backend on a replayed database. Three scripts in `backend/tests/journeys/browser/`: `core.e2e.cjs` (journeys), `portals.e2e.cjs` (six viewports x portals), `adminCrawl.e2e.cjs` (route audit).

## A. Journey suite — core.e2e.cjs: 58/58 pass
Personal P1–P10, dealer D1–D12 (register → admin queue → pending refusal → request info → resubmit → approve → independent operation → suspend → reinstate), garage registration G1, admin businesses T1–T3, ownership transfer UI T4–T11, superadmin governance S1–S5, responsive sweep of the three new admin pages (18) — see the first-pass record for per-check detail.

## B. Portal x viewport matrix — portals.e2e.cjs: **303/303 pass, 0 fail**
Each page: loads, no horizontal scroll, no "page not found/access denied", non-empty, **no uncaught page error**. Personas are signed in through the real login page once and the same session is resized across viewports.
| Portal (persona) | Routes covered | 320 | 360 | 390 | 430 | 820 (tablet) | 1440 (desktop) |
|---|---|---|---|---|---|---|---|
| Personal | /, /profile, /saved, /notifications, /dashboard, /account/ownership, /sell | pass | pass | pass | pass | pass | pass |
| Dealer (approved) | /dealer, /dashboard, /notifications, /dealer/auction-operations, /account/ownership | pass | pass | pass | pass | pass | pass |
| Garage owner | /dashboard, /notifications, /account/ownership, /inspector/dashboard | pass | pass | pass | pass | pass | pass |
| Inspection company owner | same | pass | pass | pass | pass | pass | pass |
| Admin | /admin, applications, businesses, users, cars, reports, security-log, inspections, settings | pass | pass | pass | pass | pass | pass |
| Superadmin | /admin, applications, businesses, platform-governance, staff, settings, security-log + the four governance tabs | pass | pass | pass | pass | pass | pass |
| Public + registration | /login, /register, /forgot-password, /how-it-works, /about; the four registration role forms (Personal, Dealer, Garage & Automotive, Vehicle Inspection) | pass | pass | pass | pass | pass | pass |

## C. Limits (do not over-read)
- The matrix proves render, overflow and runtime-error freedom at six widths. It does **not** re-run every *journey* (register → approve → transfer) at every width: those ran at 390 (registration, ownership) and 1280 (admin decisions). Content-specific assertions beyond "renders" exist only where listed in A.
- Tap-target (>= 40 px) assertions apply to the new admin pages; legacy pages and the approved mobile navigation were not re-measured (4 existing admin header buttons are 34–36 px, recorded).
- Dealer/inspection workspaces that need data (image upload, bookings) are exercised without Cloudinary/payments; no live external provider was used.
- Dev-server quirk found: Vite served stale modules until restarted (twice produced false 404s / missing tabs). Not a product defect; documented in the handover.
- Screenshots: `browser-evidence/` holds the final-run captures (personal/admin/superadmin pages per viewport).
