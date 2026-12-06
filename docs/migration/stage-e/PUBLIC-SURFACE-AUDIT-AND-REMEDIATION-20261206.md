# Public surface audit and remediation (2026-12-06, round 3)
Evidence tier: LIVE on a disposable local stack. Hosted Supabase untouched. Status: TESTED, not certified.
Method: listed every route that accepts a write without sign-in and every public GET, then probed each live (journey `backend/tests/journeys/publicSurface.live.mjs`, 26 checks).

| ID | Severity | Gap | Fix |
|---|---|---|---|
| PS1 | High | Contact form could never save a message on a database built from migrations: the `contacts` table was never created, so every submission returned 500. | Migration `20261208170000_contact_messages_store.sql` (idempotent, service-role only). Owner-run; no-op if the hosted table already exists. |
| PS2 | Medium | Contact form accepted unbounded and non-string input, unvalidated emails, no bot trap; the 5-per-hour limit was used up by typos. | Trim/length caps, email check, hidden-field trap, two limiters (5 sent per hour, 30 attempts per hour), admin list capped at 500. |
| PS3 | Medium | Vehicle view counter inflated by anyone: 30 anonymous page loads added 30 views (feeds "Most viewed", sorting and seller analytics); the seller's own views counted; the Redis branch never ran. | One view per visitor per vehicle per 30 minutes (shared `visitorDedupe.js`, also used by ad events); seller and staff views never counted. |
| PS4 | Medium | `/api/dealer-health-score/*` public endpoints returned 500 (no table, missing model helpers; no screen uses them). | Return 400 for a bad id and 503 `HEALTH_SCORES_NOT_AVAILABLE` instead of 500. The feature itself still needs a schema (owner decision). |

Verified clean: 14 public GET endpoints carry no PII keys; public auction bids use the bidder tag only; payment and communication webhooks are IP/signature protected.
Open: the health-score scheduler still logs a nightly error until its schema exists; funnel `trackView` is per signed-in user only (low).
