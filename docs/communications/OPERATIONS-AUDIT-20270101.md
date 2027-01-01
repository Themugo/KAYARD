# Buyer-to-seller communication: operations audit (2027-01-01)

Base: `origin/main` f3126f65a (#399), identical to KAYARD-main_7.zip. No design, card, photo, hero, dashboard or navigation change.

## Root causes (what was verified, and how)

| # | Defect | Evidence | Status |
|---|--------|----------|--------|
| 1 | Call seller never showed the number; desktop `tel:` link does nothing without a handler | `ContactSellerSheet` rendered only a "Call seller" anchor | Fixed: number shown, Copy action, status message |
| 2 | Call/WhatsApp intents were anonymous events only, never linked to the seller's lead | `recordListingInterest` wrote `events` rows with `user_id: null` only | Fixed for signed-in buyers (see below) |
| 3 | Signed-in explicit enquiry was dropped when the visitor had analytics off (DNT/GPC) | `recordListingInterest` returned early on `trackingAllowed()` | Fixed: explicit signed-in call/WhatsApp bypasses the telemetry gate; anonymous still honours it |
| 4 | Call, WhatsApp and Chat could create parallel leads for one buyer, seller and vehicle | Lead business key includes `source` | Fixed: one open lead is reused; chat adopts an existing phone/WhatsApp lead |
| 5 | WhatsApp could never appear on hosted data | Read-only hosted check: `cars.public_whatsapp_number` absent; 0 of 12 available listings had a verified seller phone | Fixed by design change: WhatsApp now uses the seller's registered number by default. No opt-in column, no verified-phone requirement, no migration. If the number is not on WhatsApp (e.g. a feature phone), WhatsApp itself ends the flow and the sheet says Call or Chat instead |
| 6 | Chat start, listing/recipient validation, idempotent thread, lead from chat, favourite to chat prompt, auth return | Code trace + existing tests + browser audit | No defect found |

Hosted state (read-only, aggregates only): 12 available listings, all with an approved seller and a phone; `leads` 0 rows, `chats` 1, `messages` 0; RLS on `leads` enabled; RPCs `kayard_create_lead_atomic` and `kayard_transition_lead_atomic` present. Nothing was written.

## Changes
- `backend/services/leadService.js`: `findOpenLeadForListing`, `recordBuyerContactIntent` (idempotent per client event id, records intent, never a completed call), chat adopts an existing `phone`/`whatsapp` lead.
- `backend/services/listingCommunication.service.js`, `backend/routes/carRoutes.js`: `/interest` accepts optional auth; a signed-in buyer's call/WhatsApp intent for an eligible, available listing that is not their own updates or creates the lead. Lead failure never blocks the call. Guests stay anonymous.
- `src/features/VehicleMarketplace/components/ContactSellerSheet.tsx`, `src/services/listingInterestApi.ts`: visible number, copy action, explicit-enquiry flag, honest unavailable messages.
- WhatsApp opt-in removed: `contactOptions` returns the registered number for both channels; `PUT /api/cars/:id/public-whatsapp`, its client, the owner toggle, and the unapplied migration `20261231190000_listing_whatsapp_public_opt_in.sql` are deleted. Nothing was ever applied to hosted.
- No database migration is added by this change (`leads.source` and `lead_activities.type` are unconstrained text).

## Verification actually run
See the delivery message for results.

## Not verified / outstanding
- Real phone dialler, real WhatsApp, real seller notification delivery, real Render/Vercel deployment alignment, and production smoke tests: not possible from this sandbox.
- Dealer staff cross-dealer isolation and chat participant isolation rely on existing tests; no new isolation tests were added beyond those in `backend/tests`.
- Showroom page does not know the viewer, so a signed-in buyer's call from a showroom is linked to the lead only when telemetry consent allows the request.
- KAYARD cannot tell whether a registered number has WhatsApp; that is discovered only when WhatsApp opens.

## Certification addendum (concurrent enquiries, lead persistence)

**Code.** `resolveEnquiryLead` (backend/services/leadService.js) is now the single path for chat, call and WhatsApp enquiries:
reuse an existing open enquiry lead (a call/WhatsApp lead becomes the chat lead when chat starts); otherwise create through
`kayard_create_lead_atomic`; if concurrent creators each inserted, the oldest lead wins and each loser archives only the duplicate it
just created (no deletion, timeline event `duplicate_merged`). Auction/escrow leads are never treated as enquiries. `sendMessage`
calls the same path, so a message no longer risks creating another lead per message on the current hosted function.

**Real-database rehearsal (disposable local PostgreSQL 16, not hosted).** 12 parallel identical calls:
| Function | created=true | rows |
|---|---|---|
| hosted-equivalent OLD body (non-unique index) | 12 | 12 |
| after `runbooks/LEADS_V2_CANDIDATE_create_lead_find_before_insert.sql` | 1 | 1 |

**Finding - do not apply the wrong file.** Hosted has only `kayard_*` functions. `supabase/migrations/20261123210000_lead_create_find_before_insert.sql`
defines `kayad_create_lead_atomic` (old spelling): applied to hosted it would add an unused function and fix nothing. The V2 runbook
targets `kayard_create_lead_atomic` and is the one that was verified. (`listingPathReadiness.test.js` fails on clean main for the same
kayad/kayard reason; unrelated to this change.)

**Limits.** The V2 key includes `source`, so it does not merge call vs chat enquiries; the application-level convergence above does.
In a race the seller may receive two "New enquiry" notifications (notification fires on creation). Call/WhatsApp are recorded as
intent only; nothing claims a call or WhatsApp message was delivered. Not verified: real dialler/WhatsApp, live notification delivery,
hosted database behaviour after any migration, GitHub CI, full backend suite in one run.

**Needs explicit approval (nothing applied):** hosted application of LEADS_V2 (kayard_ runbook), optional LEADS_V1 unique index.
