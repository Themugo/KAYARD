# KAYARD-14 — Hosted-only function reconciliation (Stage D2)
Evidence: HOSTED read-only catalog (metadata, whitespace-normalised md5, body length, ACL, security mode, trigger usage, function-to-function references via body scan, tables referenced by `public.<name>` scan). Backend references: literal `rpc("name")` / `/rpc/name` search of `backend/**/*.js` (excludes node_modules). Full CSV: `KAYARD-14-HOSTED-ONLY-FUNCTIONS.csv`.

## Limitation (stated plainly)
Full function bodies for the 26 were NOT written to the repository from this session: the catalog returns them only through the conversation, and transcribing ~45 KB of SQL by hand would risk silent corruption. Instead the read-only extraction script `KAYARD-14-EXTRACT-HOSTED-ONLY-DEFINITIONS-READONLY.sql` is provided; the owner runs it with psql and saves the output (source only, no secrets). Until then each function is preserved by hash and metadata, and NOTHING is deleted or replaced. Backend search did not cover frontend, scripts or dynamically built names, so "no literal caller" is not proof of non-use.

## Summary
| Classification | Count | Functions |
|---|---|---|
| Required production functionality (MISSING_SOURCE) | 11 | add_inspection_dispute_evidence, add_service_job_dispute_evidence, admin_authorize_capability, admin_resolve_inspection_dispute, admin_resolve_service_job_dispute, audit_logs_append_only, get_inspection_report_access, open_inspection_dispute, open_service_job_dispute, purchase_inspection_report_download, transition_service_job |
| MISSING_SOURCE, usage UNKNOWN (admin control plane / private listing / escrow rule) | 12 | admin_approve_action, admin_execute_{auction,escrow,identity,listing,payment}_action, admin_get_control_plane, admin_request_action, admin_set_control_state, admin_set_provider_status, create_private_listing_atomic, escrow_eligibility |
| UNKNOWN / possibly obsolete | 2 | create_support_ticket_atomic, get_inspection_quote |
| EXPECTED_DIFFERENCE (platform) | 1 | rls_auto_enable |
Total 26. The CSV is the authoritative row-per-function view.

## Key findings
1. **Hosted-only admin control plane.** Thirteen hosted-only `kayad_admin_*` functions depend on hosted-only tables `admin_action_requests`, `admin_control_registry`, `admin_control_state` (part of the 22 hosted-only tables). They implement approvals, kill-switches (payments/payouts/registrations paused) and executing escrow/payment/identity actions. No local migration creates them. This is the largest MISSING_SOURCE risk: a rebuild from migrations would lose the entire admin governance layer.
2. **Hard dependency.** Hosted `kayad_apply_dealer_verification_atomic` calls `kayad_admin_authorize_capability`; the local replayed chain lacks it, so adopting the local body would fail or drop authorisation (KAYARD-D1 §2.1).
3. **Money-moving hosted-only functions.** `kayad_admin_execute_payment_action`, `kayad_admin_execute_escrow_action` (calls `kayad_transition_escrow_atomic`), `kayad_admin_resolve_inspection_dispute_atomic` (calls `kayad_process_inspection_refund_atomic`), `kayad_purchase_inspection_report_download` (calls `kayad_post_ledger_entry_atomic`).
4. **Grants.** All are SECURITY DEFINER with EXECUTE for owner+service_role only, except the two guards (owner only) and `rls_auto_enable` (owner only, event-trigger). None is client-executable. 
5. **No literal backend call found (14):** ten admin-plane functions (all except authorize_capability, which is internal, and the two resolve functions), create_private_listing, create_support_ticket, escrow_eligibility, get_inspection_quote. Do not drop them; confirm usage with API logs over a longer window than 24 h.
6. Policy references: none of the 26 appears in any hosted RLS policy.

## Recommended resolution (no production action taken)
Capture all 26 plus their 22 tables as a forward-only "baseline capture" migration generated from the owner extraction, rehearse on a fresh disposable database, review, then propose for approval. Never "recreate from memory".
