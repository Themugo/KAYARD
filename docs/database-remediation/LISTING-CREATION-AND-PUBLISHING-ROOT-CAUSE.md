> **Evidence rule.** Everything marked LOCAL was executed in a sandbox on a fresh PostgreSQL 16 replay. Everything marked HOSTED is **BLOCKED / UNKNOWN**: the sandbox cannot reach Supabase (DNS fails; the HTTPS proxy returns 403 for the project host), so the hosted database was **not inspected** and nothing below claims otherwise.

# Listing creation and publishing: root cause
Two independent causes, both addressed in code; one needs a production migration decision.

1. **App rule looser than DB guard (fixed in code earlier).** A dealer the app considered allowed to publish could be refused by `gov__cars_publish_guard` (needs `users.status='approved'` and `access_state='active'`), giving a 500. The app now mirrors the DB rule (`dealerMayPublishInDatabase`) and saves a private draft instead.
2. **Hosted schema is behind (your `…-42703` reference).** `42703` = undefined column. The redeployed backend carries fix 1, so the remaining failure is a missing column on hosted. **Not confirmed which one** (hosted not reachable from here).

## Changes in this build
- Schema-drift errors (`42703, 42P01, 42883, PGRST202, PGRST204, PGRST205`) now return 503 `LISTING_SCHEMA_OUT_OF_DATE` with the quote reference and a calm message; entries are kept.
- New `GET /api/admin/listing-readiness` (admin) probes each required column/function and names the missing item and migration file. Read-only.
- Regression tests lock the table and verify each named migration file really contains the column/function.

## Fix path (needs owner approval; see PENDING approvals)
Run the probe, apply only the missing listing-chain migrations in order, then re-check `/listing-readiness`.
