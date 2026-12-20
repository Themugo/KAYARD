# Auctions: dealer per-unit rules and personal-account grant (2026-12-18)

## Owner decisions applied
- **Dealers:** set an auction per unit (per vehicle) with their own rules per unit. No admin approval per auction.
- **Personal accounts:** may auction only while an admin / super admin / the owner has switched auctions ON for THAT account. After the grant, each car still passes the existing per-vehicle safety steps (inspection, custody, admin decision: `kayard_private_seller_gate`).
- **Who grants:** new permission `personal_auction_grant`. Super admin and the owner hold it; an admin holds it only when the owner assigns it. Reason (5+ chars) required, audited with before/after, no self-grant.
- **Rules for personal accounts:** fixed by KAYARD. The seller supplies price, optional reserve, dates, collection place and acceptance of terms; any other field is refused with 400.

## What exists now
| Capability | Where | Status |
|---|---|---|
| Dealer per-unit setup (reserve, increment, anti-snipe, commitment, settlement, deadlines), one saved setup per vehicle | `PUT/POST /api/dealer/cars/:id/auction/setup, /publish` -> `auction_setups` (car_id) | existing; per-unit independence now proven by test |
| Published setup immutable; changes by controlled amendment | auctionSetup.service | existing, tested |
| Grant/revoke personal-account auctions | `PUT /api/admin/users/:id/personal-auction`, `GET .../personal-auction`, `GET /api/admin/personal-auction-grants` | NEW |
| Personal setup with platform-fixed rules | `PUT /api/dealer/cars/:id/auction/personal-setup`, `POST .../personal-publish` | NEW (path prefix is `/dealer` only because of existing route mounting) |
| Grant enforced at | proposal creation, setup save, setup publish, auction start | NEW; replaces the old global `PRIVATE_SELLER_AUCTIONS_ENABLED` switch |
| Commitment goes to KAYARD for personal sellers | `bidSecurityService` (already forced recipient platform) | existing |

## Behaviour to know
- Revoking stops NEW proposals, setups and starts. An auction already live runs to completion so bidders are protected.
- Fail closed: if the grant cannot be read the answer is "not granted" (HTTP 503), never "granted".
- Migration `20261218150000_personal_auction_grants.sql` creates the grant table and is NOT applied. Until it is applied, no personal account can auction (same as before this change). Rollback provided.
- Personal fixed-rule defaults are NOT owner-confirmed: increment KES 5,000; anti-snipe 120s window / 120s extension / max 3; commitment 5% held by KAYARD; escrow settlement; 48h winner payment. Override in `auction_platform_policies.config.personalAuctionRules`.

## Tested (executed)
Policy folder 121, regression 3,302 (one time-based flake in visitorAnalytics passes alone), auction 76, admin 57, hardening 50, security 135, validation 109, utils 100; frontend admin+utils 592; tsc clean. New: grant API 16, rules+setup+dealer per-unit 17, routes 9, start guard 4.

## NOT done / NOT verified
- No admin screen to switch a personal account's auctions on or off (API only), and no personal-account screens for the personal setup endpoints.
- Not run end to end: bidding, closing, winner payment and settlement for a real auction (needs a real backend/database). Existing unit tests for those pass; no live run.
- Hosted database: migration not applied; no hosted writes made.
- Staff delegation: auction setup routes are dealer-owner only (`allowRoles("dealer")`); dealership staff cannot set auctions. Decide whether they should.
- Per-unit rules for dealers have a Dealer UI that was not re-tested in a browser.

## Screens and staff activation (2026-12-18, 11:06 request)

| Who | Screen | Route | Gate (server-enforced on every call) |
|---|---|---|---|
| Admin / super admin / owner | Settings → **Auctions** tab (`AdminSettingsPersonalAuctions.jsx`) | `/admin/settings?tab=auctions` | `personal_auction_grant` (delegated to admins by the owner; super admin has it). Reason ≥5 chars. Audited. |
| Personal account | **Auction your vehicle** (`PersonalAuctionSetup.jsx`) | `/account/auction-setup` (link from My vehicles) | role user + verified email + grant, then per-car safety steps. Seller sets only price, reserve, dates, collection place, terms. |
| Dealer owner | Auction Setup wizard (per unit, per-unit rules) | `/dealer/auction-setup` | approved dealer |
| Dealer staff | **Auctions** tab in the dealership workspace, and the same wizard route | `/dealer/auction-setup` | team permission **`canManageAuctions`**, OFF in every built-in role; the dealer switches it on per staff member in Team → staff → permissions. Revocation is immediate (membership re-read per request). |

Staff act as the dealership identity, so the dealer verification gate and the per-car rules apply exactly as for the owner. Staff cannot reach the personal-account endpoints.
Backend additions: `GET /dealer/personal-auction/status`, `GET /dealer/cars/:id/auction/personal-setup`; `GET /dealer-platform/inventory` also accepts `canManageAuctions` (read-only) so an auctions-only staff member can list vehicles.
