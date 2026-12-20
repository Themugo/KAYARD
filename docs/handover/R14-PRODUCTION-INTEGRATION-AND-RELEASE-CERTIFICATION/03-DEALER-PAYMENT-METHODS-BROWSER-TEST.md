# 03 — Dealer payment methods: real-browser test

**Environment:** Chromium (Playwright, headless) → Vite dev server (port 5199) → disposable backend → disposable PostgreSQL 16 (221 migrations). Journey `ci/db-journeys/43_browser_ui.mjs`; run opt-in with `KAYARD_CI_BROWSER=1`. Sessions are real logins whose cookies are handed to the browser context. Date 2026-11-29. Evidence class: **browser + disposable DB**. Screenshots: `ci/db-journeys/out/browser/` (copied into the ZIP under `docs/handover/R14-…/browser-evidence/`).

| Role | Route | Action | Result |
|---|---|---|---|
| Dealer owner | `/dealer/payment-methods` | open | PASS — heading, four methods, "NOT a KAYARD KE M-Pesa payment" and "does not collect or verify" text |
| Owner | same | invalid Paybill `12ab` → Save | PASS — refused, no row stored |
| Owner | same | valid Paybill + reference + "Show to buyers" → Save | PASS — stored enabled |
| Owner | same | reload | PASS — value persists, "What buyers see" preview lists Paybill |
| Owner | same | incomplete Bank + enable | PASS — server refuses, nothing enabled |
| Team manager with `canEditSettings` | same | open | PASS after fix (R14 found the route guard redirected them home; `RequireDealerOrTeamMember` added) |
| Sales staff without the permission | same | open | PASS — no payment values shown (server 403) |
| Other dealer | same | open | PASS — sees none of A's values |

## Responsive (320, 360, 390, 430, 768, 1024, 1280, 1440)
No horizontal page overflow at any width: **PASS ×8** (also for Admin → Communications, ×8). Screenshots for each. Keyboard: Tab reaches ≥4 controls and ≥60% show a visible outline/ring: PASS on both pages.

## NOT verified in the browser (stated honestly)
* **Winner-facing "Pay the dealer directly" card** on the auction page — verified through the API (journey 41) and a component test only; seeding an ended auction with a full room payload for the UI was not done. **NOT VERIFIED (browser).**
* Touch-target size (≥44px), dialogs, dropdown behaviour per width, loading/empty/error states as screenshots: not asserted. Visual check of the 390px and 1280px screenshots by eye only (form is single-column, readable, no clipping).
* The visible "Save" button styling at 390px is plain text-like (class `btn btn-primary` is not styled in the dev server render) — cosmetic, to review on the deployed build.
* Console: no uncaught page errors during the dealer session (PASS).
