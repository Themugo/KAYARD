# KAYARD KE — Code Reconciliation (2026-12-07)
For each of 33 refs that add code paths absent from HEAD, the paths were inspected. None is unmerged product work.

| Ref | Paths absent from HEAD | Classification |
|---|---|---|
| backup/r22-before-main-publish, origin/feat/unified-accounts-dealer-team-r9 | audit_backups/*.bak, garbage "paths" parsed from commit-message text (`lockout.clearAllAttempts())`, `follow the unified model`) | Backup copies + parse noise. Superseded: unified accounts/dealer team live in HEAD. |
| origin/remediation-20261031 | remediation-20261029/*.csv, tests/regression/adminRoutesImport.test.js | Evidence CSVs; test relocated under backend/tests. |
| origin/all-areas-hardening | KAYARD_ALL_AREAS_*.tsv, RELEASE_MANIFEST.sha256 | Evidence only. |
| origin/stage5f10-admin-seller-buyer-auction-custody | scripts/validate-stage5f7-private-auction-contract.mjs | Validator for a stage-5 feature; auction/custody is NOT a current public business model (only two). Do not revive without owner decision. |
| origin/stage5-owner-controlled-onboarding | "tatus --short" | Parse noise. |
| backup/kayard-before-main-sync | validate-hero-creative-upload.mjs, validate-homepage-campaign-refresh-sync.mjs | Superseded by validate-hero-admin-control / featured-campaign-governance. |
| origin/feature/vehicle-card-system | src/components/VehicleCard/VehicleCard.jsx, index.js | Superseded: HEAD has VehicleCard.tsx + VehicleCard/ dir. |
| origin/feature/frontend-branding-enhancement | design-system/components.tsx, tokens.css | Superseded by per-component design-system (Button, Card, Modal…). |
| other refs | evidence/manifests/validator TSVs | Evidence only. |

Conclusion: no candidate branch is required. HEAD already contains all live code. Refs are kept as evidence archives (no deletion).
