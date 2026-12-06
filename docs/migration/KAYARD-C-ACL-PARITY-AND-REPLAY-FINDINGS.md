# KAYARD Stage C — ACL parity and replay findings (corrected)
Status: IMPLEMENTED LOCALLY / REHEARSED ON DISPOSABLE DATABASE. No production change made. Hosted queries were read-only.

## Correction notice
An earlier draft claimed 27 client-executable kayad_* functions and 157 anon-readable tables after replay. Both came from an unfaithful rehearsal shim (it ignored the namespace on hosted pg_default_acl). The claims are WITHDRAWN. The shim now mirrors hosted: role postgres in public gives functions owner-only, and tables and sequences postgres + service_role.

## Replay results (PostgreSQL 16.15 local vs 17.6 hosted; version caveat)
| Run | Chain | Result |
|---|---|---|
| rehearsal_a / rehearsal_b | 228 files, auto-RLS shim | 228 ok / 0 failed, schema dumps with privileges byte-identical (deterministic) |
| rehearsal_c | 228 files, no auto-RLS | 228 ok / 0 failed |
| rehearsal_d | 123 files (<= 20260922) | 123 ok / 0 failed |
Each file runs `psql --single-transaction -v ON_ERROR_STOP=1`.

## Grants parity (replayed local chain vs hosted)
- Tables: anon SELECT = 0 locally and 0 hosted. authenticated write = 0 locally and 0 hosted. No drift.
- Non-trigger public functions executable by anon/authenticated:
  - Hosted: kayad_create_lead_atomic, kayad_transition_lead_atomic, kayad_transition_purchase_outcome_atomic, kayad_listing_manually_sold (all four Gate 1 functions) and refresh_inspection_provider_starting_price. The proacl of the last two is NULL, which means implicit PUBLIC EXECUTE.
  - Local replay: the 3 lead/purchase functions are service_role only. kayad_listing_manually_sold has no client or service_role EXECUTE locally (owner-only). Local also has is_admin and 5 kayad_policy_*/kayad_psap_provider_ids helpers executable by authenticated.
- Conclusion: the migration chain, replayed as written, already closes the Gate 1 functions (20261011093000). Hosted is therefore in HISTORY_MISMATCH / PERMISSION_MISMATCH against the local source. The Gate 1 package therefore remains the correct, narrowly targeted remediation. The Gate 1c premise (default privileges expose new functions) is INVALID for role postgres in public on hosted; do not propose it as written.
- Hosted is_admin() is SECURITY DEFINER with proacl {postgres=X} (owner-only). Hosted has none of the 5 kayad_policy_*/psap helpers. The local source has them executable by authenticated. Needs a policy-by-policy check before any change (UNKNOWN_ORIGIN / DEFINITION_MISMATCH; NOT TESTED).
- refresh_inspection_provider_starting_price: client-executable on hosted via implicit PUBLIC. Not part of Gate 1. READY FOR OWNER REVIEW as an additional candidate (invoker function; impact not yet assessed).

## Still NOT DONE / NOT TESTED
- Per-object definition diffs of the 56 structurally different tables and 17 hosted-diverging functions.
- Financial-function invariant tests (atomicity, idempotency, concurrency, ledger balance).
- Role-based RLS tests with real anon/authenticated roles on the disposable DB.
- Dependency graph; views/sequences/types/extensions/publications matrices.
- Full bodies of the 26 hosted-only functions (only metadata and hashes held).
- DNS/RDAP for kayad.co.ke (sandbox blocked): NOT VERIFIED.
Gates 1, 1b, 1c and the domain decision remain pending owner approval. Nothing applied.
