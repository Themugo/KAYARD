# KAYARD D2 — Line-by-line review of the ten "newer money" functions

Generated 2026-12-06 (Nairobi). Read-only against hosted `ubvgixwhfybbyjuvxboj`; all execution on disposable PostgreSQL 16.15 (`rehearsal_e`).
**Status: REVIEW COMPLETE for the ten functions as scoped in D1 §3. No replacement migration has been written. Nothing was deployed.**

## 0. Scope, method and honesty notes
* The "ten" are the ten functions listed in D1 §3 (hosted bodies that differ materially from the local migration source). **Three of the ten are not money functions** — `kayad_find_nearby_inspection_providers` (read-only), `kayad_register_identity_atomic` (identity), `kayad_create_dealer_listing_atomic` (listing entitlement, not a payment). They were reviewed anyway so the set matches D1. The seven genuinely money-touching ones are: settle_purchase_payment, verify_escrow_funding, transition_escrow, resolve_dispute, mark_dealer_payout, process_inspection_payment, place_bid.
* Hosted bodies were transcribed from hosted `pg_proc.prosrc` into `hosted-function-preservation/<name>.body.sql` and **each file's exact-bytes MD5 equals hosted `md5(prosrc)`** (see `MD5SUMS.txt`, manifest column `exact_body_preserved_in_repo`).
* "Local ≤0922" = `rehearsal_d`; "local latest" = `rehearsal_a` (full chain). `find_nearby` and `register_identity` do not exist in the ≤0922 baseline. Unified diffs of hosted vs both baselines are in `/home/claude/d2/diffs` (not committed; regenerate with the scripts in `rehearsal/`).
* Each function was executed in the disposable DB with the **hosted body installed** (except settle_purchase_payment, see 3.1; find_nearby and register_identity were not installed because ≤0922 lacks their dependencies). Hosted ledger accounts (1000/4000/5000/5100) were used. Results: `KAYARD-D2-FINANCIAL-TEST-RESULTS.md`.
* Review depth: the five functions with the largest ledger/authorization surface (verify_escrow_funding, transition_escrow, resolve_dispute, mark_dealer_payout, settle_purchase_payment) were read line by line against both baselines. place_bid, process_inspection_payment and create_dealer_listing were read line by line against hosted and compared to local latest by diff plus targeted reading of the local body's key sections (the full local body of each was not re-read end to end). Where that limits a claim it is stated.

## 1. Cross-cutting findings (apply to several functions)
| # | Finding | Evidence | Severity |
|---|---|---|---|
| X1 | **No caller-identity check inside most bodies.** Functions take `p_actor_id`/`p_user_id` as a parameter and trust it. Protection depends entirely on EXECUTE being limited to `service_role` (hosted ACL `{postgres=X,service_role=X}` for all ten — confirmed). | manifest ACL column; E1h, E4g | Medium (mitigated by ACL; any service_role compromise = full financial control) |
| X2 | `search_path` is `public` **without `pg_temp`** for settle_purchase_payment, mark_dealer_payout, register_identity (hosted). Others use `public, pg_temp`. A SECURITY DEFINER function without `pg_temp` last lets a role that can create temp objects shadow unqualified relations. Exploit requires CREATE TEMP privilege + a caller who can reach the function; EXECUTE is service_role-only, so exposure is low. | manifest search_path column | Low–Medium |
| X3 | Hosted money functions reference `kayad_post_ledger_entry_atomic` (idempotent on `(external_reference, source)`), but **three hosted functions that change money state post no ledger entry at all**: verify_escrow_funding, transition_escrow (release and refund), and (via local) the funding path. Local latest posts them to accounts 1200/2000/2100/5000/4000 which do not exist on hosted. | E1b/E1f, E2b, E2j | **High (financial integrity)** |
| X4 | Commission rounding is inconsistent: transition_escrow and settle_purchase_payment use `ROUND(x*rate)` (whole KES); resolve_dispute uses `ROUND(x,2)`. | E2c | Medium |
| X5 | Hosted ledger has 4 accounts, local functions expect up to 15; hosted `settle_bid_payment_atomic` (not one of the ten) credits account 1100 which **does not exist on hosted** (static finding from hosted source + proven primitive behaviour: missing account raises, E3i). | see Ledger doc | **High (functional)** |

## 2. NEW DEFECT found in the hosted catalogue
**D2-NEW-1 — `kayad_verify_escrow_funding_atomic` cannot succeed on hosted.** Its UPDATE sets `escrows.updated_at`, but hosted `escrows` has only `"updatedAt"` (information_schema query on hosted: columns matching `%updated%` = `updatedAt`). Reproduced in the disposable DB (E1a: `column "updated_at" of relation "escrows" does not exist`). Every bank-transfer escrow funding verification on hosted would raise and roll back. Hosted holds 0 escrows and 0 ledger entries today, so no data impact yet. Not fixed (no production change authorised).

## 3. Per-function review
Legend for the 8 required items: (1) hosted behaviour, (2) local behaviour, (3) material differences, (4) security implications, (5) financial implications, (6) recommended canonical implementation, (7) required tests, (8) update migration source vs preserve as hosted-only.

### 3.1 `kayad_settle_purchase_payment_atomic(p_payment_id uuid, p_receipt text) → jsonb` — hosted: SECDEF, owner postgres, search_path `public`
1. Locks payment then car FOR UPDATE; requires type `purchase`; seller = car.dealer_id; mode escrow/direct from `cars.escrow_enabled`; seller verification via dealers/dealer_verifications; if car not available or seller unverified → marks payment success, inserts one pending refund (guarded by NOT EXISTS) and a `refund_pending` purchase outcome; idempotent by `purchase_outcomes.payment_id`; direct mode marks car sold; escrow mode creates a funded escrow (3-day auto-release) and outcome. Commission `ROUND(amount*rate)`.
2. Local latest: identical except the mode decision, which is frozen from `payments.metadata.escrowEligible` (platform switch AND seller capability AND vehicle flag) with fallback to the vehicle flag. Local ≤0922: older, 79 diff lines (table `purchase_outcomes` did not exist; hosted function could not be installed in `rehearsal_d`).
3. Difference = 1 statement (mode decision). Highest similarity of the ten (D1: 0.98).
4. Same X1/X2. No ledger posting here (money state recorded in payments/escrows only).
5. Hosted can disagree with what the buyer saw: if the vehicle flag changed after payment initiation, escrow vs direct is decided at settlement time. Commission whole-KES rounding.
6. Canonical = local latest (frozen decision) + `pg_temp` in search_path.
7. Tests: duplicate callback; unavailable vehicle; unverified seller; escrow flag flipped between initiation and settlement; concurrent duplicate callbacks. **NOT RUN here** (BLOCKED: needs `purchase_outcomes` table; only present in the full-chain DB; hosted-body run in `rehearsal_a` not performed this stage).
8. **Update migration source** after owner-approved equivalence review (local is a strict superset). Preserved copy exists.

### 3.2 `kayad_verify_escrow_funding_atomic(p_escrow_id, p_actor_id, p_reference) → jsonb` — SECDEF, `public, pg_temp`
1. Locks escrow; requires `pending` and an active custodian account; computes auto-release from `platform_config.escrow_rules.releaseDays` (default 3); sets escrow funded, payment success. **No ledger posting, no actor role check, no funding-reference uniqueness check, no amount check against payment.** Idempotency only by state (replay raises "Only pending escrows can be funded").
2. Local latest: adds amount>0, auto-binds an unbound escrow to the primary active custodian account, requires reference, **rejects a reference already used by another escrow**, compares payment amount to escrow amount (2dp), **posts ledger 1200→2000 (`escrow-funding:<id>`)**.
3. Hosted lacks all of those controls (D1 similarity 0.30).
4. **Security:** any `p_actor_id` (even a plain buyer) can fund (E1h FAIL); the same funding reference can fund two escrows (E1i FAIL) → a single bank deposit can fund unlimited escrows.
5. **Financial:** funded escrow with no ledger entry → ledger understates held funds (E1f FAIL); payment/escrow amount mismatch undetected. Plus D2-NEW-1 (function cannot currently run).
6. Canonical = local latest, **but** it posts to 1200/2000 which hosted lacks (see Ledger doc) → equivalence plan must decide accounts first.
7. Tests: E1a–E1i (RUN; results in test doc); amount mismatch; unbound custodian; duplicate reference; concurrent double funding (NOT RUN).
8. **Update migration source** (local is better) but only via an owner-authorised plan; until then the hosted function is broken.

### 3.3 `kayad_transition_escrow_atomic(...) → jsonb` — SECDEF, `public, pg_temp`
1. Locks escrow FOR UPDATE; idempotent by `lastActionKey`; terminal refunded/closed; allowed-transition matrix plus a role matrix (system/buyer/seller/admin/superadmin); buyer/seller identity match when `p_actor_id` provided (**if `p_actor_id` is NULL the identity check is skipped**); auto-release window enforced for funded/vehicle_confirmed→released; release: commission `ROUND(amount*rate)`, marks car sold, payment released; refund: payment must equal escrow amount, no completed refund, inserts one pending refund, car un-sold. **No ledger posting.**
2. Local latest: same state machine; commission `ROUND(…,2)` with balance check; **posts ledger** `escrow-release` (2000→5000), `escrow-commission` (2000→4000), `escrow-refund` (2000→2100); uses payments row lock with null-safe handling; no `timeline` update; no `undefined_column` handler.
3. Differences: ledger posting; rounding; hosted adds a `timeline` merge and a `BEGIN…EXCEPTION undefined_column` fallback for platform_config.
4. Security: role matrix is enforced from a caller-supplied `p_role`; identity check can be bypassed with `p_actor_id = NULL` + role buyer/seller (mismatched non-null id: PASS E2h; **NULL actor with role=buyer: CONFIRMED BYPASS, E6b** — the escrow advanced funded→vehicle_confirmed with no identity).
5. Financial: release/refund change money state without ledger rows (E2b, E2j FAIL) → ledger and escrow table diverge; whole-unit commission (E2c).
6. Canonical = local latest, with accounts reconciled and NULL-actor behaviour decided explicitly.
7. Tests RUN: E2a–E2j (idempotency, duplicate key, wrong role, wrong identity, early release, refund row count). NOT RUN: concurrent release vs dispute. RUN: E6b NULL-actor bypass (FAIL = defect confirmed), E6c unrelated actor id rejected (PASS).
8. **Update migration source**, after owner plan; preserve hosted copy.

### 3.4 `kayad_resolve_dispute_atomic(...) → jsonb` — SECDEF, `public, pg_temp`
1. Locks escrow; idempotent via `disputeLastActionKey`; **checks actor role in `users` (admin/superadmin/escrow_officer)** — the only one of the group that authorises inside the body; decisions full_refund / partial_refund / release_funds / dismissed / split_settlement with arithmetic validation; posts ledger entries **debit 5000 → credit 1000** for refunds and seller/buyer settlement, **1000→4000** for commission; hard-codes `'KES'`; writes refund row only for full_refund; updates escrow & payment; records financial workflow event.
2. Local latest: requires actor non-null, posts via **2000 (escrow payable) → 2100/5000/4000**, creates a pending refund row for the buyer share in every refund case, appends to history. Local ≤0922 differs further (78 diff lines).
3. Difference is conceptual: hosted moves money *between clearing and cash accounts*, local between *escrow payable and refund payable/clearing*. They are **not interchangeable ledger models**.
4. Security: GOOD relative to the group (role gate, idempotency, row lock). Authorisation depends on `users.role`; `p_actor_id` NULL → no role found → NOT IN (…) is NULL → condition NULL → **the IF does not fire**: `SELECT role INTO v_actor_role … IF v_actor_role NOT IN (…)` with NULL role yields NULL, so a non-existent actor id passes the check. **CONFIRMED by test E6a:** with a non-existent actor id the role gate does not fire (NULL role); the call was stopped only incidentally by the `ledger_entries.user_id` foreign key and rolled back. A decision path that posts no ledger entry would not have been stopped by that FK.
5. Financial: **E3f (FAIL)** partial refund posts a buyer-share ledger entry but creates **no refunds row**, so the buyer is never paid by the refund pipeline. Tested OK: E3b/E3c full refund, idempotency, one posting; E3e/E3g release & split balance; E3h unbalanced rejected; E3i forced failure rolls back fully; concurrency: 4 parallel calls → 1 success, 3 rejected, 1 refund row, 1 ledger posting.
6. Canonical = hosted authorisation pattern (role check in body) + local refund-row behaviour + accounts reconciled; requires owner decision on the ledger model.
7. Tests: RUN E3a–E3j + concurrency. RUN: E6a non-existent actor (defect confirmed). NOT RUN: dispute on an escrow with no payment.
8. **Neither is clearly canonical → preserve as hosted-only until the owner chooses the ledger model.**

### 3.5 `kayad_mark_dealer_payout_atomic(p_payout, p_status, p_conversation_id, p_transaction_id, p_failure_reason) → jsonb` — SECDEF, search_path `public` (no pg_temp)
1. Locks payout; strict state machine (pending→processing→paid; failed/cancelled from pending/processing; paid terminal; paid replay idempotent); posts ledger `dealer-payout:<id>` (5000→1000) only on `paid`; returns payout + ledger.
2. Local latest: simpler (no ledger posting in function; `initiated_at`/`completed_at` bookkeeping; allows retry from failed/cancelled to processing). Local ≤0922: 9 lines.
3. Hosted posts the ledger entry atomically with the status change (better); local leaves posting elsewhere.
4. Security: no actor, no role check (E4g FAIL, by design — relies on ACL). search_path lacks `pg_temp` (X2).
5. Financial: tests E4a–E4f PASS (no direct pending→paid, one posting, duplicate paid callback idempotent, late failed after paid rejected, failed posts nothing, retry without processing rejected); 4 concurrent paid callbacks → one posting.
6. Canonical = hosted behaviour (ledger atomic with state) + add `pg_temp`; confirm retry-from-failed policy with product owner.
7. Tests RUN as above. NOT RUN: payout amount vs escrow amount consistency, payout for unreleased escrow (function does not check escrow state).
8. **Preserve hosted; update local source to match** (local is the weaker version).

### 3.6 `kayad_process_inspection_payment_atomic(p_booking_id, p_payment_method, p_payment_reference, p_user_id) → jsonb` — SECDEF, `public, pg_temp`
1. Requires reference; locks booking; idempotent for same reference when fully paid, rejects a different reference; rejects a reference already used by an `inspection_payment` transaction; requires verified/active provider; `gross = greatest(total_price, 2500)` (a price floor that silently raises small prices); commission from provider rate; posts 1000→5100 (provider) and 1000→4000 (commission) if platform-collect else records workflow event; inserts payment and commission transactions.
2. Local latest has the same skeleton (132 lines vs hosted 33 normalised lines; similarity 0.13 by statement) with the same 2500 floor, and additional bookkeeping; accounts used are the same set 1000/4000/5100 — **the only one of the group whose account usage matches hosted's four accounts**.
3. Differences are structural, not in account usage.
4. Security: no payer-identity check (`p_user_id` is trusted); fine given ACL.
5. Financial: floor of 2500 is a pricing rule embedded in SQL (flag for product owner); otherwise consistent.
6. Canonical = either; choose after reading remaining local statements; not enough evidence from this stage to pick.
7. Tests: **NOT RUN** (BLOCKED: needs full inspection fixture set — providers, packages, bookings with transition triggers; prior D3 run covered inspection refund only through a purpose-built fixture).
8. **Preserve hosted-only until a full diff of the remaining ≈100 local lines is read**; flagged NOT FULLY REVIEWED against local.

### 3.7 `kayad_place_bid_atomic(...) → jsonb` — SECDEF, `public, pg_temp`
1. Locks car FOR UPDATE; idempotency by unique `checkout_request_id`; requires status `pending`, amount>0, max_bid≥amount; blocks self-bid, non-live/ended auctions, current highest bidder; increment tiers 1000/5000/10000/25000; inserts a pending bid; no ledger posting (done at payment confirmation).
2. Local latest adds a **private-seller eligibility gate** (`kayad_private_seller_assert_eligible`), per-auction `bidIncrement`, **anti-snipe extension** with limits from `auction_setups`, previous-highest handling. Local ≤0922 similar to hosted structure (57 diff lines).
3. Hosted lacks anti-snipe, per-auction increments and the private-seller gate.
4. Security: hosted allows bidding on listings that local would reject (private-seller custody gate bypass).
5. Financial: no money moves here; wrong increments/no anti-snipe change auction outcomes, not ledger balances.
6. Canonical = local latest (requires `kayad_private_seller_assert_eligible` and `auction_setups`, absent on hosted).
7. Tests: **NOT RUN** (BLOCKED on the same missing hosted dependencies; the hosted body can be run but only the basic path).
8. **Update migration source only with the dependency migrations** (part of the 44 missing functions); preserve hosted meanwhile.

### 3.8 `kayad_create_dealer_listing_atomic(p_dealer_id, p_listing jsonb, p_idempotency_key) → jsonb` — SECDEF, `public, pg_temp`
1. Advisory lock per dealer; idempotency through `listing_entitlement_reservations.idempotency_key` (dealer-scoped check); locks dealer user; requires role dealer, listings not locked, active/cancelled unexpired subscription (row locked); counts live listings vs `listing_max`; inserts a car with many defaults (**defaults `approved` to true when absent**, `is_verified_dealer` to true); inserts reservation; bumps `users.listing_count`.
2. Local latest (133 lines): additionally keys on `cars.creation_idempotency_key` with a unique index backstop, accepts legacy `<dealer>:<key>` keys, further entitlement logic.
3. Hosted lacks the durable unique-index backstop and legacy key forms.
4. Security: caller-supplied JSON can set `approved`, `is_verified_dealer`, `trust_score`, `ntsa_verified`, `logbook_verified`, `status`, `current_bid` — **a dealer-controlled payload can self-approve/verify a listing** if the backend does not strip those keys (backend sanitisation not reviewed here → PLAUSIBLE).
5. Financial: entitlement counting only; concurrency protected by advisory lock + FOR UPDATE.
6. Canonical = local latest plus an explicit allow-list of payload keys.
7. Tests: **NOT RUN** (BLOCKED: subscription/entitlement fixtures; backend payload sanitation unreviewed).
8. **Update migration source** after allow-list decision.

### 3.9 `kayad_register_identity_atomic(10 args) → jsonb` — SECDEF, search_path `public` (no pg_temp)
1. Validates role in (user, individual_seller, dealer); inserts user with lower-cased email, status pending for dealer / approval-required sellers; inserts `user_auth` row; optional `private_seller_capabilities` row if the table exists.
2. Local latest (37 lines) is the registration-remediation baseline; absent in ≤0922.
3. Hosted tolerates a missing capability table via `to_regclass`; local assumes it.
4. Security: password hash and verification token pass through as parameters (not logged here); EXECUTE service_role only; no pg_temp (X2).
5. No money. Registration remediation (prior stage) relies on this function; **the 17 modified registration files are preserved untouched.**
6. Canonical = hosted behaviour (tolerant) + `pg_temp`.
7. Tests: **NOT RUN** in D2 (covered by earlier registration remediation tests).
8. **Preserve hosted; reconcile local source to hosted** (hosted is the working one).

### 3.10 `kayad_find_nearby_inspection_providers(p_lat, p_lon, p_service_type, p_radius_km) → jsonb` — SECDEF, `public, pg_temp`
1. Read-only distance query over verified, ACTIVE/VERIFIED providers (2 statements).
2. Local latest has 8 statements including capacity reconciliation (migration 20261203100000).
3. Hosted lacks capacity filtering. SECURITY DEFINER on a read-only function with `p_*` inputs only — low risk.
4. No money.
5. Canonical = local latest (needs `kayad_provider_capacities`, one of the 44 missing).
6. Tests: NOT RUN (BLOCKED on dependency).
7. **Update migration source later with the capacity migration.**

## 4. Summary table
| Function | Money? | Hosted vs local | Verdict | Open defects |
|---|---|---|---|---|
| settle_purchase_payment | yes | 1 stmt differs | update source (superset) | rounding, search_path |
| verify_escrow_funding | yes | hosted weaker | **broken on hosted (D2-NEW-1)**; update source | missing ledger, no actor/ref/amount checks |
| transition_escrow | yes | hosted lacks ledger | update source via plan | missing ledger, rounding, NULL-actor identity bypass (confirmed) |
| resolve_dispute | yes | different ledger model | owner decision; preserve | partial refund no refund row; non-existent actor passes role gate (confirmed) |
| mark_dealer_payout | yes | hosted stronger | preserve hosted; update source | no actor, no pg_temp |
| process_inspection_payment | yes | structural | NOT FULLY REVIEWED vs local | price floor 2500 |
| place_bid | indirect | hosted lacks gates | update source with deps | private-seller gate bypass |
| create_dealer_listing | entitlement | hosted lacks backstop | update source | payload self-approval (plausible) |
| register_identity | no | hosted newer | preserve hosted | no pg_temp |
| find_nearby_providers | no | hosted lacks capacity | update source later | none |
