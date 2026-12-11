# KAYARD migration release gates — 2026-12-11

The following active migration files contain an explicit local-only, not-applied-to-hosted, owner-approval, or similar release warning. This is a source annotation inventory, not proof of their current hosted status. Confirm each against `supabase migration list` and the live object catalogue before applying or resolving drift.

| Migration | Release gate |
|---|---|
| `20261020160000_private_seller_auction_custody_contract.sql` | Explicit local-source-only / hosted-not-applied annotation |
| `20261020170000_private_seller_auction_gate_enforcement.sql` | Explicit local-source-only / hosted-not-applied annotation |
| `20261020180000_garage_organization_branch_membership.sql` | Owner / hosted reconciliation gate |
| `20261121110000_offer_settlement_binding.sql` | Local-only / unreleased annotation |
| `20261121140000_personal_listing_lifecycle_offer_settlement_lock.sql` | Owner applies through normal release process |
| `20261121150000_brand_kayard_ke_seeded_customer_content.sql` | Owner decision required |
| `20261121160000_dealer_listing_lifecycle_and_numbers.sql` | Owner applies through normal release process |
| `20261121170000_brand_kayard_ke_normalize_platform_config.sql` | Owner decision required |
| `20261122200000_restore_register_identity_atomic.sql` | Explicit hosted-not-applied annotation |
| `20261129140000_auto_services_two_canonical_models.sql` | Explicit hosted-not-applied annotation |
| `20261129150000_inspector_application_providers_classified.sql` | Explicit hosted-not-applied annotation |
| `20261206090000_register_identity_retire_individual_seller.sql` | Owner / release approval gate |
| `20261207100000_stage_e_ledger_foundation.sql` | Explicit hosted-not-applied annotation / dependent stage gate |
| `20261207110000_stage_e_financial_controls.sql` | Explicit hosted-not-applied annotation / unresolved policy not widened |
| `20261207150000_stage_e_identity_status_workflow.sql` | Explicit hosted-not-applied annotation; hosted executor is deliberately not replaced |
| `20261208100000_core_dealer_application_info_requests.sql` | Explicit hosted-not-applied annotation |
| `20261208110000_core_business_ownership_transfer.sql` | Owner / release approval gate |
| `20261208120000_core_dealer_verification_rls_hardening.sql` | Explicit hosted-not-applied annotation |
| `20261212100000_gov_slice2_application_revisions.sql` | LOCAL ONLY until separately authorised |

## Required action

Do not bulk-apply this list. Reconcile each file against the remote migration history and current database objects. Some files may already have been applied manually or superseded; some may be incompatible with the current hosted baseline. Preserve hosted-only function definitions and grants where the existing migration ledger requires it. Record an explicit approval and a tested rollback/recovery plan before each production batch.
