# Admin Navigation and Functionality Map (Stage A/C)
Source: `src/components/admin/AdminSidebar.tsx`, `AdminRouteSurface.tsx`, `src/pages/admin/*` (SRC). Status values are SRC-level ("page exists, calls API") — NOT browser-verified; per-page loading/empty/error states are only confirmed where noted. Columns: current group → target group.

| Route | Page | Now → Target | Notes |
|---|---|---|---|
| /admin | AdminDashboard/AdminView | Command Centre | home |
| /admin/traffic-analytics (SA) | AdminTrafficAnalytics | Command Centre → Customer & Growth | overlaps Reports/Market Data by theme only |
| /admin/cars, /moderation, /featured-vehicles, /auctions, /bids, /inspections, /ntsa-queue | listing ops | Marketplace → Marketplace Operations | Bids: suspicious tab 503 "not provisioned" |
| /admin/applications | AdminApplications | Accounts → Accounts & Verification | registration queue |
| /admin/dealer-verifications | AdminDealerVerifications | same | documents/verification; overlaps Applications (same entity, different stage) |
| /admin/businesses | AdminBusinesses | same | business + ownership |
| /admin/sellers ("Dealers") | AdminSellers | same | dealer accounts |
| /admin/users | AdminUsers | same | all users incl. personal |
| /admin/private-seller-applications ("Personal Accounts") | AdminPersonalAccounts | same | personal accounts |
| /admin/inspector-applications | AdminInspectorApplications | same | |
| /admin/escrows, /transactions | finance | Finance → Finance & Trust | disputes/escrow custody pages exist but unlinked |
| /admin/support-tickets, /reports, /chats, /reviews, /feedback | Customer Care | → Customer & Growth (reports/chats/reviews → Trust) | |
| /admin/market-data, /ads, /broadcast, /referrals | Growth | → Customer & Growth | |
| /admin/security-log | AdminSecurityLog | → Platform Governance | audit/security events |
| /admin/platform-governance (SA) | AdminGovernance | → Platform Governance | lifecycle governance |
| /admin/staff, /staff-permissions (SA) | AdminStaff / Permissions | → Team & Access | platform staff ONLY |
| /admin/control-room, /webhoist, /panic-room, /platform-recovery | ops | → Command Centre / Platform Governance | Control Room vs System Overview both health views |
| /admin/site-designs, /settings | config | → Platform Governance (config) | |
| **Unlinked but routed** | ContentStudio, AutomationStudio, ConfigurationCenter, BusinessObjectStudio, VisualExperienceStudio, ExperienceStudio, AIPlatformBuilder, DigitalTwinCenter, EnterpriseControlCenter, IntegrationStudio, GovernanceStudio, ExecutiveIntelligenceCenter, EnterpriseCommandCenter, ContinuousImprovementCenter, PlatformFactory, AdminOwnerManagement, AdminCommunications, AdminProviderGovernance, AdminSupportWorkspace, AdminDisputes, AdminEscrowCustody, AdminAuction* | reachable by URL only | Not in sidebar; keep URLs, classify in Stage C review (do not delete). |
| Missing | Dealer team oversight for platform (read-only view), invitation oversight | — | dealer employees stay in the dealer workspace; admin sees counts only |

## Overlap verdicts (SRC, summary level; deeper per-page data-dependency check still open)
Users vs Personal Accounts: same `users` table, different filter/workflow → keep both, cross-link. Dealers vs Businesses: account vs ownership record → keep, link. Applications vs Dealer Verifications: same registration entity at different stages → unify under Accounts & Verification, governed by `registration_applications` (E1). Staff vs Staff Permissions: one subject, two screens → merge into Team & Access tabs. Security Log vs Platform Governance: log of events vs lifecycle actions → both read `account_status_events` after E1. Control Room vs System Overview: both health/ops → consolidate into Command Centre. Moderation vs Marketplace Ops: moderation is a subset of listing ops. Reports vs Traffic vs Market Data: different data (user reports / traffic / market) — not duplicates.
Not done: browser execution of any admin page; exact API per page.
