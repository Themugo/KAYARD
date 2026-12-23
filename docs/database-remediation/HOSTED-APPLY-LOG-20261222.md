# Hosted apply log — 2026-12-22

| # | Migration | Result |
|---|---|---|
| 1 | 20261214100000_unverified_account_lifecycle | NOT APPLIED. The Supabase connector asked the owner to confirm the production schema change; the prompt got no answer within 120 s and timed out. Verified afterwards: hosted has no `email_bounced_at` column and no lifecycle functions; latest hosted version is still 20261212044325. Nothing changed on hosted. |
| 2-7 | 20261215100000, 20261220120000, 130000, 140000, 150000, 160000 | Not attempted yet (waiting for the confirmation above). All pass in the local hosted-shaped rehearsal. |

Live evidence that the rename is urgent (Supabase edge logs, last 24 h): the running backend calls `kayard_*` RPCs that hosted does not have — `kayard_rotate_refresh_token` (39x 404), `kayard_purge_expired_unverified_accounts` (21x, every 15 min), `kayard_claim_chat_outbox`, `kayard_owner_snapshot` — plus missing tables `error_budgets` (~1,200 404/day), `public_content_documents`, `hero_slides`, `disputes`.
Effect of step 1 once applied: the live 15-minute cleanup job will purge the 3 dead unverified accounts (12-20 days old, no cars, one typo domain `gmai.com`, one pristine pending dealer). Kill switch: `UNVERIFIED_ACCOUNT_CLEANUP_ENABLED=false` on Render.

## Update 2026-12-23 (owner approved: "yes apply")

- Applied to hosted KAYARD KE (ubvgixwhfybbyjuvxboj) via the Supabase connector: `kayard_identifier_rename` (content of `20261220120000_kayard_identifier_rename.sql`, without its BEGIN/COMMIT because the connector wraps a transaction).
- Verified afterwards (read-only SQL): 109 `kayard_*` functions, 0 `kayad_*`, `kayard_apply_dealer_verification_atomic` present, 111 rows in `kayard_identifier_rename_log` (109 functions + 2 triggers), anon/authenticated cannot EXECUTE it, users table unchanged (9 rows).
- Not yet observed: live backend calls to the renamed functions (no traffic since). Recheck edge logs for `rpc/kayard_*` 404s.
- Reason: the live backend approves dealers through `kayard_apply_dealer_verification_atomic`, which did not exist on hosted, so dealer approval would have failed.
- Still NOT applied on hosted: 20261214100000, 20261215100000, 20261220130000, 140000, 150000, 160000 and the feature migrations (see HOSTED-APPLY-PLAN-20261222.csv). The connector history will list this migration under its connector-assigned version, not 20261220120000; `tools/apply_hosted_migrations.sh` must treat 20261220120000 as already applied.
