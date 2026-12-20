# 10 — Auction commitment, refund and fee certification

**Environment:** disposable PostgreSQL 16 built from the full 221-migration chain, loopback PostgREST + backend, Brevo stub. **This is NOT the hosted schema** — hosted lacks `auction_registrations`, `auction_security_holds`, `auction_platform_fees` and the refund/settlement RPCs (see 08). Everything below is therefore **VERIFIED on the disposable DB only** and **NOT VERIFIED on a rehearsed hosted copy (BLOCKED)**.

## Commitment (journeys 38, 39; `backend/tests/auction` 73 tests)
PASS: commitment callback via the real callback handler (simulated provider payload) creates a paid hold; confirmation e-mail to the payer only, once; in-app notice; room payload states amount/refundable/who collects, never the dealer account; winner's applied hold excluded from refunds; KAYARD-held vs dealer-held handled differently.
NOT RUN: real Daraja commitment payment (BLOCKED), commitment amount versus platform policy change mid-auction, eligibility edge cases beyond the existing unit tests.

## Refund (journey 38: 17 REFUND/DESK checks)
PASS: loser requests (idempotent, dealer notified once); dealer desk shows bidder alias not real name; KAYARD-held money refused on the dealer desk (409, wallet path); other dealer cannot see or mark; personal account cannot open desk; method/reference validation (422); recording is idempotent; totals move owed → refunded; bidder notified; failed provider e-mail does not block the request (journey 39).
NOT RUN: refund to wallet RPC (`kayard_auction_refund_to_wallet_atomic`) end to end; partial refunds; reversal; real money (never).

## Fee (journey 38: 15 FEE checks)
PASS: default success fee OFF until owner sets a rate; admin sets 3% (min 5,000, max 150,000); 25% refused; sale accrues exactly KES 75,000 on 2,500,000; accrual idempotent (one fee per outcome); defaulted sale voids; re-award re-opens at the new price (2,000,000 → 60,000); no sale → no fee; dealer statement / admin desk / other dealer isolation; paid fee cannot be altered (409); dealer told once. **Rates are owner configuration; none invented** — the 3% above is test data.
Decimal safety: amounts are whole KES (bigint) by repository rule; percentages applied with rounding in `computeSuccessFee` (unit-tested).

## Lifecycle (prompt §9.4)
Covered by existing journeys/tests: setup + publish immutability, registration, commitment, live start e-mail to registrants, bidding and proxy bids with outbid notices (journey 39 OUTBID), close with winner determination and outcome notices, fee accrual, refund, dealer/winner notifications, anti-shill insider rule (journey 39 INSIDER). Not exercised as one continuous scripted journey: vehicle eligibility → publication → live bidding through the browser UI; settlement via real Daraja; escrow settlement after auction win with provider.

**Verdict: PASS on disposable DB; hosted readiness BLOCKED until migrations G3/G4 are rehearsed and applied.**
