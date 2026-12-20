# Superseded-code cleanup — 2026-12-17

Rule: delete only where a live replacement serving the same purpose was verified. Backups of every deleted file were kept outside the repo; git history on main holds the originals.

## Deleted (31 source + 4 test files)
- src/components/home/BrowseByCategory.tsx
- src/components/home/CustomerStories.tsx
- src/components/home/CustomerTestimonials.tsx
- src/components/home/EscrowTrustBanner.tsx
- src/components/home/EscrowWorkflowSection.tsx
- src/components/home/FeaturedVehicles.tsx
- src/components/home/FinalCtaSection.tsx
- src/components/home/GlobalSearchSection.tsx
- src/components/home/Hero.tsx
- src/components/home/LiveAuctionsSection.tsx
- src/components/home/PartnerEcosystem.tsx
- src/components/home/SellCarBanner.tsx
- src/components/home/TrustMetricsBar.tsx
- src/components/home/VehicleCollectionsSection.tsx
- src/components/home/WhyKayardComparison.tsx
- src/pages/home/components/HomeHero.jsx
- src/pages/home/components/HomeFeaturePillars.jsx
- src/features/VehicleMarketplace/components/HeroDesktopVehicle.tsx
- src/pages/Showroom.jsx
- src/pages/Showroom.tsx
- src/pages/dealer/DealerAuctionSetup.jsx
- src/pages/dealer/DealerAnalytics.jsx
- src/pages/dealer/DealerSettings.jsx
- src/pages/dealer/DealerTeam.jsx
- src/pages/admin/AdminDashboard.jsx
- src/pages/admin/AdminDisputes.jsx
- src/features/OwnershipPlatform/pages/BuyerPlatform.tsx
- src/pages/buyer/components/BuyerOverviewTab.jsx
- src/features/PrivateSellerPlatform/pages/PrivateSellerPlatform.tsx
- src/__tests__/pages/Showroom.test.jsx
- src/__tests__/pages/DealerAuctionSetup.test.jsx


## Replacements (verified in routes/imports)
- Homepage sections and HomeHero/HomeFeaturePillars/HeroDesktopVehicle -> PremiumHero / VehicleMarketplace composition.
- Showroom.jsx/.tsx -> DealerProfilePage under /showroom/*.
- DealerAuctionSetup.jsx -> DealerAuctionSetupWizard at /dealer/auction-setup.
- DealerAnalytics/Settings/Team -> dashboard panels (DealerSettingsPanel, DealerTeamPanel, analytics in dashboard).
- BuyerPlatform, BuyerOverviewTab, PrivateSellerPlatform -> PersonalBuyingModule / PersonalSellingModule.
- AdminDashboard.jsx -> features/AdminView; AdminDisputes.jsx -> dispute handling in the live admin sections.

## Validators retargeted or trimmed (16)
Retargeted to live files: dealer-operations-initiative, dealer-workforce-access, dealer-workspace-navigation, offer-negotiation-ui, personal-dashboard-coherence-03c, super-admin-phase3-foundation.
Checks dropped only where they guarded copy/behaviour of a deleted file: common-component-convergence, marketplace-ui-convergence, ui-surface-convergence, public-journeys-final, phase36-showroom-search (backend/sidebar/css checks kept), phase40, public-facing-convergence-20261012 (13 reads + 13 checks on deleted homepage sections).
marketplace-phase10, system-handover-core, release pass again without edits beyond the above.
Tests: legacyDealerFilesGuard now asserts the four retired files stay deleted; servicesHub and vehicleBodyTypes lists updated.

## Kept deliberately (no verified replacement or still pinned)
AdminPlatformHealth, AdminEscrowCustody, Mediation/Resolution/AppealPanel (unwired, pinned as canonical by validate-dispute-integrity), DealerPackageTab (only UI for server plans), DealerLeadsTab (validators read it; undecided), Compare, FinancingView, AuctionDiscoveryNetwork, Gallery (unrouted features), marketplaceCore, Theme*, uploadService, unused ui/* kit, ErrorBoundary/Breadcrumbs duplicates (not analysed), ten superadmin studio pages.

## Coverage gap to know about
DealerAuctionSetupWizard has no unit test; the deleted DealerAuctionSetup test targeted the old page. Recommend adding one.

## Hosted DB audit (read-only SELECT, project ubvgixwhfybbyjuvxboj)
- Roles: only user (4), dealer (3), superadmin (1) in users and profiles. Clean.
- No pending cars; no KAYARD text in website_settings, cms_seo_configs, cms_nav_items, ad_slots, admin_control_registry.
- STALE: platform_config.support_email = support@kayad.space (1 row).
- Fix added as supabase/migrations/20261217220000_support_email_canonical_domain.sql (with rollback). NOT applied to any hosted DB; applies only through the gated deploy.
