# 15 — Browser Journey Evidence

**Evidence tier: local headless Chromium (Playwright) against a Vite dev harness and, for journeys 43/44/46/47/49, a disposable database.** None of this ran against hosted services or real providers.

## Journey 50 — R16 portals, responsive (standalone)
* File: `ci/db-journeys/50_r16_portals_browser.mjs`, harness `ci/db-journeys/portal_harness/{index.html,main.tsx}` (CI-only, Vite port 5194).
* **The backend API is stubbed** inside the script. This proves the UI contract and layout (render, interaction, no overflow), **not** server behaviour. Server behaviour is proven by journey 49 (below).
* Result: **194 / 194 PASS** (`evidence/journey-50-browser.txt`).
* Covers six scenarios at eight widths (320–1440 px); scenario list and per-check detail are in doc 16. Includes: customer sees the estimate total (KES 9,473.33) and no internal notes; garage mechanic sees a restricted tab set; the professional portal labels declarations as "not yet verified"; the admin queue opens the qualification file and Reject is disabled on opening a review; keyboard tab-list navigation.

## Journey 49 — garage and professionals against the real SQL (not a browser journey)
* `ci/db-journeys/49_r16_garage_and_professionals.mjs` drives the real RPCs on the disposable DB through the backend services: **55 / 55 PASS** in the final runs. Included in `run.sh`.

## Regression browser journeys (inside `run.sh`, `KAYARD_CI_BROWSER=1`)
Three consecutive full runs, each `overall=PASS`; journeys 43 (browser UI), 44 (two auto-services models), 46 (R15 legacy inspector + tenant isolation), 47 (R15 migration rehearsal) and 49 each `fails=0` in all three runs.

## Not run this segment
* Journeys 45 and 48: re-run after R16B, PASS (see R16B re-run below).
* Real-device testing (physical phones/tablets): **NOT RUN**.
* Safari/Firefox: **NOT RUN** (Chromium only).
* Screen-reader testing: **NOT RUN** (keyboard Tab traversal only).

## R16B re-run
Journey 50: 194/194. Journeys 45 (registration) 38/38 and 48 (public discovery) 28/28 re-run after R16B — PASS. Journey 43 passed inside each `run.sh` run. Real devices, Safari/Firefox and screen readers: NOT RUN.
