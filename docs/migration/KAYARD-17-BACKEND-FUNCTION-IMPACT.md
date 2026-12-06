# KAYARD-17 — Backend function impact (Stage D6)
Evidence: hosted catalog + Supabase API edge logs (24 h window, read-only, queried this session) + literal search of `backend/**/*.js` for `rpc("name")`.

## Headline
116 distinct function names are called by the backend. **52 do not exist on hosted.** 44 of those exist in local migrations that were never applied to hosted; 8 `kayad_owner_*` have NO source in any migration. Permission-only failures are a separate, smaller group.

## A. Missing on hosted — cannot be fixed by grants
| Group | Functions | Source |
|---|---|---|
| Owner governance (8) | kayad_owner_snapshot, _log_event, _issue_invitation, _resend_invitation, _revoke_invitation, _revoke_membership_atomic, _accept_invitation_atomic, _bootstrap_close | NO local source (UNKNOWN_ORIGIN) |
| Chat outbox (6) | kayad_claim_chat_outbox, _finish_, _purge_, _chat_outbox_stats, _chat_notification_exists, _append_chat_message_idempotent | 20261011100000_chat_message_outbox.sql |
| Wallet / auction security / engagement (16) | wallet_request_withdrawal/withdrawal_result, auction_refund_to_wallet, auction_request_refund, settle/forfeit/reconcile_auction_security_hold(s), default_auction_winner, dealer_mark_hold_refunded, complete_escrow_refund, settle_auction_winner_payment | local migrations |
| Garage / support / professional / psap / vcc / org / reconciliation (22) | listed in `dependency/KAYARD-17-backend-rpc-missing-on-hosted.txt` | local migrations |
### Observed in logs (last 24 h, API edge logs)
`/rest/v1/rpc/kayad_owner_snapshot` 227 × HTTP 404; `/rest/v1/rpc/kayad_claim_chat_outbox` 19 × HTTP 404 (earlier observation 225 / 19). No other RPC returned a 4xx/5xx in the window.
### Impact and remediation
- `kayad_owner_snapshot` (+7 siblings): the owner-governance feature is broken on hosted (every snapshot call fails). Source for these functions is not in the repository; before any fix, obtain their definitions from wherever they were authored (owner/previous commit/backup). Do NOT write them from scratch. Proposal: locate source → forward migration → rehearse → approve.
- `kayad_claim_chat_outbox`: function exists in local migration 20261011100000 but its table/functions were never applied. Proposal: rehearse that migration on a hosted-schema-shaped scratch DB, review, then request approval as an additive migration (table + functions + service_role-only grants).
- Other missing groups: backend features calling them presumably fail whenever used; none appeared in the 24 h window (not called, or errors not 4xx). Treat as dormant until usage is confirmed.

## B. Exist on hosted but service_role cannot EXECUTE (7) — permission failures
| Function | Backend caller (earlier audit: dealerSubscription.service.js, adminRoutes.js, improvementService.js; per-function line mapping not re-verified) | Hosted ACL | Local source ACL | 24 h API errors |
|---|---|---|---|---|
| kayad_activate_dealer_subscription_atomic | dealerSubscription.service | owner only | service_role | none |
| kayad_cancel_dealer_subscription_atomic | same | owner only | service_role | none |
| kayad_grant_dealer_subscription_atomic | same / adminRoutes | owner only | service_role | none |
| kayad_reactivate_dealer_subscription_atomic | same | owner only | service_role | none |
| kayad_revoke_dealer_subscription_atomic | same | owner only | service_role | none |
| kayad_change_improvement_status_atomic | improvementService | owner only | service_role | none |
| kayad_vote_innovation_idea_atomic | improvementService | owner only | service_role | none |
Severity: dealer subscription paths are MONEY-adjacent (activation after payment, grants, revocations) → HIGH if invoked (they would fail with "permission denied"); no calls in the last 24 h, so currently latent. Remediation: `gate1b/KAYARD-GATE1B-GRANT-SERVICE-ROLE.sql` (service_role only, 7 exact signatures, idempotent, recovery = REVOKE FROM service_role). Rehearsed on a scratch copy with hosted ACLs reproduced: before svc=false, after svc=true, anon/authenticated remain false, idempotent re-run OK (`tests/gate_rehearsal_results.txt`). NOT APPLIED.
Other owner-only functions without service_role: `kayad_offer_settlement_log/open` (internal helpers invoked by definer functions; no grant needed), `update_car_bid_stats` (no literal backend caller), `is_admin`, `rls_auto_enable`.

## C. Gate 1 revalidation (4 client-executable functions)
Hosted ACLs: `kayad_create_lead_atomic`, `kayad_transition_lead_atomic`, `kayad_listing_manually_sold` have NULL ACL (implicit PUBLIC EXECUTE); `kayad_transition_purchase_outcome_atomic` is `{=X/postgres,service_role=X/postgres}` (explicit PUBLIC). The purchase-outcome function is SECURITY DEFINER with no caller check, so any anon/authenticated client can call it through PostgREST. Revoking is still appropriate; the recovery package never re-grants to clients. The four functions were rehearsed (revoke from PUBLIC/anon/authenticated + grant service_role): anon call → `permission denied` after, service_role retained. Backend callers use the service-role client, so compatibility holds (leadService.js, atomicTransactions.js). Still OWNER-APPROVAL only.
`refresh_inspection_provider_starting_price(uuid)`: SECURITY INVOKER, search_path pinned, updates `inspection_providers.starting_price` from active packages; anon/authenticated lack UPDATE on inspection_providers, so a client call fails with permission denied; also invoked by trigger `trg_refresh_inspection_provider_starting_price`. Risk LOW (no effective exposure today); local source revokes it (20261011120000). Keep separate from Gate 1; propose as an optional hygiene revoke (service_role/trigger path unaffected because trigger runs as invoker with table privileges of the writer — verify on disposable DB before proposing).

## D. Gate 1c
WITHDRAWN. Hosted default ACLs (with namespaces): role postgres in public — functions `{postgres=X}`, tables/sequences `{postgres,service_role}`. New postgres-created functions are not client-executable. The exposed functions are exposed because individual migrations (or the platform when functions were created by another role) left implicit PUBLIC EXECUTE, i.e. a per-function problem solved by Gate 1. No replacement proposed.
