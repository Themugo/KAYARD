# Featured vehicles: audit and remediation (2026-12-06)
Evidence tier: LIVE on a disposable local stack (PostgreSQL 16, PostgREST, real Express backend, real browser). Hosted Supabase untouched. Status: TESTED, not certified.

## Scope
1. Homepage featured-vehicle campaigns (`/api/admin/featured-campaigns`, `/api/featured-campaigns/current`, `AdminFeaturedVehicles.jsx`, homepage hero).
2. Per-listing promotion (`PATCH /api/cars/:id/promote`, `cars.is_promoted`, `GET /api/cars?featured=true`).

## Results
Live journey `backend/tests/journeys/featuredVehicles.live.mjs`: 65/65. Browser `backend/tests/journeys/browser/featured.e2e.cjs`: 9/9 (admin screen at 390/1280 px, create, homepage hero shows the vehicle with the FEATURED VEHICLE badge, pause removes it after the 30 s public cache).

| ID | Severity | Gap found | Fix |
|---|---|---|---|
| FV1 | High | Any seller could set `isPromoted=true` on their own listing, and any staff role (HR, accounts, support, moderator) could promote any listing, through `PATCH /cars/:id/promote`. That bypassed the admin-controlled featured campaigns and made homepage placement free. Not audit-logged. | Promotion now needs the `manage_ads` permission. The owner may still choose the cover photo and take their own listing off promotion. Every change is written to the audit log (`listing_promoted` / `listing_unpromoted`). |
| FV2 | Medium | "One running campaign per vehicle" was checked in code only. Two admins saving at the same moment could both pass. | Exclusion constraint `featured_campaign_no_overlap` (migration `20261208160000`, owner-run, idempotent, skips with a NOTICE if overlapping rows already exist). The service maps the database refusal to 409 `CAMPAIGN_OVERLAP`. Live: 4 simultaneous saves gave 1×201 and 3×409. |
| FV3 | Low | Campaign history showed only a short campaign id. | History now names the vehicle and the person. |
| FV4 | Low | "Search" button wrapped to "Sear / ch" on the admin screen. | Button no longer shrinks or wraps. |
| FV5 | Low | Comments and the screen text called the feature "Super Admin" although access is the `manage_ads` permission (superadmin, admin, marketing, ad_manager). | Wording corrected. Rights unchanged and verified. |

## Verified without change
- Rights: superadmin, admin, ad_manager and marketing can manage campaigns. Moderator, accounts, technical support, HR, dealer, user and anonymous are refused (read and write).
- Validation: bare local times, end before start, already ended, over 366 days, order 0 and 100, unknown/sold/non-UUID vehicle, extra fields.
- Lifecycle: create, edit, pause, resume, end now and delete (confirmation required), full history, every change in the audit log.
- Public feed: only current, unpaused campaigns whose vehicle is available and not deleted; ordered by display order; returns only `carIds` and `serverTime`; never errors the homepage.
- The `approved` column does not gate public visibility (public listings use `status = available`), so featuring follows the same rule.

## Open / not changed
- Homepage fetches up to 12 vehicle details one by one for the campaign (N+1) and refreshes every 5 minutes. Low impact; a batched endpoint would be cleaner.
- A pause or end can take up to 30 seconds to leave the public homepage (public cache).
- No paid-placement or billing model exists for featuring (owner decision).
- `STAFF` roles outside `manage_ads` can no longer promote. If a product need for seller-paid promotion exists, it needs its own package entitlement and payment flow.
