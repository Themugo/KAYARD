# 07 — Journey runner and rate-limiter fixes

**Cause.** Journeys share one disposable backend and one client IP. The invitation limiter (40 per 15 min per IP) and other per-IP limits accumulated across journeys 21/22/23/25/26/29/30, producing 429s (`INVITATION_RATE_LIMITED`) that are not product defects. Whole-suite runs failed in 7 journeys although each passed alone.

**Fix (test-only; production untouched).**
* `ci/db-journeys/run.sh` backend env now sets `INVITATION_RATE_LIMIT_MAX=100000` for the **disposable** backend only, alongside the already-present `AUTH_RATE_LIMIT_MAX`, `RATE_LIMIT_MAX`, `PAYMENT_RATE_LIMIT_MAX` overrides. Production defaults in `backend/middleware/rateLimiter.js` are unchanged (40/15 min).
* `run_j` flushes the **disposable loopback Redis** (port 6391) before each journey (`KAYARD_CI_ISOLATE_LIMITERS=0` disables). No reset endpoint was added; no production limiter was weakened.
* Limiter behaviour itself remains covered by its own unit tests (not changed).

**Journey 18 corrected.** It asserted a sales agent's attention queue held only enquiry/offer/draft ids. The real queue (unchanged `buildAttentionQueue`) also carries `pending-listings`, `auctions-ending-soon`, `auction-outcomes`, because a sales agent legitimately has inventory + leads + auctions access. The check now allows exactly the ids belonging to granted sections and still fails on any other id (finance/team items) — a stricter, accurate contract, not a weakened one. Evidence it was a stale expectation: the same code passes the other 20 checks, and finance/team remain denied by the access-map checks in the same journey.

**Results.** Full suite, fresh stack, run 1 (R13 final code): see 10. Includes 51 journeys; the three new ones are 40, 41, 42.
