# Admin consolidation, 2026-12-17

## What changed
Related admin destinations that served one purpose are now **sections**: one sidebar entry, plus a shared tab strip above every member page.
The sidebar went from 43 entries to 16. Every page keeps its URL, component, permission rule and counter, so no deep link, bookmark or backend contract changed.

Single source of truth: `src/components/admin/adminNavigation.ts` (groups, sections, members, redirects, permission helper).
`AdminSidebar.tsx` renders one entry per section; `AdminSectionTabs.tsx` renders the tab strip (only tabs the administrator may open, only when at least two exist).

| Group | Section (sidebar entry) | Tabs |
|---|---|---|
| Command Centre | Dashboard | |
| | Analytics & Insight | Traffic Analytics (superadmin), Market Data |
| Marketplace | Listings | All Listings, Safety Moderation, Featured Vehicles |
| | Auctions | Auctions, Bids |
| | Inspections | Inspections, NTSA Queue, Provider Governance |
| | Public Site | Public Platform, Site Designs |
| Accounts & Onboarding | Applications | Registration, Dealer Verification, Personal Accounts, Inspectors |
| | People & Businesses | Users, Dealers, Businesses & Ownership |
| Finance | Escrow & Payments | Escrows, Transactions |
| Customers & Growth | Support | Support Tickets, Feedback |
| | Trust & Moderation | Reports, Chats, Reviews |
| | Marketing & Messaging | Ad Manager, Broadcast, Messaging Rules, Referrals |
| Platform & Security | Operations | Control Room, Governance, System Overview |
| | Security & Recovery | Security Log, Platform Recovery, Panic Room (superadmin) |
| | Staff & Access | Staff, Staff Permissions, Owners (all superadmin) |
| (pinned) | Settings | |

## Redundancies removed
- `/admin/support` and `/admin/support-tickets` rendered the same component. `/admin/support` is now a redirect (query and hash kept) to the canonical page; the dashboard links, capability inventory and tests point at the canonical path. Permissions on both were identical.
- Provider Governance, Messaging Rules (Communications) and Owners were registered but reachable only from the dashboard; they are now tabs in the section where they belong (no longer orphaned).
- Deleted two files with zero references anywhere (code, tests, validators, CI): `pages/admin/components/AdminModuleWidgets.jsx`, `AdminSettingsField.jsx`.
- Admin heading italics and the "opens elsewhere" icon on same-tab dealer links were cleaned up in the previous pass.

## Dependency analysis: found but NOT deleted (needs an owner decision)
Unrouted legacy files that validators or tests still pin. Each is a candidate for a dedicated retirement change that retargets its checks:
- `pages/admin/AdminDashboard.jsx` (258 lines): old duplicate dashboard; the canonical one is `features/AdminView`. Pinned by validate-super-admin-phase3-foundation.
- `pages/admin/AdminDisputes.jsx` (255): legacy disputes page; disputes are escrow-centric now. Mentioned by the capability inventory.
- `pages/admin/components/AdminPlatformHealth.jsx` (60): pinned by validate-phase05-system-health and the inventory.
- `pages/admin/AdminEscrowCustody.jsx` (113): pinned by two test files and two validators.
- Ten "studio" pages (automation, lowcode, vxp, xos, ai, digital-twin, control-center, platform-factory, integration, intelligence, command-center, improvement; about 7,000 lines) are superadmin-only, linked only from the capability inventory, and overlap each other and Control Room / Governance. They have backend routes and migrations behind them, so merging or removing them is a product decision, not a cleanup.

## Verification (executed)
- tsc clean.
- Validators: all pass except the 3 environment gates (provider certification, live-runtime, local-supabase). Ten sidebar-source validators were retargeted at the new navigation module; the exact-match destination check now lists 41 destinations (the old 38 plus the 3 newly reachable).
- Frontend suite: 267 files, 2,355 tests passed (1 skipped). New AdminSectionTabs test covers tabs, permissions, uniqueness and the redirect. Phone (360, 390, 768) and desktop (1280) capture of a section page: no overflow.
