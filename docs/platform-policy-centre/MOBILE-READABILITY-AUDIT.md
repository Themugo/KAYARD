# Mobile readability audit (2026-12-19)

**Complaint:** on phones the app looks very small, not like an app for everyone (screenshot: listing wizard, ~10-12px text).

**Measured (Chromium, 390px, mocked API; share of visible characters under 13px):**
| Screen | Before | After |
|---|---|---|
| /register | 89% | 1% (only the 7px "VEHICLE MARKETPLACE" logo tagline, left as the approved brand lockup) |
| /login | 55% | 3% (bottom-nav labels at 12px) |
| Create listing shell | not measured before | 7% (bottom-nav labels) |
Cause: 9-12px text used across the app (Tailwind `text-xs`, `text-[9..13px]`, ~60 authored CSS rules). `styles/mobile.css` and `accessibility.css` exist but are never imported.

**Fix:** `src/styles/mobile-type-floor.css`, loaded last in `main.tsx`, `@media (max-width: 767px)` only: text >=14px, captions/labels >=13px, form controls 16px (also stops iOS auto-zoom) and 48px high, buttons >=44px. Desktop/tablet unchanged. Guard test: `src/__tests__/release/mobileTypeFloor.test.ts`.

**Not verified:** the multi-step listing form itself (the mock account had no access, so only its shell rendered); step pills, photo grid, pricing step and dealer/admin screens on a real phone. Check them on your phone after deploy and send screenshots of anything that wraps badly.
