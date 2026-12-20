# Public-facing inventory (2026-12-16)

Method: the real code was read (routing table `src/utils/knownRoutes.ts`, `src/App.tsx`, admin route table `AdminRouteSurface.tsx`, sidebar, `backend/routes/*`), plus read-only hosted SELECTs for row counts. Labels: **VERIFIED** (code or hosted output seen), **UNVERIFIED**. This is an audit of what exists; no module was invented. It is a structured inventory of routes, features and configuration sources, not a line-by-line scan of every string (see the register's limits).

## A. Public routes (from `knownRoutes.ts`)
Exact: `/ /login /admin/login /register /forgot-password /reset-password /verify-email /owner-invite /force-password-change /notifications /gallery /marketplace /auction /auctions /escrow /support /inspections /financing /sell /sell-car /sell-vehicle /saved /profile /payments /chat /account/ownership /dashboard /buyer-platform /seller-platform /seller-dashboard /dealer /inspector/dashboard /dealer/setup /dealer/onboarding /dealer/auction-setup /dealer/auction-operations /dealer/auction-money /dealer/payment-methods /terms /privacy /how-it-works /about /admin`. Prefixes: `/admin/ /auction/ /cars/ /showroom/ /dealer/auction-operations/`. In-app navigation also uses `?nav=` ids (marketplace, dealers, auctions, inspection-marketplace, kayardlive, escrow, financing, support). Only the first group of those are truly public; account, dealer and admin areas are authenticated.

## B. Public surfaces and their configuration source
| Surface | Component / API | Configuration source today | Admin screen | Status |
|---|---|---|---|---|
| Header navigation | `Navbar`, `navigation/navConfig.ts` | structure in code; show/hide/order in `platform_config.navigation` via `/api/admin/public/config` | Command Centre > Navigation | live (presentation only) |
| Top notice ticker | `TopNoticeStrip` | `ad_slots` (`top_ticker`) + public config | Ad Manager | live |
| Brand, logo, colours, fonts | `BrandingContext`, `BrandMark` | `platform_config.branding`, logo asset in `system_settings` | Settings > Branding, Site Designs | live |
| Homepage hero | `PremiumHero`, `VehicleMarketplace` | hero slides, `heroPresentation`, featured campaigns | on-page Hero editor, Featured Vehicles | live |
| Homepage sections, shortcuts, categories | `VehicleMarketplace`, `GlobalSearchSection` | **code** | none | code-only |
| Vehicle categories (body types) | `FilterSidebar`, `GlobalSearchSection`, `MobileFilterDrawer`, `types` | **code, duplicated in 4 files** | none | code-only, duplicated |
| Sorting options | `VehicleMarketplace` | code | none | code-only |
| Footer (live) | inline `<footer>` in `App.tsx` | **code** | none | code-only |
| Footer (unmounted) | `components/Footer.tsx`, `components/layout/Footer.tsx` | branding footer fields | Settings > Branding | **inert** (only `AppLayout`/`CustomerLayout`, which App does not mount, use them) |
| Support contact | admin saves `support_email`, `support_phone` | `platform_config` | Settings > General | was inert; now exposed to the public footer (this change) |
| About, How it works | `pages/InfoPages.tsx` | code | none | code-only |
| Terms, Privacy | `pages/LegalPage.tsx` | code | none | code-only (intentional, review-gated) |
| FAQs | `SupportFAQ` -> `/api/cms/faqs` | `cms_faqs` (0 rows hosted) | Content Studio | live path, no content |
| KAYARD Live content | `KAYARDLive` -> `getCMSContent` | `cms_contents` (0 rows) | Content Studio | live path, no content |
| Content Studio pages | `/api/cms/pages/s/:slug` | `cms_pages` (0 rows) | Content Studio | **no public consumer** |
| Banners, campaigns (CMS) | `/api/cms/banners`, `/campaigns` (staff only) | `cms_banners`, `cms_campaigns` (0 rows) | Content Studio | **no public consumer** |
| SEO titles, descriptions, canonical | `index.html`, `utils/seoMeta.ts`, `pageTitle.ts` | code | none | code-only (protected) |
| Sitemaps, vehicle social previews | `backend/routes/seoRoutes.js` | generated | n/a | system-generated |
| Public config API | `GET /api/admin/public/config` | allow-list `PUBLIC_CONFIG_FIELDS` | n/a | live, now includes support contact |
| Listings, search, filters, detail | `/api/cars`, `VehicleMarketplace`, `VehicleDetailModal` | system data | Listings, Moderation | live |
| Dealer storefronts | `/showroom/:id`, `DealersView` | dealer data | Dealers | live |
| Auctions, inspections, escrow, financing, support, services | feature views | module data | module screens | live (financing and insurance content UNVERIFIED) |
| Registration, onboarding | `OnboardingFlow`, `DealerOnboarding` | `system_settings.onboarding_policy`, `dealer_paperwork_policy` | Settings > Onboarding, Dealer paperwork | live |
| Cookie notice/consent | UNVERIFIED (no dedicated consent component found in this pass) | n/a | n/a | open |
| Email and PDF templates | `backend/services/email.service.js`, `pdfService.js` | code | `communication_templates` table exists (0 rows hosted); consumer UNVERIFIED | code-only |

## C. Admin surfaces that touch public content
Command Centre (`/admin`, includes Navigation and Onboarding modules), Settings (`/admin/settings`: General, Branding, Onboarding, Dealer paperwork, Listing), Site Designs, Featured Vehicles, Ad Manager, Broadcast, Communications, Content Studio (`/admin/cms`, URL only), Configuration Center (`/admin/config`, URL only), Automation and several superadmin studios (`vxp`, `xos`, `lowcode`, etc.; relevance to public content UNVERIFIED). Sidebar now also lists **Public Platform** (`/admin/public-platform`), the index of all of these.

## D. Hosted evidence (read-only)
`cms_pages, cms_contents, cms_faqs, cms_banners, cms_campaigns, cms_announcements, cms_nav_items, cms_navigation, cms_footer_configs, cms_hero_sections, cms_seo_configs, cms_theme_configs, cms_website_settings, cms_popups, cms_forms, cms_media, cms_revisions, website_settings, ad_slots, localization_strings`: all 0 rows. `platform_config` 1 row; `system_settings` 12 rows; `featured_vehicle_campaigns` 1 row. Hosted `support_email` is `support@kayad.space` (old domain; canonical is kayard.co.ke), so it must be corrected before the public footer shows it.

## Phase B update (2026-12-16)

`/about`, `/how-it-works` and the public footers (homepage and mini-footer) are now admin-managed (draft/preview/publish) with built-in defaults. Terms/Privacy remain code-controlled and locked. Body-type lists use one source. See `PHASE-B-SLICE-REPORT.md`.

## Phase B.1 update (2026-12-16)
Footer: one managed document feeds the homepage footer and the compact footer (12 unique links, verified in a real browser). Custom logos render on a white plate. Legacy footer components remain mounted only by `AppLayout`/`CustomerLayout` (not by the live app shell). See PHASE-B1-ACCEPTANCE-AUDIT.md for the per-entry classification.
