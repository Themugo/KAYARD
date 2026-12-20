# 01 — R13 baseline and change reconciliation

* R13 ZIP `KAYARD-KE-R13-PAYMENT-COMMUNICATIONS-MIGRATION-AUCTION-OPERATIONS.zip`: SHA-256 `765ed79db74af6c0d6ea1b608355728620b3928e3bb8574b41dc40cf5d012018` **matches** the value in the R14 prompt; 210,167,833 bytes; 5,390 entries; integrity test passed (VERIFIED, local).
* The R14 work was done in the same workspace tree that produced R13 (not a fresh extraction over a checkout). The user's own checkout was NOT touched by this session.
* Source control state, as reported by the owner's own terminal output (not independently re-checked by this session): R13 was committed as `986bbe67b` on branch `feat/r13-payment-comms-auction-ops` (43 files) and pushed to `Themugo/KAYARD`. **Whether the pull request was squash-merged was not reported yet**; R14 must be applied on top of `main` after that merge. Note: the R14 prompt names the repository `Themugo/KAYARD` while the push output shows `Themugo/KAYARD` — confirm which is canonical.
* R13 claims re-verified in R14 (local + disposable DB): receipts verified-only and idempotent (journey 40, 17 checks), dealer methods (journey 41, 22), admin delivery ops (journey 42, 20), journey 18 corrected (69 checks), full journey suite 51/51.
* R13 claims found **inaccurate or incomplete** by R14:
  1. R13 doc 01 told the owner to set `MPESA_CALLBACK_URL=https://<render-host>/api/payments/mpesa/callback`. That path does not exist in the code. See `05` for the actual callback paths.
  2. R13 said the manager "can manage" payment methods; in the browser the route guard redirected such staff home. Fixed in R14 (`RequireDealerOrTeamMember`); server already allowed them.
  3. R13 classed hosted drift as "~39 renamed entries"; R14's object-level probe shows **40 tables and 31 functions genuinely absent** (see 08).
* See `15-CHANGE-LEDGER.md` for the R14 delta.
