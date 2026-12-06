# KAYARD-01 — Brand and legacy inventory (Stage B)

Date: 2026-12-06. Status: VERIFIED (static scan); no file was modified by the scan.
Machine-readable register: `KAYARD-01-OCCURRENCE-REGISTER.csv` (14,561 rows, 1,554 files).

## Reproduce
`git ls-files | xargs grep -n -i -E "kayad"` (excluding `node_modules`, `dist`, lockfiles), then classify by path and token kind. Token kinds: brand text, domain (`kayad.space`, `api.kayad.space`, `kayad.co.ke`), email identity, CSS/class/identifier, storage/event key, `kayad_*` SQL object.

## Classification totals
| Class | Rows | Meaning / default action |
|---|---|---|
| E historical docs | 5308 | Leave; archive notes only |
| C technical identifier | 5213 | Keep (CSS classes, storage/event keys, `kayad_*` DB objects) unless a dependency graph proves safe rename |
| D historical migration | 1448 | Immutable; never edit applied migrations |
| G test fixture | 663 | Update only with the matching code change |
| F scripts / validators | 642 | Update with infra change |
| B infrastructure (deprecated/active) | 564 + 93 + 1 | Needs owner-approved change (staging, helm, k8s, domains) |
| A public brand candidate | 218 | Change to KAYARD KE in Stage F |
| A/B/C backend (review) | 329 | Per-file review |
| I unresolved | 82 | Manual decision (vercel-staging.json, package.json, docker-compose.yml, nginx.conf, setup-ssl.sh, setup-windows.bat, vite.config.ts) |

## Key findings
- Public UI is largely already KAYARD (`pageTitle.ts`); remaining `kayad` in `src/` is mostly CSS classes (`.kayad-homepage`, `--kayad-cyan`), `KAYAD_COLORS`, and `kayad:` storage/event keys. Renaming storage/event keys would log users out or break listeners; keep.
- Three domains appear: `kayard.co.ke` (target), `kayad.space`/`api.kayad.space` (~331 api occurrences), and `kayad.co.ke` (SEOManager.jsx, ReferralStats.tsx, queueService.js, dataExchangeService.js) — the last needs an owner decision.
- Old email identities in code: `noreply@kayad.space` ×18, `support@kayad.space` ×6, `security@kayad.space` ×3. Do not switch senders until the new domain's sender verification (SPF/DKIM) is evidenced.
- Infra still on KAYAD: `render-staging.yaml`, `helm/*`, `k8s/*`, `ci/db-journeys`, `ci/browser`.
- DB: `kayad_*` function names are referenced by backend and grants; do not rename without a dependency graph (Stage F rule).
