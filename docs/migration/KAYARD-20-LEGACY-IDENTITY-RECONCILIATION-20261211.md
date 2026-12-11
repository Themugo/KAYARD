# KAYARD-20 — Legacy Kayad identity reconciliation

**Audit date:** 2026-12-11  
**Source:** `KAYARD-KE-MERGED-FINAL-20261211` archive supplied in this conversation  
**Scope:** Static repository audit and low-risk source remediation. No external service, DNS, hosted database, deployment, provider, or account was accessed or changed.

## Executive result

The concern is valid. The supplied archive contains active configuration and developer-facing references to the former `Kayad` identity. The repository also contains a substantial earlier inventory (`KAYARD-01`) dated 2026-12-06. That inventory is useful but predates this archive and therefore must not be treated as a complete current scan.

A case-insensitive scan of the extracted archive found `kayad` in **1,694 files** and **28,772 matching lines**. These totals include historical reports, preserved migrations, test fixtures, runbooks, generated evidence and technical identifiers; they are not a count of production defects. The earlier `KAYARD-01` register contains 14,561 classified occurrences across 1,554 files, so it is demonstrably an older baseline and should be refreshed before a global completion claim.

The public production identity is already substantially KAYARD: `index.html`, `.env.example`, `.env.production.example`, `vercel.json`, and `render.yaml` use `kayard.co.ke` / `api.kayard.co.ke` and KAYARD naming. This is important evidence against a blind global replacement.

## Confirmed findings

### A. Low-risk identity defects corrected in this source tree

1. Root npm package metadata: `package.json` and `package-lock.json` identified the application as `kayad`; updated to `kayard` in both manifest and lockfile root metadata.
2. Backend npm package metadata: `backend/package.json` and `backend/package-lock.json` identified the service as `kayad-backend`; updated to `kayard-backend` in both manifest and lockfile root metadata.
3. Bun workspace root metadata in `bun.lock` identified the workspace as `kayad`; updated to `kayard`.
4. Local Windows launcher/setup messages identified the product as KAYAD; updated to KAYARD in `start-frontend.bat`, `start-backend.bat`, and `setup-windows.bat`.
5. Generated Vite `release.json` exposed `application: KAYAD`; updated to `application: KAYARD KE`. Its CI verifier mock fixtures were updated to match.

### B. Staging infrastructure — unresolved, do not rename blindly

`vercel-staging.json` still contains:
- `https://kayad-backend-staging.onrender.com` for API, Socket.IO and uploads rewrites;
- `wss://kayad-backend-staging.onrender.com` in the CSP and socket configuration;
- `https://kayad-motors-staging.vercel.app` as the frontend URL;
- KAYAD/Kayad staging app-name variables.

`render-staging.yaml` declares the matching Render service `kayad-backend-staging`, Redis resource `kayad-redis-staging`, callback URL on the old Render hostname, and old frontend origin. These references form a coordinated service topology. Renaming a Render service slug or Vercel deployment hostname in source configuration without checking the actual provider resources can break API routing, CORS, callbacks, WebSockets, Redis linkage and staged payment callbacks.

**Disposition:** retain the old service host/resource identifiers until the owner confirms the live staging service names and intended staging frontend hostname. Then migrate the Render and Vercel configuration as one tested change. The visible app-name strings can be updated in that same coordinated pass.

### C. Release identity contract — partly technical, partly brand

The Vite release marker remains `kayad-release`, and the compile-time symbol remains `__KAYAD_RELEASE_ID__`. They are referenced by the frontend release watcher, declaration file, distribution-integrity validator and multiple CI browser scenarios. These are compatibility keys, not user-facing branding. They are deliberately retained.

The generated release payload's `application` field was a public product identity value rather than a necessary technical key, so that value and its mock fixtures were updated to `KAYARD KE`.

### D. Database/API identifiers — preserve

The `kayad_*` SQL function/RPC namespace is referenced by Supabase migrations, backend services, grants, triggers, tests and forensic recovery material. The archive contains hundreds of such references. These names are deployed interface contracts, not merely labels. Renaming them without a forward migration, dependency graph, grants, compatibility wrappers and hosted verification could break registration, financial posting, auctions, escrow, ownership, inspections and other workflows.

**Disposition:** no database function, trigger, table, column, migration filename, storage key, event key, CSS class or API contract was renamed in this pass.

### E. Other legacy infrastructure requiring a deliberate migration

- Helm chart directories and resource identifiers under `helm/kayad-*`.
- Docker Compose container/network identifiers (`kayad-backend`, `kayad-frontend`, `kayad-net`).
- Legacy deployment templates, Kubernetes manifests, SSL scripts and CI/database journey naming.
- Historical migration files and audit evidence.

Chart/resource identifiers can cause resource replacement or orphaning when changed. Historical migrations and audit evidence must remain immutable. Infrastructure changes require an inventory of actual deployed resources and a controlled migration/rollback plan.

### F. Remaining old-domain references

A targeted scan found old `kayad.co.ke` references in SEO Manager templates, Swagger configuration, a data-exchange documentation URL, demo platform-factory values, a referral-link component, and test fixtures. Some are active admin-generated output and can publish incorrect canonical/sitemap/API links; others are mock data or unused/dead code. These should be corrected against the canonical public/API origin (`https://kayard.co.ke` / `https://api.kayard.co.ke`) with focused tests, not by global replacement. Old `kayad.space` references in scripts or legacy email identities require separate sender/domain verification before changing outbound identity.

## Files changed in this pass

- `package.json`
- `package-lock.json`
- `bun.lock`
- `backend/package.json`
- `backend/package-lock.json`
- `start-frontend.bat`
- `start-backend.bat`
- `setup-windows.bat`
- `vite.config.ts`
- `ci/verifier-mock-tests.mjs`
- This report

## Verification status

- ZIP extraction and archive listing: completed.
- Case-insensitive repository scan: completed.
- Existing KAYARD-01 register and domain/migration planning documents: inspected.
- JSON parsing for the edited npm manifests/lockfiles: performed during edit.
- Runtime build, lint, frontend tests, backend tests: **not run**. The supplied archive has no `node_modules` directories; dependency installation was not performed in this pass.
- Vercel/Render/Cloudflare/DNS/Supabase live state: **not inspected**.
- Production or staging deployment: **not performed**.

## Required next gates

1. Refresh the occurrence register against this exact archive and classify newly added paths since 2026-12-06.
2. Confirm whether the legacy Render/Vercel staging service names and hostnames still exist and are the intended staging endpoints.
3. Update stale SEO/Swagger/referral/data-exchange domain output with targeted tests.
4. Decide whether Helm and Docker resource identifiers should remain stable or be migrated; do not rename deployed resources without a rollout plan.
5. Preserve the `kayad_*` database API namespace unless a separate, approved compatibility migration is designed and certified.
6. Install dependencies in a controlled environment and run the complete verification suite before considering this remediation certified.

## Certification statement

This pass establishes that legacy Kayad references remain in active configuration and technical contracts. It corrects only low-risk package metadata, local developer-facing messages, and the explicit generated release application label. It does **not** certify that every remaining occurrence is harmless, nor does it certify staging or production deployment health.
