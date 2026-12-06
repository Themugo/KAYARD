# KAYARD-05 — Function and trigger diff (Stage C)
Source: `KAYARD-03-SCHEMA-PARITY-MATRIX.csv`. Name-level comparison only; body comparison NOT TESTED except where stated.
## Functions
- On hosted and in local chain: 97. Local-only: 108. Hosted-only: 26.
- **Hosted-only functions (no local migration creates them):** kayad_add_inspection_dispute_evidence_atomic, kayad_add_service_job_dispute_evidence_atomic, kayad_admin_approve_action, kayad_admin_authorize_capability, kayad_admin_execute_{auction,escrow,identity,listing,payment}_action, kayad_admin_get_control_plane, kayad_admin_request_action, kayad_admin_resolve_inspection_dispute_atomic, kayad_admin_resolve_service_job_dispute_atomic, kayad_admin_set_control_state, kayad_admin_set_provider_status, kayad_audit_logs_append_only, kayad_create_private_listing_atomic, kayad_create_support_ticket_atomic, kayad_escrow_eligibility, kayad_get_inspection_quote, kayad_get_inspection_report_access, kayad_open_inspection_dispute_atomic, kayad_open_service_job_dispute_atomic, kayad_purchase_inspection_report_download, kayad_transition_service_job_atomic, rls_auto_enable. Likely created via hosted history rows `phase15`–`phase22` / `*_effect_capture_20260922` with no repo file (or defined in repo with dynamic SQL not matched by my parser). Action: pull `pg_get_functiondef` for each into a captured baseline migration, review, commit (owner-approved) — do not drop.
- **Local-only (missing on hosted):** 108, nearly all from migrations after 20260922 (e.g. owner governance `kayad_owner_*`, chat outbox `kayad_claim_chat_outbox`, wallets, auction registrations/holds, private seller, professional, garage). Backend already calls some (404 evidence).
- Known body check: `kayad_register_identity_atomic` hosted == `20261122200000` (VERIFIED).
- Known drift: 22 body differences were measured in an earlier pass; not re-measured in this pass (NOT TESTED).
## Triggers
- 52 in both, 35 local-only, 1 hosted-only (`trg_audit_logs_append_only`, backed by hosted-only function `kayad_audit_logs_append_only`).
- Guard triggers verified present on hosted: `trg_escrow_listing_sale_guard`, `trg_settlement_listing_sale_guard` (both call SECURITY DEFINER guards that use `kayad_listing_manually_sold`).
## Security-relevant function attributes (VERIFIED)
88 non-trigger kayad_* functions: 83 SECURITY DEFINER, all with fixed `search_path=public` for those inspected; 3 with NULL ACL (implicit PUBLIC) + 1 explicit PUBLIC = the 4 Gate 1 functions.
