# KAYARD D5 — Chat Outbox Migration Plan
Evidence: D3 report [M + source + disposable]. Hosted has `chats` (1 row), `notifications`, and old `kayad_append_chat_message`/`mark_chat_seen`/`get_or_create_inspection_chat`; it has no `chat_message_outbox`, no idempotency table and none of the six outbox-chain functions. `chatOutbox.service.js` ticks every 15 s and calls `kayad_claim_chat_outbox`; PostgREST returns 404 (PGRST202); the service's disabled-reason guard idles the worker [S, D3]. `chatController.js` calls `kayad_append_chat_message_idempotent` (missing) so message send via that path fails with 404 [S, D3 + caller matrix].
## Design (as in migration 20261011100000, 214 lines) and gaps
- Durable creation: append function inserts message and outbox row in one transaction (D3 test PASS).
- Atomic claim: `FOR UPDATE SKIP LOCKED` (PASS). Lease: ≥5 s, expired leases reclaimed (PASS). Ack: `finish` ok→done; failure→pending with backoff 15·2^n capped 900 s; dead after attempt 8 (PASS).
- Dead letter: `dead` rows retained until purge; add an operator procedure to requeue after fix (spec).
- Duplicates: idempotency key unique with payload hash (`CHAT_IDEMPOTENCY_KEY_REUSED`); notification-exists guard for crash-after-notify.
- Concurrent workers: SKIP LOCKED; two-worker concurrency test: NOT RUN.
- Tenant isolation: outbox stores ids only; RLS enabled; REVOKE from PUBLIC/anon/authenticated; participant check inside append. Gap: outbox functions do not verify message ownership (service role processes all tenants) — acceptable for a system worker if the service key is protected [S].
- Delivery status: add per-recipient delivery state if product needs read/delivery receipts (DEC-B9); not in migration.
- Monitoring: `kayad_chat_outbox_stats` (count by status, oldest undelivered age). Alert thresholds recommended: oldest pending > 120 s, any dead rows, claim error rate.
## Staged plan
1. Rehearse on a fresh clone of hosted shape (D3 did a full-chain clone; repeat against hosted-parity schema): Node worker end-to-end — NOT RUN.
2. Apply additive migration (new table + 5 functions) before replacing the append function; worker stays idle until the function exists. 3. Replace append function inside the same migration only after (2) is verified. 4. Enable worker. Rollback: drop new objects; restore preserved `kayad_append_chat_message`. Forward recovery: pending outbox rows can be marked dead and replayed. Locking: new objects only; replacing a function takes a brief catalog lock. Not applied to hosted.
