# Phase 3A consolidated follow-on — inherited validation and integrity corrections

**Parent:** PR #334, `cbe252fae085b410841278d3b100b90657424122`; parent tree `a4235442c177cd721563692e590f8588e54a8a58`.
**Required base:** `54af3e6a8c55aae4ec11c6960ab5dbc9783f9251`.
**Status:** Draft correction only, not a release certificate. Different head requires explicit authorization.
No production database, deployed service, main branch or external provider was modified.

## Corrected root causes

| Endpoint or boundary | Root cause | Correction |
|---|---|---|
| Lead archive/hot/detail/timeline | Legacy UUID validator omitted leadId; missing errors swallowed as 500 | Recognize and validate lead UUID; preserve expected not-found response and tenant boundary; unexpected persistence failures remain failures |
| Staff code | Undefined property omitted from RPC JSON, no local validation | Normalize 2–8 ASCII letters/digits; reject invalid types and empty code without invoking RPC |
| Staff code / staff number | First setting insert could race first number allocation and overwrite an issued prefix | Conditional conflict update on the authoritative staff counter row; preserve service-only RPC grants |
| Escrow accounts POST/PATCH/DELETE | Unvalidated values, missing rows and referenced rows threw untyped errors; PATCH reset flags | Validate bank-only KES account and field types, preserve omitted fields, precise 400/404/409; real storage errors remain errors |
| Escrow custody reference | Existing ON DELETE SET NULL foreign key could silently erase custody attribution when a reference was added concurrently | Replace FK with ON DELETE RESTRICT; no row deletion or historical rewrite |
| Auction admin end | Missing vehicle reached atomic settlement and became 500 | Authorized lookup before canonical close; no settlement logic changed |

Seven explicitly corrected endpoint exceptions have been removed from `35_known_5xx.json`. This is not a blanket suppression of 5xx.
The next mandatory journey must fail if any of those seven returns 5xx.

## Local evidence

- Focused Jest: 4 suites, 85 assertions passed (employment lifecycle, escrow account validation, legacy lead controller persistence and lead create authorization).
- Fresh disposable PostgreSQL 17 + PostgREST: 275/275 migrations and security contract applied; real HTTP journey 82: 26/26; journey 83: 27/27.
- Journey 83 proves staff code validation, normalized persisted codes, owner/other-tenant protections, concurrent first allocation/prefix change, client RPC denial, escrow account validation, preservation of omitted flags and leading zeroes, FK refusal and retained custody link, and auction-admin missing-record/unauthorized responses.
- The first targeted run lacked Redis because the local executable could not locate its shared library. Its HTTP/SQL evidence is scoped only to those journeys. The broader matrix rerun uses a corrected Redis executable wrapper; it is not yet certified at the time this document is written.
- Full candidate-specific CI, CodeQL, Public HTML, DB journeys, actual browser screenshot inspection and source-tree comparison are required again before any merge.

## Unresolved release blockers (not passed)

In the previous exact-parent isolated matrix, 194 baselined 5xx remained. Seven corrected exceptions have focused evidence; the new complete matrix must prove their absence. Other inherited exceptions remain explicit, including provisioned/optional admin and integration modules. They require route-specific analysis rather than conversion of legitimate dependency failures to 400 or suppression of error responses.

In particular:
- Legacy conversion-funnel handlers still use incompatible legacy model construction/save operations and track user-submitted financial stages without authoritative purchase verification. A dedicated canonical event/tenant-scope correction is required before counting those metrics as verified.
- Escrow Operations reconciliation passes a noncanonical report name and string time window to a service expecting dates. Requires a validated manual reconciliation request contract and meaningful transaction fixtures; do not create empty "success" reports.
- External provider test evidence and inherited release blockers remain mandatory. No production connection or provider provisioning was attempted.
- Phase 3B #332 is not yet reconciled against a certified main. Do not begin Phase 3C or merge Phase 3B until consolidated Phase 3A is officially certified and verified after squash.

Neither passing focused journeys nor the presence of known exceptions constitutes full certification. No merge authorization for a changed SHA is assumed.
