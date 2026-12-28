# Live room, bidder and settlement continuation
Parent: PR #345, 36e60d812672e8d3f313456e77d4a04f7c99ceb0. No production writes.

## Contract audit
- Auction detail and room: canonical public REST, server clock, published registration window, verified gate and actual configured bid increment (backend/services/auctionRoom.service.js).
- Registration: authenticated GET, explicit version acceptance, eligibility recheck, commitment initiation and manual proof; no client-side payment confirmation.
- Bid: backend/controllers/bidController.js validates minimum increment, bidder status, financial policy, atomic placement; per-bid and commitment-only modes differ.
- Settlement: backend/routes/auctionSettlementRoutes.js returns the database adapter's camel-case outcome and permits only winner/organizer/admin to read it. A 404 means outcome not available; a specific 403 means the outcome exists but viewer is not a party. Neither generic failure nor unfinished close establishes loss. Winner-only payment, certificate and handover. Direct dealer collection and escrow must not create a platform payment.
- Refund: backend/routes/auctionMoneyRoutes.js delegates eligibility and custody to server; no promised refund before the server confirms eligibility.
- Fulfilment: winner reads server steps; direct dealer contact is exposed by server only after payment; private seller coordination stays with KAYARD. Existing organizer/admin fulfilment routes remain unchanged.

## Defects
Camel-case winner fields were read as snake-case only; a failed/late outcome could show loser/refund actions; ended outcome was fetched once if missing; payment actions did not fully guard duplicate submission and certificate modal exposed settlement action irrespective of current status. Registration failures looked like no registration. Fixed-width inline room grid could overflow mobile. Generic 409 refund response was misclassified as wallet custody. Handover errors silently disappeared. No database, RLS, payment provider or settlement rule changes are intended.

## Implementation
- Account/lot-scoped room state and non-coalesced identity-sensitive outcome, certificate and dealer payment instruction reads.
- Confirmed camel-case outcome contract, retry/poll before outcome exists, generic authorization failures do not establish loss. Private outcome remains protected.
- Outcome GET now returns a winner-only, non-sensitive Boolean indicating an actual pending platform winner payment, because the unpaid outcome itself is initialized as `paymentStatus: pending`. No payment details or provider calls are returned.
- Existing settlement and direct-dealer payment routes, manual deposit/proof flow and winner-only handover are retained. In-flight submission guards and explicit retry states added; no new money movement or fulfilment transitions.
- Responsive layout, legible actions, published room terms, explicit payment status, optional dark theme, existing vehicle media and real API amounts; no fabricated payment or market data.

## Certification status
- Local frontend regression (before final CSS and settlement-mode guard): 279 files, 2444 passed, 1 skipped. Subsequent focused suite: 5 files, 35 passed. Typecheck/lint and production build passed (existing chunk-size warning).
- Local backend auction/payment/freeze regression: 18 suites, 188 tests passed. New outcome intent projection: 3 tests passed.
- Browser: actual built app with isolated HTTP fixtures at desktop, tablet, mobile, 320px and dark preference; registration, bid request, verified winner payment request, paid handover, no page errors or horizontal page overflow in passing scenarios. Not real M-Pesa, bank, escrow, or hosted DB proof. Browser socket remains disconnected in fixtures. No production data, secrets or external payment requests.
- Parent #345 official CI 52060626264 failed Backend Quality Checks job 160972575336 at `backend/tests/regression/visitorAnalytics.test.js:252`: expected false, received true for immediate refresh. The production analytics implementation uses fixed two-second time buckets, so boundary timing is a plausible cause; correct and test the actual rolling deduplication separately. Quality, Bundle, Security Audit, Public HTML and CodeQL on parent passed; DB Journeys pending at inspection. Do not waive this gate.
- Remaining: exact successor remote CI, DB Journeys including browser and invalid requests, independent real isolated provider lifecycle (commitment and per-bid payment callbacks, escrow funding, dealer proof review, refund, winner default/reaward, collection and ownership transfer), hosted migration/runtime reconciliation and exact-head approval. No merge/deploy/hosted change. Existing organizer/admin functionality is preserved, not end-to-end newly certified.
