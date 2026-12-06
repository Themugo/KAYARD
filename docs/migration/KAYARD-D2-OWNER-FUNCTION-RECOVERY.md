# KAYARD D2 — `kayad_owner_*` function recovery

Date 2026-12-06. Investigation only. Hosted read-only; disposable DB for the test. **No function was invented — the source below is the project's own candidate migration.**

## 1. Result
**The source of all eight functions was FOUND.** It is a *migration candidate*, never applied, deliberately kept outside `supabase/migrations/`:
* `runbooks/stage5b-owner-governance-20261019/migration-candidate/20261019120000_stage5b_owner_governance_CANDIDATE.sql` (333 lines; MD5 `aa5021df35ad97fa83870aa4bb9d2ea4`, identical in the three archived snapshots checked: the r3 closure zip (20261124), PHASE16A zip, PHASE13E zip) plus `…_ROLLBACK_CANDIDATE.sql`.
* Present in the current repository working tree (device listing confirms the `migration-candidate/` directory with both files).
* Supporting material: `runbooks/stage5b-owner-governance-20261019/` (GATE_ROLLBACK_AND_RECOVERY_PLAN_5B.md, HOSTED_SCHEMA_PREREQUISITES_5B.md, MIGRATION_PREFLIGHT_READONLY_5B.sql, pg-tests/), `runbooks/stage5e-*` (activation/reconciliation), `KAYAD_PHASE16A_OWNER_RESOLUTION_AUDIT.md` (in the PHASE16A snapshot).
* Earlier statement "NO local source" (KAYARD-17) was **wrong** for the migration folder but right for `supabase/migrations/` — corrected here.

## 2. The eight functions (signatures from the candidate)
| Function | Signature | Role |
|---|---|---|
| kayad_owner_snapshot | `() → jsonb` STABLE SECDEF | read owners/bootstrap/pending invitations |
| kayad_owner_issue_invitation | `(p_email, p_kind, p_token_hash, p_expires, p_actor, p_actor_label, p_note) → jsonb` | invite owner |
| kayad_owner_resend_invitation | `(p_invitation_id, p_token_hash, p_expires, p_actor, p_actor_label, p_cooldown_seconds=60) → jsonb` | rotate token |
| kayad_owner_revoke_invitation | `(p_invitation_id, p_actor, p_actor_label, p_reason) → jsonb` | revoke |
| kayad_owner_accept_invitation_atomic | `(p_token_hash, p_name, p_password_hash, p_authenticated_user) → jsonb` | accept, create membership |
| kayad_owner_revoke_membership_atomic | `(p_target_user, p_actor, p_actor_label, p_reason) → jsonb` | remove owner (last-usable-owner rule, advisory lock) |
| kayad_owner_bootstrap_close | `(p_actor_label, p_reason) → jsonb` | close bootstrap |
| kayad_owner_log_event | `(p_action, p_result, p_actor, p_actor_label, p_email, p_target, p_reason, p_meta) → void` | append audit event |
Helper functions in the same candidate (not called by backend): `kayad_owner_usable`, `kayad_owner_usable_count`, `kayad_owner_event`, `kayad_owner_events_immutable`. Tables: `owner_memberships`, `owner_invitations`, `owner_membership_events`, `owner_bootstrap_state`; table grants `SELECT` to service_role only; function grants revoked from PUBLIC/anon/authenticated, EXECUTE to service_role.

## 3. Hosted state (read-only)
No `kayad_owner_*` function, none of the four tables, no owner-like column on `users`. `users`: superadmin 1, dealer 3, individual_seller 1, user 2. The eight are therefore **absent, not hosted-only**.

## 4. `kayad_owner_snapshot` — 227 HTTP 404 / 24h
Cause: the backend (`ownerRegistry.service.js`) polls `rpc('kayad_owner_snapshot')` every cache TTL (default 5 s) while the function does not exist. The code treats PGRST202/42883 "not installed" as **legacy mode** when no store was ever seen (`state.mode='legacy'`, owners from the environment list). So production currently runs the **legacy environment-variable owner list**; the 404s are the expected failed probe, not an outage. Risk: owner governance (multi-owner, last-owner protection, invitation ledger, immutable event log) is **not active**; after the candidate is applied the code switches to fail-closed behaviour for missing-function errors ("no legacy bypass after migration").

## 5. Disposable test (PASS)
Candidate applied to a clone of the full-chain rehearsal database (`rehearsal_f` from `rehearsal_a`): applied cleanly (exit 0), all 8 functions + 4 helpers created, `kayad_owner_snapshot()` returned `{"owners": [], "bootstrap": "open", "installed": true, "pending_emails": []}` — the exact shape `parseSnapshot` requires. NOT RUN: invitation/accept/revoke flows, concurrency of last-owner rule, rollback candidate, hosted-schema prerequisites (`HOSTED_SCHEMA_PREREQUISITES_5B.md` not re-verified against current hosted).

## 6. Sensitivity and recovery path (proposal — nothing executed)
* **Sensitive:** controls who is "owner" (highest privilege). Application must stay a separate owner-approved gate (this package's D1 in `OWNER_DECISION_REGISTER_STAGE5B.md`).
* Path: (1) owner re-reads the candidate and prerequisites; (2) rehearse on a hosted-shaped branch DB with real prerequisite tables (`users` shape from hosted); (3) approval; (4) apply additive migration incl. bootstrap procedure for the existing superadmin; (5) verify snapshot, then flip behaviour. Until then keep `OWNER_STORE_MODE` as is; do **not** apply partially (the backend's fail-closed logic makes a half-installed store dangerous).
* No git-history search was needed beyond locating the candidate; deep `git log -S` on the device timed out (slow Windows mount) and is recorded as NOT RUN.
