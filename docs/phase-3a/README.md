# Phase 3A — Dealer Leads Centre

**Certification status: partial; draft only.** This change builds on PR #328 at `aad886a45cb07d516bffaed8171b39761546afc4` (expected main `54af3e6a8c55aae4ec11c6960ab5dbc9783f9251`). Do not merge while that dependency and the following gates are unresolved.

## Scope
- One authoritative dealer-scoped leads table and shared paginated list/pipeline. Search by available customer, vehicle, reference and permitted email fields; stage/source/date/follow-up filters and stable server sorting. Global metrics are separate from the current page.
- Lead details, existing chat reply pathway, activity history, active eligible staff assignment, in-app due/upcoming follow-up scheduling and lost closure reasons.
- Additive PostgreSQL migration with service-role-only RPCs, tenant-scoped assignment, monotonic optimistic revisions and atomic activity logging. Legacy dealer-stage update cannot manually set transaction-controlled states. No lead edit changes a car, payment or escrow. Historical leads remain intact. Completed sales metric counts matched released escrow deals, not arbitrary sold-stage labels.
- Customers and Reputation are unchanged; no new customer profiles, automatic lead scoring, or external reminder delivery is introduced.

## Evidence collected before opening draft
- Frontend targeted tests: 4 suites, 58 passing; TypeScript check passed in the local fixture harness after synchronising the changed components and overview dependencies.
- Backend focused Jest suite: 7 passing.
- PostgreSQL behavioural journey passed using a disposable clone of an earlier migrated database with the new migration: 650 synthetic leads, pagination and counts, cross-dealer isolation, assignment, actor audit, overdue filter, concurrent stale revision, manual sold refusal, required closure reason, no transaction mutation, service role grants. The migration and journey were subsequently packaged for exact-head CI.
- Actual Chromium fixture screenshots at 375, 768 and 1440 CSS pixels: list/detail/reply/pipeline interactions and no horizontal overflow; visually reviewed representative mobile detail, tablet pipeline and desktop list screenshots. Mock HTTP responses were used; this is not an authenticated full-workspace browser certification.
- HTTP journeys 12 and 23 have been updated for revision-protected requests and role/tenant enforcement, syntax checked, but not executed against the full exact-head application here.

## Merge gates
1. Certify and reconcile PR #328 without changing its authorised head/base or bypassing its gates. Repository was configured for squash only; the previous merge-commit requirement needs resolution by the owner.
2. Verify the complete exact-head frontend/backend and security CI, CodeQL, public HTML, all migrations and DB/HTTP journeys (including 12, 23 and 76), permission checks, and actual full-workspace responsive browser evidence.
3. Confirm inherited inventory 300–1000 capacity and scoped bulk actions, auction safeguards, marketing records and truthful metrics, plus all inherited release blockers.
4. Confirm no conflicting head/base changes; obtain evidence for any unavailable gate before marking ready or merging.

No production database modifications, manual deployments or force pushes.
