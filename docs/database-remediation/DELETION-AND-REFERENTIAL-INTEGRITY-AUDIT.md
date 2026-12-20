> **Evidence rule.** Everything marked LOCAL was executed in a sandbox on a fresh PostgreSQL 16 replay. Everything marked HOSTED is **BLOCKED / UNKNOWN**: the sandbox cannot reach Supabase (DNS fails; the HTTPS proxy returns 403 for the project host), so the hosted database was **not inspected** and nothing below claims otherwise.

# Deletion and referential integrity
- `users` is referenced by 39 CASCADE, 71 NO ACTION, 14 RESTRICT and 68 SET NULL foreign keys (LOCAL catalog count).
- Existing superadmin hard delete (`DELETE /api/admin/users/:id`) refuses any dealer organisation and many activity tables by design; unchanged.
- **New:** `kayard_purge_unverified_account` is the only path that removes an unverified signup. It: locks the row; requires `email_verified=false` and role in (user, dealer, individual_seller); scans the catalog for every FK into `users` and **refuses** if any row exists outside `profiles` / `user_auth` / a pristine `dealers` row; deletes in one transaction; writes an audit row with a masked email. LOCAL tests: purge OK; account owning a `leads` row refused (`HAS_DATA:leads`); too-young refused (`TOO_YOUNG`); staff role refused.
- Not changed: no FK was altered, no data deleted in production.
