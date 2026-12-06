# KAYARD Stage D3 — Current-HEAD Caller Reconciliation (2026-12-06)

Search performed on the device repository at HEAD `ec490256ae3562ef1dfdb73c57e3d3a6b861b408` (branch `r18-mobile-nav-closure-v2`), read-only grep over `backend/` (`*.js`, excluding `node_modules`) for the 44 missing-function names plus `kayad_listing_manually_sold`. The device mount is slow; `src/` and `supabase/` were **not** searched in this stage (timeout), so frontend or edge-function callers, if any, are unverified.

## Result
32 backend files reference at least one of the 44 names (13 in `backend/tests/`, 19 non-test). Confirmed callers of the six operationally critical chat functions:

| Function | Caller at HEAD |
|---|---|
| kayad_append_chat_message_idempotent | backend/controllers/chatController.js:307 |
| kayad_claim_chat_outbox | backend/services/chatOutbox.service.js:63 |
| kayad_chat_notification_exists | chatOutbox.service.js:62 |
| kayad_finish_chat_outbox | chatOutbox.service.js:34 |
| kayad_chat_outbox_stats | chatOutbox.service.js:72 |
| kayad_purge_chat_outbox | chatOutbox.service.js:86 |

Other non-test callers of missing functions: `controllers/escrowController.js:414` (`kayad_complete_escrow_refund_atomic`), `utils/atomicTransactions.js` (`kayad_start_scheduled_auction_atomic` :141, `kayad_settle_auction_winner_payment_atomic` :166, `kayad_default_auction_winner_atomic` :179), `utils/reconciliationIssues.js` (`kayad_reconciliation_issue_rows`), plus auction services (`auctionSettlement`, `auctionWallet`, `auctionDealerRefund`, `auctionFinancialIntegrity`, `auctionEngagement`, `bidSecurityService`, `privateSellerAuction*`), `garage`, `professionals`, `inspection/services/organizationService.js`, `controllers/inspectorApplicationController.js`, `services/support/supportCase.service.js`. Per-file/per-function mapping for these was not produced in D3 (only the file list and the chat/escrow/auction lines above).

`kayad_listing_manually_sold`: no backend caller found (confirmed at HEAD in `backend/`; only the two trigger functions on hosted reference it).

## Interpretation
- Hosted API logs (24 h) show 404s only for `kayad_owner_snapshot` (227) and `kayad_claim_chat_outbox` (19); no other RPC returned 4xx/5xx. So the other missing functions (auction, escrow refund, support, garage etc.) are **latent**: they are referenced by code but not called in that window, or hosted traffic is too low. Their absence will surface as 404 when the features are used.
- Compared with the 20261124 snapshot used in D2: the chat functions and their callers are unchanged in name. A line-by-line diff of caller changes between the snapshot and HEAD was **not** performed.
- No new callers of hosted-only functions were searched in D3 (the search was for the 44 missing names).

Status: PARTIAL. The remaining per-function mapping, `src/` and `supabase/functions` searches are open.
