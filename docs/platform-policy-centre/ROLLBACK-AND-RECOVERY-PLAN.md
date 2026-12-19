# Rollback and recovery (stage 2)
- Code: revert the squash-merge commit.
- Migration `20261218120000_escrow_release_terms.sql` (NOT applied anywhere): additive column `escrows.release_terms`, helper function, and in-place rewrite of two functions via `pg_get_functiondef` string replacement that aborts if the expected text is absent. Rollback: `supabase/rollbacks/20261218120000_escrow_release_terms.down.sql` restores the funding function and drops helper+column; the purchase-settlement function must be restored by re-applying `20261009130000`. Dropping the column loses recorded terms.
- Existing escrows are never modified by the migration (0 exist on hosted at time of audit).
- Permissions: removing `dealer_application_*` from `granted_permissions` revokes immediately. Reverting code returns approval to the old `dealerDecisionAuthority` behaviour (admins could approve again).
