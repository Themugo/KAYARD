# 10 — Regression and browser evidence

Three consecutive full runs, each executed end to end (`validation-logs/regression-summary.log`, per-run folders alongside). No code changed during or between runs.

| Check | Run 1 | Run 2 | Run 3 |
|---|---|---|---|
| `tsc --noEmit` | PASS | PASS | PASS |
| Vitest (frontend) | 2,121 passed / 1 skipped (245 files) | same | same |
| Production build | PASS | PASS | PASS |
| Backend Jest, per directory (`--maxWorkers=1`) | 4,360 passed, 0 FAIL | same | same |
| DB journeys incl. browser journey 43 (`KAYARD_CI_BROWSER=1`) | 55/55 PASS | 55/55 | 55/55 |
| Validators (358 scripts) | 324 pass / **34 fail** | same | same |

Baseline targets: frontend 2,121/1, backend 4,360, journeys (52 at the R14 baseline; 55 now with journeys 44, 46, 47), tsc and build clean — all met. Journeys include migration rehearsal (47: 8/8), tenant isolation + legacy + notifications (46: 43/43).

## Validators — honest status: FAIL (34), unchanged from baseline
The same 34 scripts fail identically on the **untouched Auto Services baseline** (re-run against the extracted baseline: 34/34 also fail). Causes seen: missing `backend/.env.example` path in this workspace, missing local Supabase config, OpenAPI documents 1147/1175 mapped routes, release-gate composite. They are pre-existing and not introduced by R15, but they are **not green**; the two-model validators (registration, onboarding, roles) pass. Triage of the 34 is a recommended follow-up, not done in R15.

## Follow-up pass (after the three runs)
After the second work session (accept/confirm notifications, validator fixes) one further full run was executed: tsc PASS, Vitest 2,121/1, build PASS, backend 4,360 with 0 FAIL, journeys 55/55 (journey 46 now 45/45), validators **326 pass / 32 fail** (was 324/34). Fixed: `validate-release` (workspace-only `ci/db-journeys/out/mig.tmp`, not shipped), `validate-phase40` (new secrets-free `backend/.env.example` and a tolerant read), `validate-unified-personal-dashboard-consolidation` (stale five-type assertion replaced by the four-type two-model rule). Log: `validation-logs/followup/`.

## Second follow-up pass (validator triage, discovery UI)
Validators now **349 pass / 9 fail** (from 324/34). 25 failures were stale assertions pinned to refactored code (Vercel rewrite array indices after a sitemap rule was inserted, admin sidebar permission refactor, quick-action labels, `/showroom/` robots contract, communication event moved to `auctionEngagement`, write-route baseline of 76 now 78 guarded, etc.); each was checked against the live behaviour first, and the current behaviour is equal or stronger. One assertion was strengthened (API rewrite must precede the SPA fallback).
**Remaining 9 (not fixed, with reason):**
| Validator | Reason | Owner |
|---|---|---|
| `brand-palette-convergence`, `homepage-final-enforcement`, `homepage-search-metadata` | pin the owner-approved homepage / palette / SEO title; code and validator disagree and only the owner can say which is approved | owner decision |
| `communications-provider-certification` | needs Brevo credentials in the execution environment | BLOCKED (credentials) |
| `live-runtime` | needs `SUPABASE_URL` / service key against a live project | BLOCKED (credentials) |
| `local-supabase` | needs the Supabase local stack (Docker) | BLOCKED (infra) |
| `wave3-convergence` | 28 pre-existing dealer-platform / communications / verification routes undocumented in `backend/openapi.yaml` (none are Auto Services routes) | documentation debt |
| `system-handover-core`, `release` | composites that fail only because of the OpenAPI and homepage validators above | follow the above |

**Final numbers for this pass:** tsc PASS; Vitest 2,124 passed / 1 skipped (246 files, +3 ProviderCard tests); build PASS; backend 4,360 passed, 0 FAIL; validators 349/358; journeys **55/55 with `KAYARD_CI_BROWSER=1`** (re-run after the port fix, journey 43 PASS), plus standalone journeys 45 (38/38) and 48 (28/28). The tsc/Vitest/build/backend/validator numbers come from the run before the journey-only port fix; the fix touched only `ci/db-journeys/45` and `48`.

**Journey 43 regression caught and fixed during this pass:** the new journey 48 first reused port 5199 (journey 43's port) and `vite.kill()` left the real Vite child alive, so journey 43 saw a 502 on its session check. 48 now has its own port (5196) and journeys 45 and 48 kill the whole process group; no Vite process remains after a run.

## Browser evidence
- Journey 45 (registration chooser, 1024/1280/1440/1750 px): **38/38 PASS** (`browser-evidence/*.png`).
- Journey 43 browser UI journey: PASS inside the three journey runs.
- Journey 48 — public Auto Services marketplace page in a real browser at 360/768/1280 px, populated and empty states: **28/28 PASS**. The `/api/**` calls are **stubbed** (UI contract only: canonical model badge shown for classified rows, none invented for unclassified, no legacy type text, no overflow, no page errors). Backend discovery filtering and field allowlist are certified separately (journeys 44/46). Evidence: `browser-evidence/discovery-*.png`.
- Business portal (owner/staff) UI pages: **NOT RUN** (API-level coverage only).
- Provider (Daraja/Brevo) certification: **BLOCKED** (owner credentials).
