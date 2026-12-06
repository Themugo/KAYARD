# Repository / zip size investigation
Date: 2026-12-06 · Subject: `KAYARD-KE-FULL-STAGE-E-20261206.zip` (291 MB, 5,616 files)

## Finding
The zip is large because of **screenshots, not code**. Nothing is wrong with the application or its dependencies (`node_modules`, `.git`, `dist`, `.env` files and logs were already excluded).

| Part | Files | Size (uncompressed) | Share |
|---|---|---|---|
| PNG screenshots under `docs/` and `reports/` | 901 | **268 MB** | **83 %** |
| Application code, config, scripts, migrations, `public/`, tests | ~4,000 | 29 MB | 9 % |
| Documentation text (md, csv, json, txt, sql under `docs/`, `reports/`) | ~700 | 11 MB | 3 % |
| PNG used by the app itself (`public/`, `src/`) | 19 | 4.5 MB | 1 % |

Details of the 901 evidence PNGs:
* 215 of them are over 400 KB and make up 165 MB. Most are full-page captures at 1440–1750 px wide, saved at 2× pixel density.
* 112 are byte-identical copies of another PNG (about 23 MB wasted), for example `reports/HERO/evidence/marketplace-regression/*` and `reports/DEALER-TEAM/evidence/marketplace-regression/*` are the same 13 files, and `docs/admin-console-closure/evidence/sweep*` repeats `reports/ADMIN-CONSOLE/evidence/sweep`.
* 871 of these PNGs are **already committed** to git. The `.git` folder is 424 MB packed because of them. This is history: deleting them now would not shrink `.git`, only a history rewrite would, and that is not recommended without your approval.
* Largest folders: `docs/handover/HOMEPAGE-HERO-REDESIGN-20261201/screenshots` 34 MB, `docs/handover/MOBILE-NAVIGATION-REDESIGN-20261201/screenshots` 15 MB, `docs/dealer-dashboard-upgrade/evidence` 15 MB, `reports/HERO/evidence` and `reports/DEALER-TEAM/evidence` 13 MB each.

## Corrections made
1. **Two zips from now on.** A lean source zip (code, config, migrations, tests and all text documentation, **about 12 MB**) and a separate evidence archive (every screenshot, 268 MB). Nothing was deleted from the tracked repository.
2. **Policy for new evidence** (in `docs/STRUCTURE.md`): at most about 20 PNGs per delivery, each under 400 KB, no copies of the same image in two deliveries.
3. **The 60 PNGs added this session** (`docs/migration/stage-e/browser-evidence`) total 6 MB and follow the policy.
4. `.gitignore` now ignores `*.zip`, `*.tgz`, `dump.rdb`, `_x/`, `_zip/` so a packaged archive can never be committed by accident.

## Not done, needs your decision (DEC-I1)
* Removing or de-duplicating the 871 committed PNGs and shrinking `.git` (history rewrite, force-push, everyone re-clones). Recommended only if clone time matters to you; otherwise the lean zip already solves the size problem.
* Lossless re-compression of the evidence PNGs (typically 20–40 % smaller) was not run because it rewrites tracked files.
