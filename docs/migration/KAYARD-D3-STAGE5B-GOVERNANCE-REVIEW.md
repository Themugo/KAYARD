# KAYARD Stage D3 — Stage 5B Owner Governance Review (2026-12-06)

**Not applied to hosted production.** Candidate: `runbooks/stage5b-owner-governance-20261019/migration-candidate/20261019120000_stage5b_owner_governance_CANDIDATE.sql` (333 lines, md5 `aa5021df35ad97fa83870aa4bb9d2ea4`) with `ROLLBACK_CANDIDATE`.

## Contents (from source)
- Tables: `owner_memberships`, `owner_invitations`, `owner_membership_events` (append-only via BEFORE UPDATE/DELETE and TRUNCATE triggers raising 42501), `owner_bootstrap_state`. `REVOKE ALL` from PUBLIC/anon/authenticated/service_role then `GRANT SELECT` to service_role, so all writes go through the functions only.
- Eight `kayad_owner_*` functions: `snapshot`, `issue_invitation`, `resend_invitation`, `revoke_invitation`, `accept_invitation_atomic`, `revoke_membership_atomic`, `bootstrap_close`, `log_event` (plus helpers `usable`, `usable_count`, `event`, `events_immutable`).
- SECURITY DEFINER with `search_path = public` on the seven mutating/read functions; EXECUTE revoked from PUBLIC/anon/authenticated and granted to service_role.

## Review points
| Area | Finding |
|---|---|
| Authorization | Spot-read of `kayad_owner_revoke_membership_atomic`: it takes a global advisory lock, requires `kayad_owner_usable(p_actor)` (actor must be an active, usable owner) before acting, denies and logs otherwise, and revokes the target's sessions (`token_version`, refresh tokens) and pending invitations in the same transaction. Unlike the hosted-only functions this gives an in-body authorization check. The other mutating functions were not each re-read line by line in D3. |
| Last-owner protection | `revoke_membership` computes usable owners after removal and returns `OWNER_LAST_USABLE` if fewer than one, under the advisory lock. Source-read only; the concurrent last-owner race was **not** run. |
| search_path | `public` without `pg_temp`. Recommend `public, pg_temp` (hardening, low risk). |
| Immutability | Events table cannot be updated, deleted or truncated by normal roles. The table owner could still drop the trigger. |
| Tenant isolation | Owner governance is platform-level (not per tenant); tables are not exposed to client roles. |
| Fallback | `ownerRegistry.service.js` treats PGRST202/42883 (function missing) as "store not installed" and uses the legacy environment-configured owners. Once the store has been seen, a later failure fails closed. Confirmed from source. |
| Why 227 × 404 / 24 h | The backend polls `kayad_owner_snapshot` roughly every 5 s TTL window; hosted has no such function, so each poll 404s. It is harmless: the fallback is the intended behaviour. Applying the migration would stop the 404s and activate the DB store with `bootstrap: open`. |

## Disposable rehearsal
Applied cleanly on `rehearsal_f` (clone of the full chain). `kayad_owner_snapshot()` returned `{"owners": [], "bootstrap": "open", "installed": true, "pending_emails": []}`. Not run in D3: invitation issue/accept/revoke flows, last-owner race, rollback execution.

## Recommendation
Safe to **rehearse** (done once). Do not apply until owner authorizes. Recommended split, to reduce blast radius and enable staged rollback:
1. Tables + immutability triggers + grants (no behaviour change).
2. `kayad_owner_snapshot` + helper functions (backend flips from legacy to DB mode and needs an owner seeding plan).
3. Mutating functions (invite/accept/revoke/bootstrap_close).
Before step 2, the first-owner seeding procedure must be decided, because the backend fails closed after it sees the store.
