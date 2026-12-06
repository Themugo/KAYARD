# Admin Dashboard — Certification Record (second pass)
Date: 2026-12-06 · Base: branch r18-mobile-nav-closure-v2 @ ec490256 · Nothing staged, committed, pushed or deployed · Evidence from DISPOSABLE local stacks only. Hosted Supabase untouched.
**Status: IN PROGRESS (audited and partly extended). Not CERTIFIED.**

## 1. Audit of every existing admin destination (done before any change)
Script `browser/adminCrawl.e2e.cjs` logged in as an ordinary admin and as a superadmin and opened **every sidebar destination (35 admin / 40 superadmin entries)**, recording page errors, failed API calls, horizontal overflow and placeholder text. Result: **no page errors, no overflow, no placeholder text; every destination renders.** Findings:
| # | Finding | Severity | Status |
|---|---|---|---|
| A1 | `/admin/bids`: `GET /api/bids/admin/suspicious` returns 503 by design — nothing writes `bids.is_suspicious` and the column is in no migration (route comment). The tab is a feature without a data source. | Medium | OPEN — needs a decision (build the flagging job or remove the tab) |
| A2 | Superadmin (non-owner) dashboard requests `/api/admin/staff` (owner-only) → 403 in the console. | Low | OPEN |
| A3 | Panic Room / Platform Recovery request `/api/admin/system/maintenance/status` → 403 for a non-owner superadmin (three-tier hierarchy: System Owner > superadmin > admin is deliberate). Pages render; owner-only controls are not usable by superadmins. | Low | OPEN — confirm intended UX |
| A4 | The crawl itself hit the global API rate limit (429) when run fast; a 429 on `/api/admin/public/config` blanks the app shell. | Low | Test artifact; resilience gap recorded |
Not done: a click-through of every button/dropdown/tab on the ~35 pre-existing pages (only render/API/overflow level). Do not read this as a functional audit of each page.

## 2. The 13 areas — where each lives today
| # | Area | Page / route | Data source | Status |
|---|---|---|---|---|
| 1 | Overview | `/admin` (existing dashboard) | existing endpoints | IMPLEMENTED (existing); not redesigned |
| 2 | Registration applications | `/admin/applications` | `/api/admin/applications` | TESTED (browser D2–D6; 7 vitest; live J2/J7) |
| 3 | Personal accounts | `/admin/private-seller-applications`, `/admin/users` | existing | IMPLEMENTED (existing), renders |
| 4 | Dealer accounts | `/admin/sellers`, `/admin/dealer-verifications` | existing | IMPLEMENTED (existing) |
| 5 | Garage/workshop accounts | `/admin/businesses` (type filter), `/admin/provider-governance` | `/api/admin/businesses` | TESTED (J10, vitest, browser T1–T3) — no dedicated top-level entry |
| 6 | Inspection companies | `/admin/businesses` (type filter), `/admin/inspector-applications`, `/admin/inspections` | same | TESTED (directory) |
| 7 | Business ownership & memberships | `/admin/businesses` detail dialog | `/api/admin/businesses/:kind/:id` | TESTED |
| 8 | Staff and roles | `/admin/staff`, `/admin/staff-permissions` (superadmin) | existing, owner-gated mutations | IMPLEMENTED (existing) |
| 9 | Verification and documents | `/admin/dealer-verifications`, applications | existing | IMPLEMENTED (existing) |
| 10 | Marketplace oversight | `/admin/cars`, `/moderation`, `/auctions`, `/bids` (see A1), `/escrows` | existing | IMPLEMENTED (existing) |
| 11 | Reports and operational activity | `/admin/reports`, `/admin/control-room` | existing | IMPLEMENTED (existing) |
| 12 | Audit trail | `/admin/security-log` (admin); governance audit history (superadmin tab) | `audit_logs` | IMPLEMENTED; superadmin tab TESTED |
| 13 | Platform settings | `/admin/settings` (+ onboarding, branding, listing, paperwork) | existing | IMPLEMENTED (existing) |

## 3. Honest completion statement
Areas 2, 5–7 and the governance audit are new and tested. The other areas **already existed** and were audited only for render/API/overflow; they were not redesigned. The directive's full 13-area *redesign* (compact premium unification, an Overview rebuilt around real KPIs, dedicated Garage and Inspection entries) is **NOT DONE**. Approved mobile navigation and header untouched. Responsive: new pages swept 18/18 earlier and the key admin routes (9 admin, 7 superadmin) in the 303-check portal run at 320/360/390/430/820/1440 passed render + no-overflow + no-page-error.
