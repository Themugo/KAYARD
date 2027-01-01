# Buyer-to-seller communication: operations audit (2027-01-01)

Base: `origin/main` f3126f65a (#399), identical to KAYARD-main_7.zip. No design, card, photo, hero, dashboard or navigation change.

## Root causes (what was verified, and how)

| # | Defect | Evidence | Status |
|---|--------|----------|--------|
| 1 | Call seller never showed the number; desktop `tel:` link does nothing without a handler | `ContactSellerSheet` rendered only a "Call seller" anchor | Fixed: number shown, Copy action, status message |
| 2 | Call/WhatsApp intents were anonymous events only, never linked to the seller's lead | `recordListingInterest` wrote `events` rows with `user_id: null` only | Fixed for signed-in buyers (see below) |
| 3 | Signed-in explicit enquiry was dropped when the visitor had analytics off (DNT/GPC) | `recordListingInterest` returned early on `trackingAllowed()` | Fixed: explicit signed-in call/WhatsApp bypasses the telemetry gate; anonymous still honours it |
| 4 | Call, WhatsApp and Chat could create parallel leads for one buyer, seller and vehicle | Lead business key includes `source` | Fixed: one open lead is reused; chat adopts an existing phone/WhatsApp lead |
| 5 | WhatsApp can never appear on hosted data | Read-only hosted check: `cars.public_whatsapp_number` column absent; 0 of 12 available listings have a verified seller phone | NOT changed. Migration `20261231190000_listing_whatsapp_public_opt_in.sql` still needs your approval; WhatsApp also needs sellers to verify their phone. Code already degrades (Call and Chat unaffected). Sheet now says so and points to Call/Chat |
| 6 | Chat start, listing/recipient validation, idempotent thread, lead from chat, favourite to chat prompt, auth return | Code trace + existing tests + browser audit | No defect found |

Hosted state (read-only, aggregates only): 12 available listings, all with an approved seller and a phone; `leads` 0 rows, `chats` 1, `messages` 0; RLS on `leads` enabled; RPCs `kayard_create_lead_atomic` and `kayard_transition_lead_atomic` present. Nothing was written.

## Changes
- `backend/services/leadService.js`: `findOpenLeadForListing`, `recordBuyerContactIntent` (idempotent per client event id, records intent, never a completed call), chat adopts an existing `phone`/`whatsapp` lead.
- `backend/services/listingCommunication.service.js`, `backend/routes/carRoutes.js`: `/interest` accepts optional auth; a signed-in buyer's call/WhatsApp intent for an eligible, available listing that is not their own updates or creates the lead. Lead failure never blocks the call. Guests stay anonymous.
- `src/features/VehicleMarketplace/components/ContactSellerSheet.tsx`, `src/services/listingInterestApi.ts`: visible number, copy action, explicit-enquiry flag, honest unavailable messages.
- No database migration is added by this change (`leads.source` and `lead_activities.type` are unconstrained text).

## Verification actually run
See the delivery message for results.

## Not verified / outstanding
- Real phone dialler, real WhatsApp, real seller notification delivery, real Render/Vercel deployment alignment, and production smoke tests: not possible from this sandbox.
- Dealer staff cross-dealer isolation and chat participant isolation rely on existing tests; no new isolation tests were added beyond those in `backend/tests`.
- Showroom page does not know the viewer, so a signed-in buyer's call from a showroom is linked to the lead only when telemetry consent allows the request.
- WhatsApp activation requires approval to apply the pending migration and sellers verifying their phone.
