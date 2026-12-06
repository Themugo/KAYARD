# KAYARD D2 — Financial test results (disposable database only)

Generated 2026-12-06. Environment: PostgreSQL 16.15 disposable cluster, database `rehearsal_e` (clone of `rehearsal_d`, chain ≤20260922) with the **hosted** bodies of the money functions installed (`rehearsal/scripts/install_hosted.py`), hosted ledger accounts only (1000, 4000, 5000, 5100; types asset/revenue/expense/liability — confirmed identical on hosted). Synthetic fixtures only (`@example.invalid` users). Script: `tests/d2_financial_tests.sql`; raw results: `tests/d2_results_final.txt`; rebuild: `rehearsal/scripts/run_d2.sh`.

**Reading the outcomes:** PASS = the observed behaviour is the safe/expected one. FAIL = a defect or missing control in the *hosted* function body (it is the finding, not a test error). NOT RUN / BLOCKED = not executed, no claim made. **This document does not certify financial integrity.**

Note on test hygiene: three test-fixture defects were found and fixed during the run (missing custodian account fixture, zero-commission fixtures hiding the commission path, a forced-failure test that never reached the missing account). Run 1 results were discarded and replaced by the corrected run; both raw outputs are kept in `tests/`.

## 1. Executed scenarios

| # | Scenario | Outcome | Evidence |
|---|---|---|---|
| 1 | E1a escrow funding verify (pending->funded) | **FAIL** | column "updated_at" of relation "escrows" does not exist |
| 2 | E1b funding posts ledger entry | **FAIL** | ledger entries for funding=0 (hosted body posts none; local latest posts 1200->2000) |
| 3 | E1c replay funding verify is rejected without duplicate effect | **PASS** | column "updated_at" of relation "escrows" does not exist (vacuous: rejected only because of defect D2-NEW-1; see E1g/E1h for the real behaviour) |
| 4 | E1d funding verify by non-admin actor rejected | **PASS** | column "updated_at" of relation "escrows" does not exist (vacuous: rejected only because of defect D2-NEW-1; see E1g/E1h for the real behaviour) |
| 5 | E1e funding verify with updated_at column added (scratch workaround only) | **PASS** | {"id": "d81e5d7c-b874-4555-a0c8-06027ab74677", "carId": "dbc15c86-d064-46d7-ba25-1a1e892d06aa", "status": "funded", "buyerId": "9641d44b-160 |
| 6 | E1f funding verify (workaround) posts ledger entry | **FAIL** | ledger entries=0; hosted ledger has no account 1200/2000 to receive one |
| 7 | E1g replay after funded rejected | **PASS** | Only pending escrows can be funded |
| 8 | E1h funding verify by non-admin actor rejected | **FAIL** | buyer-role actor funded escrow: no role check in body |
| 9 | E1i duplicate funding reference across escrows rejected | **FAIL** | same reference accepted on second escrow |
| 10 | E2a escrow release (system, window open) | **PASS** | {"id": "5f705a15-71eb-47dd-bcd1-1b2b7435764e", "status": "released", "commission": 51, "idempotent": false, "refundStatus": null, "sellerAmo |
| 11 | E2b release posts ledger entries | **FAIL** | ledger entries=0 (hosted body posts none) |
| 12 | E2c commission rounding (1010 @5%) | **FAIL** | commission=51 (rounded to whole currency unit; 2dp elsewhere) |
| 13 | E2d duplicate release same key is idempotent | **PASS** | {"id": "5f705a15-71eb-47dd-bcd1-1b2b7435764e", "status": "released", "idempotent": true} |
| 14 | E2e second release different key rejected | **PASS** | Transition from released to released is not allowed |
| 15 | E2f early auto-release rejected | **PASS** | Auto-release window has not yet opened |
| 16 | E2g buyer cannot release funds | **PASS** | Role buyer is not authorized for transition funded -> released |
| 17 | E2h buyer role with wrong identity rejected | **PASS** | Only the escrow buyer can perform this action |
| 18 | E2i refund transition creates exactly one pending refund | **PASS** | refund rows=1 |
| 19 | E2j refund transition posts ledger entry | **FAIL** | ledger entries=0 (hosted body posts none) |
| 20 | E3a non-officer cannot resolve dispute | **PASS** | Only an authorized dispute officer can resolve an escrow dispute |
| 21 | E3b full refund resolves, one refund row, one ledger posting | **PASS** | {"id": "107fe063-fdee-42dc-86a6-51649f4a26fe", "event": {"id": "24da603b-998c-410a-a6ac-15ddc910dfec", "amount": 1000, "currency": "KES", "m |
| 22 | E3c duplicate resolve same key idempotent, no duplicate posting | **PASS** | {"id": "107fe063-fdee-42dc-86a6-51649f4a26fe", "status": "refunded", "idempotent": true, "resolution": {"amount": 1000, "reason": "syn", "de |
| 23 | E3d duplicate resolve different key rejected | **PASS** | Escrow is not in disputed state |
| 24 | E3e release_funds posts seller+commission, balanced split | **PASS** | {"id": "234ebc82-d427-4a86-bfe9-5804779b8906", "event": {"id": "c4beb0b0-7d21-4ada-a1eb-2affeea38f4f", "amount": 1000, "currency": "KES", "m |
| 25 | E3f partial refund: buyer 300 / seller 700 posted; no refund row created | **FAIL** | {"id": "389e1c89-3296-4f4d-a1a2-bc1a18bac7c8", "event": {"id": "3eae8aa3-d34f-4531-b80e-c4683a06affe", "amount": 1000, "currency": "KES", "m |
| 26 | E3g split settlement 600/300/100 balances | **PASS** | ok |
| 27 | E3h unbalanced split rejected | **PASS** | Invalid split settlement |
| 28 | E3i forced failure (missing account 4000) leaves no partial commit | **PASS** | Credit ledger account not found: 4000 |
| 29 | E3j accounts restored after forced failure test | **PASS** | 5100,5000,1000,4000 |
| 30 | E4a pending->paid directly (skip processing) | **PASS** | Only processing payouts can be marked paid |
| 31 | E4b payout paid posts exactly one ledger entry | **PASS** | {"ledger": {"id": "b535c0d7-2d83-432f-9f51-5865d9fdfb6d", "amount": 950.00, "source": "dealer_payout", "status": "completed", "entries": [{" |
| 32 | E4c duplicate paid callback no duplicate posting | **PASS** | {"payout": {"id": "d29126ce-7711-4181-a198-2926f9e6d111", "phone": null, "amount": 950.00, "dealer": "a8aa4d9e-f426-43e4-8501-6ddb12f9b99c", |
| 33 | E4d late failed callback after paid rejected | **PASS** | Paid payout cannot transition to failed |
| 34 | E4e failed payout posts no ledger entry | **PASS** |  |
| 35 | E4f failed->paid retry without processing rejected | **PASS** | Only processing payouts can be marked paid |
| 36 | E4g payout state change requires authorization in body | **FAIL** | mark_dealer_payout_atomic has no actor parameter or role check; protection relies solely on EXECUTE grants |
| 37 | E5a ledger balanced (type-aware accounting equation) | **PASS** | 1000=-4650.00,4000=150.00,5000=4800.00,5100=0 (type-aware: assets+expenses = liabilities+equity+revenue) |
| 38 | E5b no duplicate postings per external_reference+source | **PASS** | entries=9 |
| 39 | E5c ledger entries append-only (UPDATE rejected) | **NOT RUN** | trigger absent in disposable ≤0922 clone; checked on hosted by catalogue only |
| 40 | E6a resolve_dispute with non-existent actor id rejected by role gate | **FAIL** | role gate did not fire (NULL role); stopped only by ledger_entries.user_id FK |
| 41 | E6b transition_escrow role=buyer with NULL actor rejected | **FAIL** | escrow advanced funded->vehicle_confirmed with no identity |
| 42 | E6c transition_escrow role=buyer with unrelated actor id rejected | **PASS** | Only the escrow buyer can perform this action |
| 43 | E7a concurrency: 4 parallel resolve_dispute (different keys) on one escrow | **PASS** | 1 success, 3 rejected (not in disputed state); 1 refund row; 1 ledger posting |
| 44 | E7b concurrency: 4 parallel mark payout paid on one payout | **PASS** | all 4 returned paid; exactly 1 ledger posting |

Totals: PASS 31, FAIL 12, NOT RUN 1, BLOCKED 0 in this table (blocked scenarios are listed in §2).

## 2. Required scenarios not executed (status NOT RUN or BLOCKED)

| Scenario | Status | Reason |
|---|---|---|
| Auction bids / competing bids / winner settlement on hosted place_bid + settle_bid_payment | NOT RUN | place_bid hosted body installable but the auction fixtures (auction_setups, bids, payments flows) were not built in D2; settle_bid_payment hosted credits account 1100 which hosted lacks (static finding) |
| settle_purchase_payment (duplicate/out-of-order callbacks, unavailable vehicle, unverified seller) | BLOCKED | needs `purchase_outcomes` (absent in the ≤0922 clone); hosted body did not compile there |
| Subscription charge / renew / cancel | BLOCKED | hosted subscription functions have no service_role EXECUTE (Gate 1b) and bodies were not preserved in D2 |
| Inspection payment (process_inspection_payment) | NOT RUN | full inspection fixture chain not built |
| Inspection refund / settlement generation / settlement paid | NOT RUN | bodies of the 5 diverging functions were not extracted in D2 (see closeout) |
| Payout authorization (who may mark a payout) | PARTIAL | E4g records absence of an in-body check; ACL is the only control |
| Delayed / out-of-order callbacks beyond payout and dispute paths | NOT RUN | no callback fixtures for M-Pesa payments |
| Forced mid-function failures other than missing ledger account | NOT RUN | only E3i executed |
| Recovery / retry after partial failure | PARTIAL | E3i shows full rollback of the transaction; no multi-step retry harness |
| Concurrency on escrow release vs dispute; double funding | NOT RUN | only dispute-resolve and payout-paid races executed |
| Ledger append-only enforcement | NOT RUN | trigger exists on hosted (catalogue) but not in the ≤0922 clone |
| Reconciliation against hosted data | NOT RUN | hosted has 0 ledger entries and 0 escrows (read-only counts), so there is nothing to reconcile |

## 3. What the executed tests do establish
* Idempotency: duplicate release with the same key, duplicate dispute resolution with the same key, duplicate paid callbacks create no second effect (E2d, E3c, E4c, E7a, E7b).
* Atomicity: a missing ledger account raised inside `resolve_dispute` and the escrow stayed `disputed` with no partial ledger entry (E3i).
* Ledger arithmetic: type-aware accounting equation holds after all posting scenarios (E5a); no duplicate (external_reference, source) rows (E5b). *Correction to earlier text: account balances use normal-balance signs (assets/expenses +debit, liabilities/revenue +credit), so the raw signed sum of balances is not zero by design; the check is type-aware.*
* Authorization: dispute resolution rejects a real non-officer (E3a); escrow transitions reject wrong roles and wrong buyer identity (E2g, E2h, E6c).

## 4. Defects evidenced (all in hosted bodies; none fixed)
| ID | Defect | Test |
|---|---|---|
| D2-NEW-1 | verify_escrow_funding references nonexistent `escrows.updated_at` → always fails | E1a |
| D2-NEW-2 | verify_escrow_funding: no actor role check; duplicate funding reference accepted; no ledger entry | E1h, E1i, E1f |
| D2-NEW-3 | transition_escrow release/refund post no ledger entries; whole-unit commission rounding | E2b, E2j, E2c |
| D2-NEW-4 | transition_escrow identity check bypassed when `p_actor_id` is NULL | E6b |
| D2-NEW-5 | resolve_dispute role gate passes for a non-existent actor id (only an FK stops it) | E6a |
| D2-NEW-6 | resolve_dispute partial_refund posts buyer share but creates no refund row | E3f |
| D2-NEW-7 | mark_dealer_payout has no in-body authorization (ACL only) | E4g |
| D2-NEW-8 (static) | hosted settle_bid_payment credits ledger account 1100, absent on hosted → would raise | source + E3i primitive behaviour; function itself NOT RUN |

Severity ordering for owner attention: D2-NEW-1/2/3 (financial integrity), D2-NEW-4/5 (authorization depth), D2-NEW-6/8 (functional), D2-NEW-7 (design).
