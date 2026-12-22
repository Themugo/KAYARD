# Hosted apply log — 2026-12-22

| # | Migration | Result |
|---|---|---|
| 1 | 20261214100000_unverified_account_lifecycle | NOT APPLIED. The Supabase connector asked the owner to confirm the production schema change; the prompt got no answer within 120 s and timed out. Verified afterwards: hosted has no `email_bounced_at` column and no lifecycle functions; latest hosted version is still 20261212044325. Nothing changed on hosted. |
| 2-7 | 20261215100000, 20261220120000, 130000, 140000, 150000, 160000 | Not attempted yet (waiting for the confirmation above). All pass in the local hosted-shaped rehearsal. |

Live evidence that the rename is urgent (Supabase edge logs, last 24 h): the running backend calls `kayard_*` RPCs that hosted does not have — `kayard_rotate_refresh_token` (39x 404), `kayard_purge_expired_unverified_accounts` (21x, every 15 min), `kayard_claim_chat_outbox`, `kayard_owner_snapshot` — plus missing tables `error_budgets` (~1,200 404/day), `public_content_documents`, `hero_slides`, `disputes`.
Effect of step 1 once applied: the live 15-minute cleanup job will purge the 3 dead unverified accounts (12-20 days old, no cars, one typo domain `gmai.com`, one pristine pending dealer). Kill switch: `UNVERIFIED_ACCOUNT_CLEANUP_ENABLED=false` on Render.
