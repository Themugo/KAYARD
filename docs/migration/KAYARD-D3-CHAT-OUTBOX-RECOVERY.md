# KAYARD Stage D3 — Chat Outbox Recovery (2026-12-06)

**Not applied to hosted.** Migration source: `supabase/migrations/20261011100000_chat_message_outbox.sql` (214 lines), building on `20261010193000_chat_message_idempotency.sql` and `20261011091000_chat_idempotent_append_ordering_and_replay.sql`.

## Hosted state (read-only)
Hosted has `chats`, `notifications` and the older `kayad_append_chat_message`, `kayad_mark_chat_seen`, `kayad_get_or_create_inspection_chat`. It has **no** `chat_message_outbox`, **no** `chat_message_idempotency`, and none of the six outbox-chain functions. `chats` has 1 row.

## Why `kayad_claim_chat_outbox` failed 19 times
`backend/services/chatOutbox.service.js` (current HEAD) calls `kayad_claim_chat_outbox` from a worker that ticks every 15 s. The function does not exist on hosted, so PostgREST returns 404. The service has a `disabledReason` guard that logs "schema not migrated" and idles the worker; that is the likely reason the count is 19 per 24 h and not ~5,700 (one per 15 s tick). This explanation is an inference from the code; where `disabledReason` is set was not traced. The same worker also calls `kayad_chat_outbox_stats`, `kayad_finish_chat_outbox`, `kayad_chat_notification_exists`, `kayad_purge_chat_outbox`. `controllers/chatController.js` line ~307 calls `kayad_append_chat_message_idempotent`; this one produced no 404 in the 24 h window (probably no sends, or a fallback path), so it is not evidence either way.

## The six functions (source, as in the migration)
| Function | Access | Behaviour |
|---|---|---|
| kayad_append_chat_message_idempotent | INVOKER, service_role only | Locks the chat row (`FOR UPDATE`), requires sender in `participants`, blocks if `isBlocked`, empty text rejected, replay with same key returns the stored message, same key with different payload raises `CHAT_IDEMPOTENCY_KEY_REUSED`; inserts message, idempotency row and outbox row in **one transaction**. |
| kayad_claim_chat_outbox(limit,lease,min_age) | service_role | `FOR UPDATE SKIP LOCKED` claim, sets processing + lease, attempts+1; reclaims expired leases; limit clamped 1..100, lease ≥ 5 s. |
| kayad_finish_chat_outbox | service_role | ok → `done`; failure → `pending` with exponential backoff (15·2^n s, cap 900 s) or `dead` at attempt 8; terminal `done` is never overwritten. |
| kayad_chat_notification_exists | service_role | Duplicate-notification guard (crash after notify). |
| kayad_chat_outbox_stats | service_role | Counts and oldest undelivered age. |
| kayad_purge_chat_outbox | service_role | Deletes `done` rows past retention (min 1 day). |

Tenant isolation / ownership: the outbox stores ids only (no text); RLS is enabled with `REVOKE ALL` from PUBLIC/anon/authenticated, so only `service_role` reaches it. Participant check is inside the append function. The outbox functions do not check message ownership (service role processes all tenants by design; the worker re-reads the chat and message by id and skips if the chat/message is gone).
Auditability: attempts, `last_error`, `processed_at` and `dead` rows retained until purge; no separate audit table.

## Disposable-DB rehearsal (executed in D3 on a clone of the full-chain database `rehearsal_a`)
`KAYARD-D3-CHAT-OUTBOX-TESTS.sql` / `-RESULTS.txt`: **15 of 15 PASS** — atomic message+outbox, idempotent replay creates no duplicates, non-participant blocked, min-age respected, claim → processing/attempt 1, lease blocks re-claim, expired lease reclaimed, failure → pending with backoff and error kept, attempt 8 → dead and never reclaimed, `done` is terminal, purge, and grants (anon/authenticated cannot execute; service_role can; tables inaccessible to client roles). **Concurrency:** 40 events, 4 parallel workers each requesting 40: 40 claimed in total, **0 duplicates**.
Not tested: the Node worker end to end against the migrated disposable DB; notification table writes; hosted `chats` row compatibility beyond the schema listing.

## Recommendation
Safe to **rehearse on the full hosted-shaped clone** (done) and to approve for hosted application as a single additive migration (new table + 5 new functions + replacement of the append function), after owner authorization. Open items: (1) the migration defines `kayad_append_chat_message_idempotent` with `CREATE OR REPLACE`; hosted lacks `chat_message_idempotency`, so the idempotency migrations must precede it in order; (2) rollback = re-apply prior body, drop the outbox functions/table (rows are ids only). Not applied.
