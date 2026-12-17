# GitHub / Render / Vercel configuration for the gated release pipeline (owner actions)
None of this has been applied; it is the exact configuration `.github/workflows/deploy.yml` and `render.yaml` now assume.

## 1. Branch protection on `main` (Settings → Branches → Add rule)
* Require a pull request before merging; **Allow squash merging only** (Settings → General → Pull Requests: untick "merge commits" and "rebase" if you want squash only).
* Require status checks to pass: `CI / Quality Checks`, `CI / Backend Quality Checks`, `CI / Security Audit`, `DB journeys` (workflow `db-journeys.yml`).
* Require branches up to date; block force-pushes; no bypass for admins.

## 2. Environments (Settings → Environments)
* `production-database` → **Required reviewers**: you (and one backup). Add no secrets. This is the human gate: approve only after the
  hosted migrations listed in DATABASE-RECONCILIATION.md are applied and `POST_APPLY_VERIFY*.sql` passed.
* `production` (optional) → required reviewers for the deploy jobs; restrict to branch `main`.

## 3. Repository secrets (Settings → Secrets and variables → Actions)
| Secret | Where to get it | Used by |
|---|---|---|
| `RENDER_DEPLOY_HOOK_URL` | Render → service `kayard-ke-api` → Settings → Deploy Hook (URL already contains `?key=…`) | deploy-backend |
| `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID` | Vercel account token; `.vercel/project.json` after `vercel link` | deploy-vercel (existing) |
Never paste these values in chat or commit them.

## 4. Render (`render.yaml` already says `autoDeploy: false`)
* In the Render dashboard confirm the service shows **Auto-Deploy: No** (blueprint sync applies it; otherwise toggle Settings → Build & Deploy → Auto-Deploy → Off).
* Keep `ESCROW_AUTO_RELEASE_ENABLED` **unset** (auto-release stays off), `ESCROW_CRON_ENABLED` as is, `UNVERIFIED_ACCOUNT_CLEANUP_ENABLED=false` until the 3-candidate review is done.
* Capacity: `plan: free` sleeps after ~15 min and has ephemeral disk. Move to at least `starter` before paying customers; use a paid Redis (free Redis can evict/limit).
* Health check path `/health/live` (already set). Add Render alerts (Settings → Notifications) for deploy failure and unhealthy service.

## 5. Vercel
* Production branch = `main`; disable "Automatic deployments from Git" if you want only the workflow to deploy (Project → Settings → Git → Ignored Build Step `exit 0`, or disconnect the Git integration), otherwise Vercel will still build on push and bypass the gate.

## 6. First dry run
Open a PR → confirm CI green → merge (squash) → `deploy.yml` runs validate + backend-tests, then **pauses at `database-gate`** awaiting your approval → approve → Render hook → health poll → API acceptance → Vercel → `verify:production`.
