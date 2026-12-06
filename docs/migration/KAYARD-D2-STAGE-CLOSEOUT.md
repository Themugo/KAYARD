# KAYARD Stage D2 — Closeout (hosted function preservation, financial review, recovery)

Date 2026-12-06. Stage D2 is **NOT fully complete** against the strict acceptance sentence ("all ten money functions reviewed line by line, financial test coverage and function recovery inventory documented"): the ten D1 functions were reviewed, but depth differs (see below) and large parts of the test and extraction scope are NOT RUN / NOT EXTRACTED. No certification is claimed.

## 1. Safety statements
| Item | Status |
|---|---|
| Git working tree verified before work | **Yes** (read-only status/branch/HEAD captured at start of D2; HEAD `ec490256ae3562ef1dfdb73c57e3d3a6b861b408`, branch `r18-mobile-nav-closure-v2`). Not re-verified at the very end because device `git status` is slow; D2 wrote only new files under `docs/migration/` via file copy, never ran git write commands. |
| Stage/commit/push/pull/merge/rebase/stash/reset/clean/discard performed | **No** |
| Production accessed | **Read-only only** (`SELECT` catalogue and count queries). |
| Any production change | **No** (no DDL, DML, GRANT/REVOKE, migration, DNS, config) |
| Gate 1 / Gate 1b / Gate 1c applied | **No — all unapplied** (Gate 1c withdrawn, not revived) |
| Secrets/credentials stored in repo | None |
| Registration remediation / prior reports / stash / backups | Untouched |

## 2. Completed
* Exact, MD5-verified preservation of **14 hosted function bodies**: the ten D1 functions and the four Gate-1 functions (`hosted-function-preservation/`, `MD5SUMS.txt`).
* Manifest of **41 functions** (26 hosted-only, 5 diverging, 10 D1) with exact args, return type, owner, SECURITY DEFINER, search_path, ACL, exact md5, length, flags (`KAYARD-D2-HOSTED-FUNCTION-MANIFEST.csv`).
* Review of the ten D1 functions against hosted vs both local baselines (`KAYARD-D2-TEN-MONEY-FUNCTION-REVIEW.md`). Honest depth: five read line by line against both baselines; three (place_bid, process_inspection_payment, create_dealer_listing) fully on the hosted side with local compared by diff + targeted reading; process_inspection_payment is explicitly flagged NOT FULLY REVIEWED against local. Three of the ten are not money functions (stated).
* Disposable financial tests: 44 recorded results — PASS 31, FAIL 12 (hosted defects), NOT RUN 1 in the table; many required scenarios NOT RUN/BLOCKED and listed (`KAYARD-D2-FINANCIAL-TEST-RESULTS.md`).
* Owner functions: **source located** (Stage 5B candidate migration), applied cleanly to a disposable DB, snapshot returned the shape the backend parser expects; 227×404 explained (`KAYARD-D2-OWNER-FUNCTION-RECOVERY.md`).
* 44 missing migration-backed functions inventoried with creating migration, callers (r3 snapshot), classification: 6 operationally critical (chat outbox; `kayad_claim_chat_outbox` 19×404), 38 latent (`KAYARD-D2-MISSING-MIGRATION-FUNCTIONS.csv`).
* Gate 1 / Gate 1b approval updates; ledger account reconciliation.

## 3. Incomplete / not extracted
* Bodies NOT extracted: 26 hosted-only functions, 5 diverging functions, 7 Gate-1b functions (metadata + exact md5 only). Owner action: run the read-only extraction script and verify against manifest md5.
* Not reviewed line by line: all 26 hosted-only (including admin payment/escrow/auction action executors) and 5 diverging (inspection refund/settlement) functions.
* Financial scenarios not run: auctions/bids, purchase settlement (needs `purchase_outcomes`), subscriptions, inspection payment/refund/settlement, callbacks, most forced failures, escrow double funding/release-vs-dispute races, ledger append-only trigger, hosted reconciliation (hosted has no postings).
* Callers for the 44 functions come from the r3 snapshot (20261124), not current HEAD; 404 volumes were only available for two RPCs.
* `git log -S` deep history search for owner functions: NOT RUN (device timeout); not needed since the candidate was found in the tree.
* Final end-of-stage git status re-verification: see §1.

## 4. New defects (all in hosted bodies, none fixed)
D2-NEW-1 verify_escrow_funding references nonexistent `escrows.updated_at` (always fails); D2-NEW-2 same function: no actor role check, duplicate funding reference accepted, no ledger entry; D2-NEW-3 transition_escrow release/refund post no ledger, whole-unit commission rounding; D2-NEW-4 transition_escrow identity check bypassed with NULL actor; D2-NEW-5 resolve_dispute role gate passes for non-existent actor; D2-NEW-6 partial_refund creates no refund row; D2-NEW-7 payout function relies on ACL only; D2-NEW-8 hosted settle_bid_payment credits missing account 1100 (static); plus Gate-1 exposure of `kayad_transition_purchase_outcome_atomic` (SECURITY DEFINER, PUBLIC execute, no caller check) and a plausible payload self-approval path in create_dealer_listing (not tested). Hosted holds 0 ledger entries and 0 escrows today, so none has caused data corruption.

## 5. Corrections to earlier statements
* KAYARD-17: "kayad_owner_* have NO local source" → source exists as the 5B migration candidate (not in `supabase/migrations`).
* Earlier shorthand "debits +balance, credits −balance": balances follow normal-balance signs by account type; reconcile type-aware.

## 6. Recommended owner decisions (priority order)
1. Approve/decline Gate 1 (esp. `kayad_transition_purchase_outcome_atomic`) after the `kayad_listing_manually_sold` dependency check.
2. Decide ledger model (4 vs 15 accounts) and the account-5000 meaning clash before any function replacement; fix/plan D2-NEW-1/2/3.
3. Authorise owner-run extraction of the remaining 38 bodies; then approve a review stage.
4. Decide on the Stage 5B owner-governance candidate and on chat outbox migration (19×404/24h).
5. Gate 1b only after its seven bodies are preserved and reviewed.
Pending as before: kayad.co.ke domain, `is_admin` policy, baseline-capture migration.

Stopped after the report as instructed; nothing was implemented or deployed.
