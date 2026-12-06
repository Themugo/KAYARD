# KAYARD D2 — Hosted-only functions: preservation status and classification

Generated 2026-12-06. Source: read-only `pg_proc` on hosted `ubvgixwhfybbyjuvxboj`. Complements KAYARD-14 (reconciliation) and KAYARD-D2-HOSTED-FUNCTION-MANIFEST.csv.

* Hosted-only functions (no local migration source): **26** (25 `public` functions plus the platform event trigger `rls_auto_enable`).
* All have owner `postgres` and are SECURITY DEFINER; 24 have EXECUTE `{postgres,service_role}`; `kayad_audit_logs_append_only` and `rls_auto_enable` are trigger functions with owner-only ACL.
* **Definition extraction status: NOT EXTRACTED in this stage.** Exact bodies were preserved for the ten D1 functions and the four Gate-1 functions only. For these 26, D2 preserves metadata, exact argument lists, ACLs, search_path, exact `md5(prosrc)` and length (manifest). Reason: bodies are transcribed through the chat channel and each transcription must be hash-verified; 26 bodies plus the 5 diverging ones (~66 KB) were not completed. The read-only extraction script `KAYARD-14-EXTRACT-HOSTED-ONLY-DEFINITIONS-READONLY.sql` is unchanged and can be run by the owner (or a later stage) from a trusted SQL client with output to a file, then verified against the manifest MD5 column. **Do not treat the repo as holding these definitions.**
* Hash note: the manifest MD5 is the *exact-bytes* hash (earlier KAYARD-14 used whitespace-normalised hashes; the two columns are not comparable).

## Inventory

| Function | Args (abbrev.) | ACL | search_path | Exact md5 | Len | Flag | KAYARD-14 classification |
|---|---|---|---|---|---|---|---|
| `kayad_add_inspection_dispute_evidence_atomic` | p_dispute_id uuid, p_actor_id uuid, p_type text, p_evidence jsonb | owner+service_role | public, pg_temp | `af37675eaa920adaeae63795b2dfcdea` | 919 | governance | Required production functionality (MISSING_SOURCE) |
| `kayad_add_service_job_dispute_evidence_atomic` | p_dispute_id uuid, p_actor_id uuid, p_type text, p_evidence jsonb | owner+service_role | public, pg_temp | `4471160bf86ed25fd0967545b159251c` | 861 | governance | Required production functionality (MISSING_SOURCE) |
| `kayad_admin_approve_action` | p_approver_id uuid, p_request_id uuid, p_reason text | owner+service_role | public, pg_temp | `ff3352974eb8255c6d97faabbb77db52` | 1147 | authorization+governance | MISSING_SOURCE; usage UNKNOWN (admin control plane) |
| `kayad_admin_authorize_capability` | p_actor_id uuid, p_capability text, p_reason text | owner+service_role | public, pg_temp | `ece6b6c712a08b33e6edc3cbfb35bb10` | 1160 | authorization+governance | Required production functionality (MISSING_SOURCE) — hosted kayad_apply_dealer_verification_atomic depends on it |
| `kayad_admin_execute_auction_action` | p_actor_id uuid, p_request_id uuid | owner+service_role | public, pg_temp | `f8bb4faca154d4a55a28779ac3c264e2` | 4724 | money+governance | MISSING_SOURCE; usage UNKNOWN |
| `kayad_admin_execute_escrow_action` | p_actor_id uuid, p_request_id uuid | owner+service_role | public, pg_temp | `e7b5d1362811438702c045ecc37193d4` | 3430 | money+governance | MISSING_SOURCE; usage UNKNOWN |
| `kayad_admin_execute_identity_action` | p_actor_id uuid, p_request_id uuid | owner+service_role | public, pg_temp | `6a38874760c8c8767a3bd6f77e14da1c` | 4534 | identity+governance | MISSING_SOURCE; usage UNKNOWN |
| `kayad_admin_execute_listing_action` | p_actor_id uuid, p_request_id uuid | owner+service_role | public, pg_temp | `bd936a51daeb09a5e64adb068b6ab841` | 3513 | governance | MISSING_SOURCE; usage UNKNOWN |
| `kayad_admin_execute_payment_action` | p_actor_id uuid, p_request_id uuid | owner+service_role | public, pg_temp | `a7b488c995c0966e22a1e356abde5d01` | 3229 | money+governance | MISSING_SOURCE; usage UNKNOWN |
| `kayad_admin_get_control_plane` | p_actor_id uuid | owner+service_role | public, pg_temp | `6bffcfb6af0cf828af911b4a23251dd2` | 962 | governance | MISSING_SOURCE; usage UNKNOWN |
| `kayad_admin_request_action` | p_actor_id uuid, p_capability text, p_target_type text, p_target_id… | owner+service_role | public, pg_temp | `0b8ad24935f72381b85cfc6c6f38a5f9` | 1253 | authorization+governance | MISSING_SOURCE; usage UNKNOWN |
| `kayad_admin_resolve_inspection_dispute_atomic` | p_actor_id uuid, p_request_id uuid, p_decision text, p_refund_amoun… | owner+service_role | public, pg_temp | `c3717325a4ac424b695d391318757646` | 3804 | money+governance | Required production functionality (MISSING_SOURCE) |
| `kayad_admin_resolve_service_job_dispute_atomic` | p_actor_id uuid, p_request_id uuid, p_decision text, p_reason text | owner+service_role | public, pg_temp | `967f6bb4150c8af2c48e385c629757ef` | 2284 | money+governance | Required production functionality (MISSING_SOURCE) |
| `kayad_admin_set_control_state` | p_actor_id uuid, p_reason text, p_maintenance_mode boolean, p_read_… | owner+service_role | public, pg_temp | `9061c28d31ac72db107948b1bf3ac9cd` | 1978 | governance | MISSING_SOURCE; usage UNKNOWN |
| `kayad_admin_set_provider_status` | p_actor_id uuid, p_provider_id uuid, p_request_id uuid, p_status te… | owner+service_role | public, pg_temp | `4613208d18735e2fd49bcae16d3d7176` | 2198 | governance | MISSING_SOURCE; usage UNKNOWN |
| `kayad_audit_logs_append_only` | — | owner only | public, pg_temp | `d2a44557c35bce00b4da59fba433862b` | 109 | governance | Required production functionality (MISSING_SOURCE) |
| `kayad_create_private_listing_atomic` | p_seller_id uuid, p_listing jsonb, p_idempotency_key text | owner+service_role | public, pg_temp | `1e8d877e3013d7dc9496ed54b10588f5` | 4197 | identity | MISSING_SOURCE; usage UNKNOWN |
| `kayad_create_support_ticket_atomic` | p_user_id uuid, p_category text, p_priority text, p_subject text, p… | owner+service_role | public | `66ffcb6f9486c203d913918e99c0ca3a` | 851 | none | UNKNOWN (possible obsolete; local support_* RPCs replace it) |
| `kayad_escrow_eligibility` | p_seller_id uuid | owner+service_role | public, pg_temp | `f04ab5fdb7c033d3aca37e795b860d51` | 1408 | money | MISSING_SOURCE; usage UNKNOWN |
| `kayad_get_inspection_quote` | p_provider_id uuid, p_package_id uuid | owner+service_role | public, pg_temp | `5a7bd5ca73128e04a0a295469b187b91` | 932 | money | UNKNOWN (possibly obsolete and unused) |
| `kayad_get_inspection_report_access` | p_report_id uuid, p_buyer_id uuid | owner+service_role | public, pg_temp | `b02504ca8540c8c7a6e9310de86beb94` | 1201 | authorization | Required production functionality (MISSING_SOURCE) |
| `kayad_open_inspection_dispute_atomic` | p_booking_id uuid, p_actor_id uuid, p_type text, p_description text | owner+service_role | public, pg_temp | `123646aa5f0835a66056596c2855ba39` | 1393 | governance | Required production functionality (MISSING_SOURCE) |
| `kayad_open_service_job_dispute_atomic` | p_job_id uuid, p_actor_id uuid, p_type text, p_description text | owner+service_role | public, pg_temp | `f6a76cfbadadb1c0123b3cea232a1b75` | 1320 | governance | Required production functionality (MISSING_SOURCE) |
| `kayad_purchase_inspection_report_download` | p_report_id uuid, p_buyer_id uuid, p_payment_reference text | owner+service_role | public, pg_temp | `ab7976a17b27c370e2da34f30fadec56` | 2496 | money | Required production functionality (MISSING_SOURCE) |
| `kayad_transition_service_job_atomic` | p_job_id uuid, p_actor_id uuid, p_next_status text, p_reason text | owner+service_role | public, pg_temp | `bf0ec1031418449480240744647d8e8c` | 1793 | governance | Required production functionality (MISSING_SOURCE) |
| `rls_auto_enable` | — | owner only | pg_catalog | `99be20677b456ea8d3be47bdd44fb369` | 953 | authorization | EXPECTED_DIFFERENCE (Supabase platform event trigger; reproduced by rehearsal shim) |

## Dependency and caller notes
* Backend literal-search callers and function→function / trigger / policy edges are in `dependency/KAYARD-18-dep_*.csv` and `KAYARD-17-BACKEND-FUNCTION-IMPACT.md`. The 13 `kayad_admin_*` functions form the admin control plane together with the hosted-only tables `admin_action_requests`, `admin_control_registry`, `admin_control_state` (KAYARD-D8).
* `kayad_audit_logs_append_only` enforces immutability of the audit log on hosted; its local equivalent is not in migrations. `rls_auto_enable` is a platform event trigger (auto-enables RLS on new tables) reproduced only as a shim in the disposable environment.
* `kayad_admin_execute_payment_action`, `_escrow_action`, `_auction_action`, `kayad_admin_resolve_inspection_dispute_atomic`, `kayad_purchase_inspection_report_download` and `kayad_get_inspection_quote` touch money or money-adjacent state. **They were not reviewed line by line in D2** (bodies not extracted) — NOT REVIEWED; no safety claim is made.

## Recommended handling (no action taken)
1. Owner runs the extraction SQL read-only and stores the output outside the repo or in `hosted-function-preservation/` with MD5 verification against the manifest.
2. Only then should local migration source for these functions be authored (separate, approved stage).
3. Until then, any hosted rebuild from migrations alone would lose these 26 functions; **the hosted database remains the only authoritative copy** and should be backed up (Supabase backup/PITR) before any change stage.
