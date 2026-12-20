# KAYARD KE — repository structure (maintenance guide)

Last tidied: 2026-12-06. Rule of thumb: **source code lives in a code folder, everything written about the code lives under `docs/`, and nothing generated lives in the repo root.**

## Root (keep it short)
| Path | What it is |
|---|---|
| `src/` | React + Vite frontend (the only frontend) |
| `backend/` | Express API, services, middleware, backend tests (`backend/tests`) |
| `supabase/` | `migrations/` (ordered by timestamp, never edit an applied file), `certification-tests/` disposable-database certification tests (ledger, identity, subscriptions, refunds) |
| `lib/` | shared workspace packages (`api-client-react`, `api-spec`, `api-zod`, `db`) |
| `public/` | static assets served as-is |
| `scripts/` | build, validation and one-off tooling. `scripts/legacy/` holds retired one-offs |
| `ci/` | database-journey harness used by `.github/workflows/db-journeys.yml` |
| `e2e/` | Playwright end-to-end tests |
| `tests/` | root Vitest tests (included by `vitest.config.ts`) |
| `runbooks/` | operator runbooks and candidate SQL |
| `helm/`, `k8s/`, `grafana/`, `nginx/` | deployment, observability |
| `load-tests/` | performance tests |
| `proposed-patches/` | patches awaiting owner approval (see its README) |
| `docs/` | **all documentation and evidence** (below) |

Root config files (`package.json`, `vite.config.ts`, `tsconfig*.json`, `Dockerfile.frontend`, `docker-compose.yml`, `render*.yaml`, `vercel*.json`, `nginx*.conf`, `*.bat`) stay in the root because tools look for them there.

## `docs/`
| Path | Contents |
|---|---|
| `docs/migration/stage-e/` | **current** Stage E certification, register, security audit, decisions (start with `STAGE-E-CORE-PLATFORM-CERTIFICATION.md`) |
| `docs/handover/` | dated handover packs, one folder per delivery (`NAME-YYYYMMDD`) |
| `docs/reports/` | former top-level `reports/` tree (HERO, DEALER-TEAM, ADMIN-CONSOLE, MOBILE-EXPERIENCE, FINAL-COMPLETION) |
| `docs/history/root-reports/` | the phase reports that used to clutter the repo root (IMPLEMENTATION-*, MASTER-*, PHASE1-4-*, REAL-BROWSER-*) |
| `docs/history/search-notes/` | scratch search output kept for reference |
| `docs/admin-console-closure/`, `dealer-dashboard-upgrade/`, `launch-readiness/`, `production/`, `audits/` | topic folders from earlier phases |

## Naming rules going forward
* Folders: `UPPER-KEBAB-YYYYMMDD` for a dated delivery, `lower-kebab` for topic folders.
* Documents: `AREA-TOPIC.md`; no spaces, no copies named `final`, `new`, `v2`: supersede by moving the older file to a `history/` folder next to it.
* Migrations: `YYYYMMDDHHMMSS_area_description.sql`, timestamp must be **later than the newest already-applied migration** (see `docs/migration/stage-e/STAGE-E-MIGRATION-CHRONOLOGY-INVESTIGATION.md`).
* Tests: backend `backend/tests/<area>/<name>.test.js`; live-stack journeys `backend/tests/journeys/<name>.live.mjs`; browser journeys `backend/tests/journeys/browser/<name>.e2e.cjs`.
* One implementation per component. If a component must be importable from two paths, keep the code in one file and make the other a one-line re-export (see `src/components/features/common/*`).

## Evidence and screenshots (why the project was 290 MB)
About 270 MB of the project is 920 historical PNG screenshots under `docs/` (the `*/screenshots`, `*/evidence`, `*/browser-evidence` folders), 112 of them byte-identical copies of each other. They are documentation, not application code. Rules from now on:
1. New browser evidence goes in the delivery's own `evidence/` folder, **at most ~20 PNGs per delivery, each under 400 KB** (take screenshots at deviceScaleFactor 1, or save as WebP/JPEG).
2. Do not copy the same screenshot into two deliveries; link to the first one.
3. Ship source as the lean zip; ship evidence as a separate archive (see `docs/migration/stage-e/STAGE-E-REPOSITORY-SIZE-INVESTIGATION.md`).

## File naming (2026-12-17)
Name files by what they do, never by the phase, stage, slice or wave that created them, and keep date stamps out of code, test and script names (see `docs/cleanup/FILE-NAMING-REPORT.md`). Dates live in migration versions and in `docs/` records only.

## Brand spelling and file naming (2026-12-19)
* The product is **KAYARD**. Code identifiers, CSS classes (`kayard-*`), script names and component names use `kayard` / `KAYARD`. The old spelling survives only where renaming it would change persisted data or an external contract: database objects (`kayard_*`), browser storage keys, cookie and environment variable names, HTTP header names, cache names, the storage bucket, the `kayardlive` navigation key stored in published content, and the image files under `public/hero` and `public/branding`. Those move only through the owner-gated migration plan (`docs/migration/KAYARD-23-*`).
* Name a file by what it is or does, never by when or how it was produced. No `CHANGED-FILES-*`, `*-REPORT-<date>`, slice, phase or stage labels in new names.
* Root stays short: only tool-required config, `README.md`, `CLAUDE.md`, `GEMINI.md`, `CONTRIBUTING.md`, `SECURITY.md`, `LICENSE` and `CHANGES.md`. Delivery notes live in `docs/history/root-reports/`, per-delivery file lists in `docs/history/changed-files/`, named by topic.
