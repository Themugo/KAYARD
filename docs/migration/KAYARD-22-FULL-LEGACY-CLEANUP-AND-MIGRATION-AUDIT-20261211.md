# KAYARD-22 — Full Kayad cleanup and migration audit

**Audit date:** 2026-12-11  
**Source baseline:** Original `KAYARD-KE-MERGED-FINAL-20261211` and the previously reconciled archive  
**Working result:** Source-only controlled remediation. No live service, DNS, hosted database, GitHub or deployment provider was accessed or changed.

## Executive conclusion

The first reconciliation was a narrow identity pass. This second audit confirms remaining legacy references across active configuration, public URL templates, service-worker caches, infrastructure identifiers, application compatibility contracts, SQL/RPC names, assets, tests and historical evidence. These classes cannot safely be handled with a global replacement.
The refreshed line register contains **1,571 files**, **28,507 matching lines**, and **34,673 literal occurrences**. These are scan metrics, not counts of defects. See `KAYARD-21-CURRENT-LEGACY-OCCURRENCE-REGISTER-20261211.csv`.
The Supabase migration directory contains **205 distinct `kayad_*` identifiers** across **97 files**. Across the wider repository, the persisted-identifier manifest records **678 distinct `kayad_*` tokens** and their migration/runtime file references. These are treated as persisted database/API contracts unless separately proven unused and safely migratable. The detailed identifier/caller inventory is `KAYARD-23-PERSISTED-IDENTIFIER-MANIFEST-20261211.csv`.

## A. Safe source migrations completed in this pass

1. Updated active SEO preview and sample sitemap/robots domain output to `kayard.co.ke`.
2. Updated the referral-link base URL to `https://kayard.co.ke`.
3. Updated Swagger production server URL and API support email to `https://api.kayard.co.ke` / `api@kayard.co.ke`.
4. Removed the unverified absolute staging Swagger URL; same-origin `/api/v1` remains available until the staging hostname is confirmed.
5. Updated data-exchange API documentation URL to `https://api.kayard.co.ke/docs/data-exchange`.
6. Updated Platform Factory sample brand domain, deployment URLs and logo path to the existing `/branding/kayard-ke-logo.png` asset.
7. Updated visible staging app/sender names in Vercel/Render staging templates to `KAYARD Staging`, without changing service slugs or hostnames.
8. Updated Helm chart descriptions, keywords and maintainer labels to KAYARD while retaining chart names, helper names and image repositories.
9. Migrated service-worker cache namespace from `kayad-*-v3` to `kayard-*-v4`. The existing activation handler deletes every cache not owned by the new worker, retiring the old namespace on activation. Updated its test and PWA validator.
10. Updated active comments and one legacy one-off registration script default URL where the canonical KAYARD public domain is established.
11. Corrected a stale page-navigation title fallback to compare against the current `DEFAULT_TITLE` rather than the obsolete Kayad page title.
12. Normalized brand wording in source comments only; persisted keys, contracts, enum values, CSS selectors and asset paths were not bulk-renamed.

## B. Deliberately preserved compatibility identifiers

- `kayad_*` SQL/RPC function names, triggers, policies and grants. Renaming requires forward SQL migrations, compatibility wrappers, dependency/grant analysis, data verification and rollback.
- `kayad:auth-expired`, `kayad:branding-updated`, `kayad:auth-intent`, release metadata/symbols such as `__KAYAD_RELEASE_ID__`, and related CI/browser contracts. Migration requires dual-dispatch/listen or compatibility aliases and coordinated test updates.
- `kayad.sid`, `X-KAYAD-*` headers, environment-variable names and CORS aliases. Cookie/header/env renames can invalidate sessions or break monitoring, clients and deployment configuration.
- CSS class names, `data-kayad-*` attributes, Tailwind tokens and component selectors. Renaming without complete stylesheet/test migration risks visual regressions.
- `report.kind === "kayad"`, `KAYAD-*` report/reference/index codes, `kayad` custody/product enums and other persisted values.
- Local-storage keys, Cloudinary folder prefixes, Supabase bucket names, Socket.IO token issuer/audience/salt and old asset paths. These may be used by existing accounts, stored media, signed tokens or deployed infrastructure.
- Historical migrations, audit reports, patches, runbooks, test evidence and previous brand-decision records. They are immutable provenance, not active branding.

## C. Outstanding deployment migrations — owner/provider verification required

There are **41 old-domain/old-host occurrences** in **13 non-historical files**. Some are active staging endpoints, some are old Vercel CORS aliases, test fixtures or migration tooling.

### Staging topology

- `vercel-staging.json` and `render-staging.yaml` still reference `kayad-backend-staging.onrender.com` and `kayad-motors-staging.vercel.app` for API, Socket.IO, uploads, CORS, frontend and M-Pesa callbacks.
- `render-staging.yaml` also retains Render resource names `kayad-backend-staging` and `kayad-redis-staging`.
- Do not rename until the actual Render service, Redis resource, Vercel project/domain, custom-domain DNS, CORS allowlist, Socket.IO origin and M-Pesa callback registration are confirmed together.

### Production/legacy host compatibility

- `backend/server.js` still allows old Vercel aliases `kayad-space.vercel.app` and `kayad-space-themugos-projects.vercel.app`; they may still be deployed origins. Preserve until live traffic/deployment ownership is checked.
- `backend/config/swagger.js` no longer publishes `staging-api.kayad.co.ke`; the relative `/api/v1` endpoint remains the staging-safe option until the actual hostname is confirmed.
- Old `kayad.space` references remain in migration tooling, previous evidence, test data and some operational scripts. Do not retire/redirect without confirming DNS, mail sender, verification-link, payment callback and customer-facing redirect requirements.

## D. Database migration assessment

No database migration was executed or authored in this pass. The source archive does not prove the current hosted database state. A safe namespace migration must:
1. Inventory all distinct `kayad_*` functions, triggers, policies, grants and callers across SQL, backend and frontend.
2. Compare repository definitions with a read-only export of the hosted schema and function bodies.
3. Identify externally consumed RPCs and stored values.
4. Add new `kayard_*` functions while retaining old wrappers with identical authorization and transaction semantics.
5. Move callers in bounded batches; verify parity, idempotency, financial invariants and RLS.
6. Keep compatibility wrappers through a defined deprecation window; remove only after telemetry proves no callers remain.
7. Produce rollback SQL and run on a disposable database before any hosted application.

## E. Verification performed

- PWA/mobile contract validator: **13/13 PASS** after cache namespace migration.
- JSON parse checks: `package.json`, `package-lock.json`, `vercel-staging.json`, `public/manifest.webmanifest` — PASS.
- Node syntax checks: changed backend JS and validator MJS files — PASS.
- Targeted stale-domain checks for SEO, referral, production Swagger, data-exchange docs and Platform Factory values — corrected.
- Dependency installation was attempted but could not complete: declared project engine is Node `>=22.22.2`; available runtime is Node `22.16.0`. Strict `npm ci` rejected the runtime. An exploratory `--engine-strict=false` attempt timed out; partial `node_modules` was removed.
- Vitest, TypeScript, full frontend build, backend test suite, browser E2E, Helm lint and live database checks: **NOT RUN / NOT CERTIFIED**.
- No live DNS, Render, Vercel, Supabase, Cloudflare, Brevo, M-Pesa or GitHub resource was changed.

## F. Source files changed in the second pass

- `render-staging.yaml`
- `vercel-staging.json`
- `public/sw.js`
- `backend/ecosystem.config.cjs`
- `backend/bootstrap.js`
- `backend/identity/services/index.js`
- `backend/identity/services/identityService.js`
- `backend/services/auctionHandover.service.js`
- `backend/services/leadTimelineService.js`
- `backend/services/paymentFinancialLifecycle.service.js`
- `backend/services/dealerPaymentAccount.service.js`
- `backend/services/queueService.js`
- `backend/services/escrowCapability.service.js`
- `backend/services/auctionWallet.service.js`
- `backend/services/bidSecurityService.js`
- `backend/services/escrowConfiguration.service.js`
- `backend/services/auctionSettlement.service.js`
- `backend/services/auctionSetup.contract.js`
- `backend/services/support/supportPolicy.js`
- `backend/mediaEventEngine/index.js`
- `backend/mediaEventEngine/services/failoverService.js`
- `backend/mediaEventEngine/services/commentaryService.js`
- `backend/mediaEventEngine/services/broadcastSync.js`
- `backend/mediaEventEngine/services/index.js`
- `backend/mediaEventEngine/services/mediaEventEngine.js`
- `backend/mediaEventEngine/channels/channelManager.js`
- `backend/mediaEventEngine/channels/channelDefinitions.js`
- `backend/mediaEventEngine/channels/index.js`
- `backend/mediaEventEngine/monitoring/index.js`
- `backend/mediaEventEngine/monitoring/dashboard.js`
- `backend/mediaEventEngine/replay/replayEngine.js`
- `backend/mediaEventEngine/audit/auditLogger.js`
- `backend/mediaEventEngine/types/eventSchema.js`
- `backend/mediaEventEngine/types/index.js`
- `backend/mediaEventEngine/types/eventTypes.js`
- `backend/mediaEventEngine/adapters/outputAdapters.js`
- `backend/vehicleIntelligence/services/vehicleIntelligenceService.js`
- `backend/vehicleIntelligence/services/index.js`
- `backend/inspection/services/workforceService.js`
- `backend/inspection/services/providerDiscoveryService.js`
- `backend/inspection/services/providerGovernanceService.js`
- `backend/inspection/services/settlementService.js`
- `backend/inspection/services/index.js`
- `backend/inspection/services/bookingService.js`
- `backend/inspection/services/providerService.js`
- `backend/inspection/services/reportService.js`
- `backend/inspection/services/organizationService.js`
- `backend/inspection/controllers/legacyCompatibilityController.js`
- `backend/inspection/controllers/governanceController.js`
- `backend/inspection/controllers/providerController.js`
- `backend/inspection/routes/organizationRoutes.js`
- `backend/inspection/routes/inspectionRoutes.js`
- `backend/inspection/config/serviceTaxonomy.js`
- `backend/validation/automotiveServices.schema.js`
- `backend/communications/services/index.js`
- `backend/communications/services/communicationsService.js`
- `backend/governance/services/index.js`
- `backend/governance/services/governanceService.js`
- `backend/vehiclePassport/services/vehiclePassportService.js`
- `backend/vehiclePassport/services/index.js`
- `backend/reliability/services/performanceService.js`
- `backend/reliability/services/databaseOptimizer.js`
- `backend/reliability/services/index.js`
- `backend/reliability/services/searchOptimizer.js`
- `backend/controllers/lowCodeController.js`
- `backend/controllers/mediaEventController.js`
- `backend/controllers/digitalTwinController.js`
- `backend/controllers/aiPlatformController.js`
- `backend/controllers/escrowOperationsController.js`
- `backend/controllers/vxpController.js`
- `backend/controllers/automationController.js`
- `backend/controllers/xosController.js`
- `backend/controllers/verificationController.js`
- `backend/controllers/dealerPlatformController.js`
- `backend/controllers/configurationController.js`
- `backend/controllers/authController.js`
- `backend/controllers/auctionController.js`
- `backend/controllers/paymentController.js`
- `backend/controllers/platformFactoryController.js`
- `backend/routes/mediaEventRoutes.js`
- `backend/workflowOrchestration/services/workflowOrchestrationService.js`
- `backend/workflowOrchestration/services/index.js`
- `backend/ownership/services/ownershipService.js`
- `backend/ownership/services/index.js`
- `backend/operations/services/operationsService.js`
- `backend/operations/services/index.js`
- `backend/middleware/auth.js`
- `backend/countries/services/index.js`
- `backend/inspectionBusinessCenter/services/reportReviewService.js`
- `backend/inspectionBusinessCenter/services/dashboardService.js`
- `backend/inspectionBusinessCenter/services/businessAnalyticsService.js`
- `backend/inspectionBusinessCenter/services/index.js`
- `backend/inspectionBusinessCenter/services/customerService.js`
- `backend/inspectionBusinessCenter/services/engineerService.js`
- `backend/utils/companyName.js`
- `backend/utils/navigationConfig.js`
- `backend/utils/escrowAccess.js`
- `backend/utils/bidRules.js`
- `backend/platform/services/index.js`
- `backend/platform/services/developerPortalService.js`
- `backend/testing/services/qualityService.js`
- `backend/testing/services/index.js`
- `backend/config/swagger.js`
- `backend/config/dealerPaperwork.js`
- `backend/config/maintenancePolicy.js`
- `backend/config/roles.js`
- `backend/partnerPlatform/services/index.js`
- `backend/partnerPlatform/services/partnerPlatformService.js`
- `backend/dataExchange/services/dataExchangeService.js`
- `backend/dataExchange/services/index.js`
- `backend/ai/services/aiDecisionService.js`
- `backend/ai/services/aiIntelligenceService.js`
- `backend/ai/services/index.js`
- `backend/revenue/services/revenueService.js`
- `backend/revenue/services/index.js`
- `helm/kayad-backend/Chart.yaml`
- `helm/kayad-frontend/Chart.yaml`
- `scripts/setup-supabase.js`
- `scripts/supabase-code-references.mjs`
- `scripts/browser-certify-mobile-nav.mjs`
- `scripts/diagnose-public-auction-api.mjs`
- `scripts/validate-release.mjs`
- `scripts/validate-supabase-migrations.mjs`
- `scripts/validate-phaseC-soft-delete-integrity.mjs`
- `scripts/validate-system-handover-core.mjs`
- `scripts/validate-premium-presentation-pass.mjs`
- `scripts/validate-pwa-mobile-contract.mjs`
- `scripts/validate-kayard-brand-customer-facing-20261121.mjs`
- `scripts/apply-schema.js`
- `scripts/lib/brandScan.mjs`
- `scripts/legacy/windows-one-off/FIX-KAYARD-REGISTRATION-COMBINED-EMAIL.ps1`
- `docs/migration/KAYARD-21-CURRENT-LEGACY-OCCURRENCE-REGISTER-20261211.csv [new]`
- `docs/migration/KAYARD-22-FULL-LEGACY-CLEANUP-AND-MIGRATION-AUDIT-20261211.md [new]`
- `src/index.css`
- `src/pages/NotFoundPage.jsx`
- `src/pages/admin/cms/components/SEOManager.jsx`
- `src/pages/dealer/dashboard/DealerCollectionAccountPanel.tsx`
- `src/components/MobileBottomNav.tsx`
- `src/components/AuthModal.tsx`
- `src/components/Navbar.tsx`
- `src/components/OnboardingFlow.tsx`
- `src/components/TopNoticeStrip.tsx`
- `src/components/mobile/index.js`
- `src/components/enterprise/EnterpriseDashboard.jsx`
- `src/components/sell/SellPage.tsx`
- `src/components/navigation/navConfig.ts`
- `src/components/navigation/PageJourneyNavigation.tsx`
- `src/components/admin/AdminWidgets.tsx`
- `src/components/auction/AuctionDisclaimer.tsx`
- `src/components/features/common/ReferralStats.tsx`
- `src/components/dealer/index.js`
- `src/services/bidApi.ts`
- `src/services/authApi.ts`
- `src/services/favoriteApi.ts`
- `src/services/inspectionApi.ts`
- `src/services/vehicleApi.ts`
- `src/services/supportApi.ts`
- `src/services/cmsFaqApi.ts`
- `src/__tests__/release/serviceWorker.test.ts`
- `src/__tests__/branding/kayardMigration.test.ts`
- `src/utils/permissions.ts`
- `src/utils/csrf.ts`
- `src/styles/kayad-admin-legacy-surface.css`
- `src/styles/kayad-theme-convergence.css`
- `src/styles/kayad-navigation.css`
- `src/styles/kayad-admin-shell.css`
- `src/api/httpRequest.ts`
- `src/api/httpClient.ts`
- `src/api/api.ts`
- `src/context/BrandingContext.tsx`
- `src/features/FinancingView.tsx`
- `src/features/Reliability/index.ts`
- `src/features/Reliability/pages/ReliabilityDashboard.tsx`
- `src/features/WorkflowOrchestration/index.ts`
- `src/features/WorkflowOrchestration/pages/WorkflowOrchestrationDashboard.tsx`
- `src/features/InspectionsView/inspectionJourney.ts`
- `src/features/InspectionsView/ProviderServicesModal.tsx`
- `src/features/InspectionsView/ProviderApplicationModal.tsx`
- `src/features/InspectionsView/RequestInspectionModal.tsx`
- `src/features/DealersView/components/DealerProfileModal.tsx`
- `src/features/MultiCountry/index.ts`
- `src/features/Governance/index.ts`
- `src/features/FinancePlatform/index.ts`
- `src/features/VehicleMarketplace/components/homepage-redesign.css`
- `src/features/VehicleMarketplace/components/VehicleMarketplace.tsx`
- `src/features/PrivateSellerPlatform/pages/PrivateSellerPlatform.tsx`
- `src/features/PrivateSellerPlatform/pages/PersonalSellingModule.tsx`
- `src/features/InspectionMarketplace/index.ts`
- `src/features/InspectionMarketplace/pages/InspectionMarketplacePage.tsx`
- `src/features/InspectionMarketplace/pages/ProviderBusinessCenter.tsx`
- `src/features/InspectionMarketplace/pages/BookingFlow.tsx`
- `src/features/InspectionMarketplace/components/ProviderCard.tsx`
- `src/features/InspectionMarketplace/components/CapabilityBadges.tsx`
- `src/features/InspectionMarketplace/components/ProviderFilters.tsx`
- `src/features/InspectionMarketplace/services/api.ts`
- `src/features/InspectionMarketplace/types/inspection.ts`
- `src/types/index.ts`

- `docs/migration/KAYARD-23-PERSISTED-IDENTIFIER-MANIFEST-20261211.csv` [new]

## G. Release disposition

**Status: PARTIALLY MIGRATED — NOT PRODUCTION CERTIFIED.**

Low-risk public identity leaks, PWA cache namespace and stale page-title fallback have been corrected in the working source archive. Technical compatibility identifiers and provider resource names remain intentionally unchanged. The next gate is a read-only owner/provider inventory of staging and legacy domains, followed by database RPC compatibility design and full test execution under the repository-declared Node version.

---

### Scan classification summary

- HISTORICAL_DOCUMENTATION_OR_EVIDENCE: 21,288 matching lines across 650 files
- DATABASE_OR_PERSISTED_IDENTIFIER: 2,913 matching lines across 526 files
- OTHER_LEGACY_REFERENCE: 2,891 matching lines across 201 files
- RUNTIME_COMPATIBILITY_IDENTIFIER: 607 matching lines across 100 files
- BRAND_TEXT_OR_COMMENT: 280 matching lines across 123 files
- DEPLOYMENT_OR_RESOURCE_IDENTIFIER: 272 matching lines across 41 files
- TEST_OR_CI_CONTRACT: 191 matching lines across 65 files
- LEGACY_ASSET_PATH_OR_FILENAME: 52 matching lines across 29 files
- LEGACY_DOMAIN_OR_ENDPOINT: 13 matching lines across 7 files
