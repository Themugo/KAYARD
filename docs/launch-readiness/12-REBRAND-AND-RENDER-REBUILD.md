# 12 — Rebrand to KAYARD KE and fresh Render service (2026-11-29)

The old name "KAYARD" was not accepted by the Registrar of Companies. The public brand in the app is already **KAYARD KE**. This release rebuilds the Render side under the new name and adds a one-command domain swap. Nothing here was applied to Render, Vercel, DNS or Supabase.

## What changed in the repo
| Item | Change |
|---|---|
| `render.yaml` | New blueprint: web service `kayard-ke-api`, Redis `kayard-ke-redis`, both **Frankfurt** and both on the **free plan** (owner decision; upgrade when paying clients arrive), no persistent disk, `healthCheckPath: /health/live`, sender name `KAYARD KE`. All env vars carried over (values are `sync:false`; you enter them). |
| Validators | `validate-phase3-infrastructure`, `validate-phase6-release` follow the new Redis name; `validate-deployment-runtime-drift` now checks that `/api` is proxied **before** the SPA fallback (it had assumed array position, which the sitemap rewrite moved). Intent unchanged. |
| `scripts/rebrand-domain.mjs` | Dry-run-by-default domain swap (256 occurrences in 94 files today). Skips migrations, docs, reports, node_modules, dist, .git. |

## What was deliberately NOT renamed
Internal identifiers invisible to customers and expensive/risky to change: CSS classes (`kayard-*`), database function names (`kayard_*`, already on the hosted database; migrations are forward-only), Helm/k8s resource names, response headers (`X-KAYARD-*`), reference-code prefixes (`KAYARD-INV-…`, `KAYARD-WF-…`) because existing records carry them. They can be migrated later as a planned project.
**Decision needed:** M-Pesa `AccountReference` still defaults to `KAYARD` (appears on customer statements). Payments are frozen; change it with the Daraja shortcode settings when payments are enabled.

## Domain later (kayard.co.ke or kayardhub.com): nothing to do until it is bought
Keep `kayad.space` running until then; everything works on it. When the new domain is registered:
1. Pick ONE primary (e.g. `kayard.co.ke`) and, if you buy both, redirect the other to it (Vercel -> Domains -> Redirect), so search engines see one site.
2. Vercel: add `www.<domain>` + apex; Render: add `api.<domain>` to `kayard-ke-api`; set the DNS records each shows.
3. Email first: add the new domain in Brevo, publish its SPF/DKIM/DMARC DNS records, wait for "Authenticated", then change `BREVO_FROM_EMAIL` (e.g. `noreply@<domain>`). Skipping this sends verification emails to spam.
4. In the repo: `node scripts/rebrand-domain.mjs --to <domain>` (dry run), review, `--apply`, then `npm run typecheck && npm test && node scripts/validate-deployment-runtime-drift.mjs`. Update Render env `FRONTEND_URL` / `BACKEND_URL` and `KEEP_WARM_URL`.
5. Keep `kayad.space` as a permanent 301 redirect to the new domain for at least 12 months; add the new site to Google Search Console (use "Change of address" if both are verified) and resubmit `sitemap.xml`.
6. Cookies are per-domain: everyone is signed out once at the switch. Do it at a quiet time.

## Domain (script)
No new domain was named. If you keep `kayad.space` for now, skip step 5. Otherwise:
`node scripts/rebrand-domain.mjs --to <new-domain>` (review), then add `--apply`, then `npm run typecheck && npm test`.

## Cut-over (do in this order; old service keeps serving until step 8)
1. **Back up:** Supabase dashboard -> Backups (or `pg_dump`). No schema change is needed for this cut-over.
2. **Render:** New -> Blueprint -> select the repo/branch with this `render.yaml`. It creates `kayard-ke-api` + `kayard-ke-redis` in Frankfurt.
3. **Env vars** on `kayard-ke-api` (copy from the old `KAYARD-backend`: Environment tab -> reveal/copy): `NODE_ENV, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SESSION_SECRET, JWT_SECRET, REFRESH_TOKEN_SECRET, FRONTEND_URL, BACKEND_URL, CLOUDINARY_*, BREVO_API_KEY, BREVO_FROM_EMAIL, BREVO_WEBHOOK_TOKEN, COMMUNICATION_WEBHOOK_SECRET, ADMIN_EMAIL` (+ M-Pesa/Twilio/AT only when those phases go live). **Keep the same secrets** so existing sessions stay valid. `REDIS_URL` binds automatically.
4. **Verify the new service on its `*.onrender.com` URL** before any DNS change: `curl -s https://<service>.onrender.com/health/live` -> `{"status":"ok"}`; `curl -s "https://<service>.onrender.com/api/cars?limit=1"` -> `success:true`.
5. **Domain:** add the custom domain to `kayard-ke-api` (e.g. `api.<domain>`), add the DNS records Render shows. Set `BACKEND_URL`/`FRONTEND_URL` and, if the domain changed, update Vercel env and Brevo sender/domain authentication (SPF/DKIM) **before** switching, or verification emails will land in spam.
6. **Vercel:** if the API hostname changed, run the domain script, commit, deploy (the `vercel.json` rewrites point at the API host).
7. **Keep it awake (free plan):** in GitHub -> Settings -> Secrets and variables -> Actions -> Variables, add `KEEP_WARM_URL` = `https://api.<your-domain>/health/live`. The `keep-warm` workflow then pings every 10 min. Free web services get 750 hours/month per workspace, enough for ONE always-awake service, so suspend the old `KAYARD-backend` as soon as the new one is verified (step 8) and never keep both awake.
8. **Smoke test on production:** sign up (personal), verify the email arrives, open `/cars`, open a dealer storefront, check `x-vercel-cache` on `/api/cars` on the 2nd request, and set GitHub variable `KEEP_WARM_URL` only if the service is ever put on a sleeping plan.
9. **Retire the old service** `KAYARD-backend` only after 24 h of clean logs on the new one: suspend first, delete later. Rollback = resume the old service and point DNS back.

## Free-plan limits to expect
- First request after 15 idle minutes takes ~30-60 s unless the keep-warm job is running; GitHub's scheduler can be late, so brief sleeps still happen. The site shows its "server is waking up" message and retries.
- No persistent disk: images live on Cloudinary, so nothing is lost; local `/uploads` files vanish on redeploy.
- Free Redis is small (25 MB) and not persistent; it is only used for rate limits and caching.
- Upgrade path: set `plan: starter` on the web service (and re-add a `disk:` block only if needed). No code change.

## Findings from the dashboard screenshot
- `simtrace-BACKEND` (Failed deploy, 5 months) is not part of this repository. Left alone; delete it in Render if it is yours and unused.
- `kayard-redis` is 2 months old; the new blueprint creates a fresh `kayard-ke-redis`. Rate-limit counters reset at cut-over (harmless). Do not copy data.
- Region was already Frankfurt (see doc 11 correction).
