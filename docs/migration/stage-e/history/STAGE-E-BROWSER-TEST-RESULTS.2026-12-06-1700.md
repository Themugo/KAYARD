# Browser Test Results
Date: 2026-12-06 · Base: branch r18-mobile-nav-closure-v2 @ ec490256 · Nothing staged, committed, pushed or deployed · All evidence from a DISPOSABLE local stack (PostgreSQL 16 + PostgREST + the real Express backend + Vite + Chromium). Hosted Supabase was not touched.
Script: `backend/tests/journeys/browser/core.e2e.cjs` (Playwright/Chromium, real login pages, real backend). Result: **58/58 pass, 0 fail** (last run after two test-side load-timing waits were added; an earlier run's only failures were that timing plus a stale Vite dev server returning 404 for `/account/ownership`).

| Journey | Checks | Viewport actually run |
|---|---|---|
| Personal (register, duplicate, verify, login, authz, logout, escalation) | P1–P10 | 390 |
| Dealer (register, admin queue, pending refusal, request info, approve, ops, suspension, reinstate) | D1–D12 | dealer 390 registration; admin/dealer flows 1280 |
| Garage registration | G1 | 390 |
| Admin Businesses (list, detail, dropdown) | T1–T3 | 1280 |
| Ownership transfer UI | T4–T11 | 390 |
| Superadmin governance + admin restriction | S1–S5 | 1280 |
| Responsive sweep: Applications, Businesses, Platform Governance — no horizontal scroll, controls ≥ 40px | 18 | 320, 360, 390, 430, 820, 1440 |
| No uncaught page errors | Z1 | — |

**Honest scope:** only the three admin pages were swept across all six viewports. The personal, dealer, garage and ownership-transfer journeys ran at one viewport each, so multi-viewport coverage of those journeys is **not** established. Screenshots from the final run were not retained. Earlier `applications.e2e.cjs` 31/31 on one page.
