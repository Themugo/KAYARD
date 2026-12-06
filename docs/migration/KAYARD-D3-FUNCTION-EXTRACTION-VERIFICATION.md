# KAYARD Stage D3 — Function Extraction Verification (2026-12-06)

Hosted project `ubvgixwhfybbyjuvxboj` (PostgreSQL 17.6). All access was read-only catalogue queries (`pg_proc`, `pg_policies`, `pg_trigger`, `pg_views`). No hosted function, grant, table or account was changed.

## Method
1. Query hosted `prosrc` and `md5(prosrc)`, plus `pg_get_function_identity_arguments`, result type, owner, `prosecdef`, `proconfig`, `proacl`.
2. Transcribe the exact body to a file as bytes (CRLF bodies with CRLF).
3. Compute the md5 of the file bytes and compare it with the hosted `md5(prosrc)`. A body is accepted only on exact equality. This is stricter than KAYARD-14, whose hashes were whitespace-normalised and so are not comparable.

## Result
**40 of 40 bodies extracted in D3 match the hosted md5 exactly. Mismatches: 0.** With the 14 bodies preserved in D2, 54 distinct hosted bodies are now preserved. Every one of the 38 hosted-only, diverging and Gate 1b functions in scope has an exact preserved body.

| Group | Count | Status |
|---|---|---|
| Gate 1b (7 subscription / improvement functions) | 7 | all MATCH |
| Diverging five (apply_dealer_verification, generate_inspection_settlement, mark_inspection_settlement_paid, process_inspection_refund, transition_dispute) | 5 | all MATCH |
| Hosted-only (26) | 26 | all MATCH |
| Additional dependency functions found in D3 (`kayad_escrow_listing_sale_guard`, `kayad_settlement_listing_sale_guard`; trigger functions that call `kayad_listing_manually_sold`) | 2 | MATCH |

Note on length: `kayad_transition_dispute_atomic` has md5 identical to hosted. Its stored length is 1739 characters and the file is 1741 bytes, because the body contains one U+2192 arrow (3 bytes). This is a unit difference, not a content difference.

Files (new, nothing overwritten):
- `KAYARD-D3-EXTRACTION-HASH-MANIFEST.csv`: per function, exact args, return type, owner, SECURITY DEFINER, search_path, ACL, hosted md5, preserved md5, lengths, result, tables referenced, functions called.
- `hosted-function-preservation-d3/<name>.body.sql` (40 files) and `MD5SUMS-D3.txt` (`md5sum -c` passes).

## Dependencies
The `tables_referenced` and `functions_called` columns in the manifest are derived by a textual scan of each body (`public.<table>`, `kayad_*(`). Dynamic SQL and trigger or policy dependencies are not captured by that scan. Gate 1 trigger and policy dependencies were checked separately against the hosted catalogue (see the Gate 1 dependency review).

## Other security-critical functions surfaced
A catalogue query for SECURITY DEFINER functions executable by PUBLIC, anon or authenticated found:
`kayad_transition_purchase_outcome_atomic` (PUBLIC execute, covered by Gate 1), and six SECURITY DEFINER functions with a NULL ACL, which means implicit PUBLIC execute: `sync_dealer_profile_from_user`, `kayad_offer_settlement_payment_guard`, `kayad_offer_settlement_payment_status`, `kayad_offer_settlement_outcome`, `kayad_settlement_listing_sale_guard`, `kayad_escrow_listing_sale_guard`, `kayad_cars_assign_listing_number`. At least the first, the two sale guards and the cars-numbering function look like trigger functions. Trigger functions have a `trigger` return type and cannot be called through PostgREST RPC, so their practical exposure is low. **They are not covered by Gate 1 and were not reviewed line by line in D3.** The `kayad_offer_settlement_payment_status` and `kayad_offer_settlement_outcome` bodies have not been extracted. This is an open follow-up and is not claimed as complete.
