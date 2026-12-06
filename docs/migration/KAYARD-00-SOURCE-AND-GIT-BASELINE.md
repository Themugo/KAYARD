# KAYARD-00 — Source and Git baseline (Stage A, 2026-12-06)
Read-only stage. No staging, commit, push, migration, deployment, DNS or provider change was made. This file is the only addition.

## Git state
| Item | Value |
|---|---|
| Branch / HEAD | `r18-mobile-nav-closure-v2` @ `ec490256ae3562ef1dfdb73c57e3d3a6b861b408` ("chore: consolidate KAYARD email, domain and reliability updates") |
| Recent history | `ec490256a` ← `4d1e23422` (merge of GitHub main) ← `bc4e403e8` (compact hero) ← `fd99055da` ← `4a1c7492b` ← `4512c2ca1` (R18 mobile nav closure #284) |
| `origin/main` (local ref, may be stale — no fetch performed) | `bc4e403e8`; merge-base with HEAD = `bc4e403e8`; HEAD is **0 behind / 5 ahead** of that ref |
| Remote | `origin = https://github.com/Themugo/KAYARD.git`. **The brief names `Themugo/KAYAD`** — discrepancy; owner to confirm which repository is authoritative. |
| Merge / rebase / cherry-pick in progress | none (no `MERGE_HEAD`, `rebase-*`, `CHERRY_PICK_HEAD`) |
| Staged | none (`git diff --cached` empty at the time of the earlier status) |
| Stash entries | 1 (user's; untouched) |
| `git diff --stat` / `--check` | NOT RUN in this stage — the Windows-mounted tree made full diffs exceed the 2-minute tool limit. Run locally: `git diff --stat` and `git diff --check`. |

### Unstaged modifications (17, registration remediation of 2026-12-06 — preserved)
`backend/controllers/authController.js`, `backend/middleware/{auth,rateLimiter}.js`, `backend/routes/authRoutes.js`, `backend/utils/env.js`, `backend/validation/auth.schema.js`, `render.yaml`, `src/components/onboarding/validation.ts`, and 8 test files (`registrationFlow.e2e`, `registrationSafety.e2e`, `regression/{dealerRegistrationPending.e2e,registrationRepair.e2e,stage4IdentityLifecycle}`, `validation/{auth.schema,registrationContract,registrationPrivilegedRoles}`, `helpers/fakePostgrest.js`).

### Untracked (18 paths, all preserved)
User work: `FIX-KAYARD-EMAIL-CORRECTIONS.ps1`, `FIX-KAYARD-EMAIL-FINAL.ps1`, `FIX-KAYARD-REGISTRATION-COMBINED-EMAIL.ps1`, `backups/`, `email-registration-search.txt`, `email-sending-search.txt`.
Remediation additions: `backend/middleware/botChallenge.js`, `backend/utils/{emailVerificationPolicy,phoneNormalization}.js`, `backend/tests/fixtures/`, `backend/tests/registrationRemediation/`, `src/__tests__/components/onboarding/`, `supabase/migrations/20261206090000_register_identity_retire_individual_seller.sql`, five `docs/audits/REGISTRATION-*-20261206.md`.
Earlier stray `backend/.wtest` no longer present.

## Runtime and inventory
| Item | Value |
|---|---|
| Node required / present | `.nvmrc` 22.22.2 / v22.23.5 (meets minimum) |
| Tracked files | 5,278 |
| Migrations tracked | 227 (228 files in the directory including the untracked remediation migration → count of tracked = 227) |
| Validators (`scripts/validate-*`) | 363 |
| Backend test files | 294; frontend test files 249 |
| CI workflows | `ci.yml`, `db-journeys.yml`, `deploy.yml`, `keep-warm.yml`, `security.yml` |
| Deploy/config files | `vercel.json`, `render.yaml`, `render-staging.yaml`, `helm/kayad-backend`, `helm/kayad-frontend`, `backend/Dockerfile`, `Dockerfile.frontend`, `supabase/config.toml`, `.env.example`, `.env.production.example`, `backend/.env.example` |
| Package-lock integrity | not verified in this stage (a clean `npm ci` of both lockfiles succeeded earlier on 2026-12-06 in the scratch copy) |
| Existing test evidence | 2026-12-06 registration certification: 248 registration tests pass; backend batches pass except pre-existing `stage5e1BrevoAdapterRetry` (stale sender expectation). See `docs/audits/REGISTRATION-TEST-CERTIFICATION-20261206.md`. |

## First-look identity findings (Stage B will classify every occurrence)
Counts below are from a snapshot of the working tree (excluding `node_modules`, `dist`, `.git`).
| Area | Files containing "kayad" (case-insensitive) |
|---|---|
| Code/config (non-doc, non-migration) | 991 — `backend` 301, `scripts` 223, `src` 206, `runbooks` 99, `ci` 62, `reports` 16, `k8s` 16, `helm` 16, `e2e` 13, `supabase` 9 |
| Migrations | 166 of 227 (historical; many are technical `kayad_*` identifiers — retain) |
| Markdown / docs | 254 |

Old-domain occurrences in code/config (excl. docs/markdown): `api.kayad.space` ×319, `kayad.space` ×93, `www.kayad.space` ×29, `webhooks.kayad.space` ×2, `staging.kayad.space` ×2. New-domain: `kayard.co.ke` ×41, `api.kayard.co.ke` ×11.

Active-config observations:
- `vercel.json` already proxies `/api`, `/uploads`, `/sitemap-*` to `https://api.kayard.co.ke`.
- `render.yaml` is KAYARD (`kayard-ke-api`, `no-reply@kayard.co.ke`, `KAYARD KE`); sender is **not** verified in Brevo by evidence in this stage.
- `deploy.yml` verifies `https://kayard.co.ke` / `https://api.kayard.co.ke`.
- **Still KAYAD:** `render-staging.yaml` (service `kayad-backend-staging`, `staging.kayad.space`, `staging@kayad.space`, "KAYAD Staging"), `helm/kayad-backend` and `helm/kayad-frontend` (`api.kayad.space`, `kayad.space`, `VITE_API_URL`, `VITE_SOCKET_URL`, repository/release names), plus `k8s/`.
- DNS / TLS / Vercel / Render live state: BLOCKED (no access, not queried).

## Hosted database facts carried from the registration audit (read-only, 2026-12-06; Stage C re-measures)
Project `ubvgixwhfybbyjuvxboj` ("KAYARD KE", eu-central-1, PG 17); migration history ends at 20260922; `kayad_register_identity_atomic` present and equal to the restore migration; `uq_users_email_normalized` absent; `users_email_key` present.

## Open items before Stage B
1. Confirm authoritative GitHub repository (`KAYARD` vs `KAYAD`).
2. Run locally `git diff --stat` and `git diff --check` and `git fetch --dry-run` (a fetch was not performed).
3. Decide whether Stage B may also produce the machine-readable occurrence register under `docs/migration/`.

## Next approval
Stage B (inventory, read-only plus documents only) needs no further approval beyond your go-ahead. Nothing in Stage A changes production.
