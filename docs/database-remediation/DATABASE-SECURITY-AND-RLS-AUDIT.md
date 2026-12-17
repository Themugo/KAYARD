> **Evidence rule.** Everything marked LOCAL was executed in a sandbox on a fresh PostgreSQL 16 replay. Everything marked HOSTED is **BLOCKED / UNKNOWN**: the sandbox cannot reach Supabase (DNS fails; the HTTPS proxy returns 403 for the project host), so the hosted database was **not inspected** and nothing below claims otherwise.

# Security and RLS
- RLS was not disabled or altered anywhere. No grants were widened.
- New SECURITY DEFINER functions pin `search_path`, are revoked from PUBLIC/anon/authenticated and granted only to `service_role`; mask emails in output and audit.
- `GET /api/admin/listing-readiness`, `/unverified-accounts` and `DELETE /unverified-accounts/:id` require admin/superadmin.
- No secret was printed, stored or committed. Hosted RLS policy state: UNKNOWN (not inspected); run the policy listing in the SQL editor if an RLS review is wanted.
