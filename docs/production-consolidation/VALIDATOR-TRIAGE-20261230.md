# Validator triage register — 2026-12-30

Branch `work/hero-photo-fit-integration-20261230` (main e34ba79c0 + the supplied zip's local hero-photo-fit work + fixes below). 260+ `scripts/validate-*.mjs`; most are source-text assertions that are **not** part of the CI gate. Rule applied: a validator is changed only after the underlying behaviour was read in current code; nothing was deleted or loosened without that proof.

## Fixed this round (behaviour verified, assertion updated)

| Validator(s) | Class | Evidence |
|---|---|---|
| 15 pre-rename validators (escrow-*, offer-*, messaging-*, marketplace-convergence, registration-onboarding-e2e-contract, etc.) | Stale: DB objects renamed kayad_*→kayard_* by `20261220120000` | validators now read the final schema via `scripts/lib/finalSchemaView.mjs` |
| soft-delete-integrity | Stale: check moved to `isPublicListing` | `backend/middleware/publicListingVisibility.js` excludes `deleted_at`; `carController.getCar` rejects non-public for non-owner/non-admin |
| auction-eligibility-refresh | Stale: error code is now `AUCTION_REGISTRATION_CLOSED` | `backend/services/auctionWindow.js`, `refreshBidderEligibility` calls `assertRegistrationWindow` |
| marketplace-ui-convergence, marketplace-convergence, admin-dealer-page-journey-navigation | Stale (markup/import form changed) | InventoryCardMedia import; `<AdminLayout key=…>` |
| single-vehicle-hero, public-homepage-premium-refinement | Stale: hero source now `[...campaignVehicles, ...selected, ...featuredVehicles]` de-duplicated by id; featured feed paginates all pages, available listings only | `VehicleMarketplace.tsx` ~706-828 |
| homepage-compact-layout | Obsolete design assertions (title/photo side-by-side hero was superseded; journey nav now also suppressed on the redesigned auctions/discovery page, PR #377) | `App.tsx` 655, 825-830; `PremiumHeroMobileLayout` vitest passes |
| brand-palette-convergence | Fixed in CSS: `rgba(0,0,0,.8)` inside an alpha-only `mask-image` changed to brand navy (alpha channel identical) | `premium-hero-showcase.css` |
| listing-self-publication | Stale: regex window too short for the longer role list; POST /inventory uses `requireDealerVerification`, GET/bulk use `requireDealerWorkspaceEligibility` (dealers → verification) | `dealerPlatformRoutes.js` 95-119 |
| listing-visibility | Stale: admin route-to-role map was removed from AuthContext (#370); gating is permission based (`MANAGE_USERS`) | `permissions.ts:169` |
| final-system-surface-guard, premium-sell-auth-public-convergence | Stale: dealer-workspace gate moved into `DealerDashboard` (`DealerAccountRequired` for non-dealers) plus `RequireDealer` on `/dealer`; notice strip now `supportCompact` variant | `DealerDashboard.tsx:368`, `App.tsx:617,1025` |

**Self-correction:** PR #371 added a four-column phone shortcut CSS block. Classic Teal's more specific rule (`.kayard-homepage .kk-home-discovery .kk-hero__shortcuts`, two columns) always overrode it, so it was dead code contradicting the tests. Removed here. The phone label swap to "Auto Services" is unaffected.

## Still failing: 43, NOT individually verified

Not classified yet. Do not treat any row as "stale" or as "defect" until verified. Environment-dependent rows are marked.

| Validator | First failing assertion (truncated) | Status |
|---|---|---|
| admin-command-centre-live-sync | FAIL dashboard operational links use permission filtering | unverified |
| admin-dealer-verifications | FAIL Approval does not conflate dealer and listing approval | unverified |
| admin-mobile-shell-scroll | AssertionError [ERR_ASSERTION]: existing route and permission calculation is preserved | unverified |
| admin-reviews | FAIL Moderation recalculates dealer rating after status change | unverified |
| auction-360-execution | FAIL status indicator distinguishes loading, unavailable, live and idle | unverified |
| auction-bid-surface | FAIL canonical auction discovery uses real auction transport | unverified |
| auction-bidder-registration | FAIL payment convergence: 1 contract(s) missing | unverified |
| auction-lifecycle-integration | FAIL: late registration remains blocked | unverified |
| auction-payment-and-settlement-journey | AssertionError [ERR_ASSERTION]: The input did not match the regular expression /setInterval\(refreshOutcome, 10000\)/. Input: | unverified |
| auction-public-error-states | FAIL signed-out saved tab does not show a false zero count | unverified |
| auto-services-mobile-polish | FAIL Desktop provider marketplace and shared KAYARD.KE theme remain the base | unverified |
| brand-identity-admin-editability | FAIL default branding uses bundled master logo | unverified |
| command-centre-layout | FAIL Marketplace metrics and operational panel hierarchy are present | unverified |
| communications-provider-certification (env-dependent: credentials / Docker) | AssertionError [ERR_ASSERTION]: email certification requires its provider credential set in the execution environment. | unverified |
| control-room-api-gap-closure | FAIL production frontend contract exists with verified public values and no server secrets | unverified |
| desktop-marketplace | FAIL canonical single-vehicle hero retained | unverified |
| global-theme-convergence | FAIL reference palette retains Automotive Services hero token | unverified |
| homepage-compact-polish | FAIL category strip and search bridge have tighter mobile spacing | unverified |
| homepage-design-direction-320-430 | FAIL compact mobile override targets the full 320–639px range | unverified |
| homepage-final-enforcement | AssertionError [ERR_ASSERTION]: The input did not match the regular expression /getEffectiveGridColumns\(gridColumns, inventoryResultsWidth\)/. Input: | unverified |
| inspection-qa-contract (kept strict: stored-PDF requirement not weakened; product gap pending approval) | FAIL PDF generation creates a real uploaded artifact | unverified |
| inventory-presentation-06e | FAIL Six-width real-browser regression remains included in the working baseline | unverified |
| kayard-brand-customer-facing | FAIL 820 customer-facing KAYARD occurrence(s): | unverified |
| kayard-brand-identity | AssertionError [ERR_ASSERTION]: The input did not match the regular expression /KAYARD'\)\s*merged\.logoText\s*=\s*'KAYARD.KE'/. Input: | unverified |
| kenya-only-showroom-refinement | FAIL Showroom regression tests assert Kenya-only scope | unverified |
| lead-crm-domain-end-to-end | FAIL - dealer platform delegates to canonical lead service | unverified |
| live-runtime (env-dependent: credentials / Docker) | FAIL live runtime: missing SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Configure backend/.env before running this validator. | unverified |
| local-supabase (env-dependent: credentials / Docker) | Error: Supabase local start: failed | unverified |
| master-polish-regression | AssertionError [ERR_ASSERTION]: SupportFAQ category filter uses role="tablist"/"tab" with aria-selected | unverified |
| mobile-discovery | FAIL Mobile drawer reuses InventoryFilterPanel and shared values | unverified |
| mobile-menu-icons | FAIL existing canonical nav config remains in use | unverified |
| no-local-notification-state | FAIL: App ref regression remains absent | unverified |
| personal-dashboard-coherence-03c | FAIL Inspections account mode no longer inserts a second dashboard hero | unverified |
| personal-selling-photo-performance | FAIL Photo MIME and file-size validation is applied | unverified |
| public-facing-convergence | FAIL support public entry remains the existing Support workflow | unverified |
| pwa-mobile-contract | FAIL PWA theme matches Slate Teal chrome | unverified |
| responsive-integration | FAIL Tablet inventory grid uses two responsive columns | unverified |
| search-auction-mobile-polish | FAIL auction still loads live/scheduled/completed from canonical service | unverified |
| super-admin-cards | FAIL six existing KPI labels and destinations remain in the current command centre | unverified |
| super-admin-completion | FAIL Quick actions and KPI links are offered only for destinations the role may open | unverified |
| unified-mobile-menu | AssertionError [ERR_ASSERTION]: mobile and desktop nav use role-aware child visibility | unverified |
| vehicle-cards-details | FAIL Modal gallery main image uses contain | unverified |
| vehicle-presentation-compliance | FAIL loading, genuine empty, and request failure have separate hero states | unverified |
