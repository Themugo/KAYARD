# KAYARD Stage D3 — Closeout (2026-12-06)

**Hosted production was not changed.** Hosted access was read-only catalogue/SELECT queries. No grant, migration, schema change, function replacement or ledger account change was made. Gate 1 and Gate 1b are unapplied; Gate 1c remains withdrawn.

## 1. Newly preserved definitions
40 hosted bodies, exact md5 match (0 mismatches): 7 Gate 1b, 5 diverging, 26 hosted-only, 2 sale-guard trigger functions. Total preserved across D2+D3: 54. See `KAYARD-D3-EXTRACTION-HASH-MANIFEST.csv` and `hosted-function-preservation-d3/`.

## 2. Unresolved financial defects
DEF-01 verify_escrow_funding; DEF-02 transition_escrow; DEF-03 resolve_dispute; DEF-04 mark_dealer_payout; DEF-05 settle_bid_payment/1100; DEF-06 transition_purchase_outcome anonymous execution; DEF-D3-04…11 (identity-action on superadmin, broken control-plane aggregate, advisory kill switch, service-job refund without money, payload-controlled listing fields, unverified report payment, hosted process_inspection_payment). Hosted holds 0 escrows, 0 ledger entries, 0 payments and 0 purchase outcomes, so all are latent. Details: `KAYARD-D3-FINANCIAL-DEFECT-REGISTER.md`.

## 3. Recommended ledger model
Adopt the local 15-account chart; resolve account 5000 by retyping hosted 5000 to the local payable meaning while it has no entries (alternative: renumber). Evidence and implications: `KAYARD-D3-LEDGER-CANONICAL-MODEL-PROPOSAL.md`.

## 4. Stage 5B and chat outbox
Stage 5B: safe to rehearse (done once); recommend splitting into three migrations and deciding first-owner seeding before the backend flips to the DB store; apply nothing until authorized. Chat outbox: 15/15 PASS plus a 4-worker no-duplicate claim test on a disposable clone; recommended for approval as one additive migration after the idempotency migrations.

## 5. Gate 1 / Gate 1b
Gate 1: approve as written; the two sale-guard triggers are SECURITY DEFINER owned by postgres, so revocation should not break them (confirm on a disposable DB first). Gate 1b: grant to service_role only; none of the seven functions checks the caller in-body, and `activate_dealer_subscription` posts nothing to the ledger. Both unapplied.

## 6. Remaining test gaps
See the NOT RUN / BLOCKED table in `KAYARD-D3-FINANCIAL-TEST-CERTIFICATION.md` (auctions, purchase settlement, subscriptions, inspection payment/refund, report download, callbacks/reversals, forced failures on D3 functions, wider concurrency, reconciliation). Also open: line-by-line review of the other seven Stage 5B functions, extraction of `kayad_offer_settlement_payment_status` / `_outcome`, the `src/` and `supabase/` caller search, and the per-function caller mapping for the 44 missing functions.

## 7. Git verification
Read-only checks: branch `r18-mobile-nav-closure-v2`, HEAD `ec490256ae3562ef1dfdb73c57e3d3a6b861b408`, 1 stash entry present, working tree unchanged by this stage other than the new files under `docs/migration/` (not staged). No git write command was run.

## 8. Hosted production
Not changed. Awaiting owner authorization before any further step.
