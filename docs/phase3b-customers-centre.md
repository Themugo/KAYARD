# Phase 3B — Customers Centre

## Scope and authoritative identity

The prior Customers page grouped released escrows only. This phase replaces that
limited projection, not the CRM, user system or settlement workflow. A customer is
an existing buyer UUID with at least one qualifying recorded completed purchase
from this dealership. Identical names/contact details do not merge independent
accounts. No customer table, record creation, manual merges or balance mutation
is introduced.

| Source | Included when |
| --- | --- |
| Released escrow | Dealer is seller, buyer is distinct, escrow is released; gross escrow amount is recorded spend. |
| Direct marketplace | Completed outcome and successful matching buyer/vehicle/amount purchase payment; collected and transferred. |
| Direct auction | Completed reserve-met outcome, paid, collected, transferred, reconciled security, matching successful balance payment or verified zero balance due. Gross winning amount is recorded spend. |
| Escrow-backed outcomes | Represented once by the released escrow; retain matching outcome references. |

Payments reused across qualifying sources are deduplicated within buyer UUID.
Pending, processing or completed refund records exclude the corresponding
purchase. Unverified/off-platform transactions, pending payments, reservations,
auction wins alone and lost enquiries do not qualify. Recorded spend is not
dealer revenue. A missing amount or first completion date is unavailable rather
than zero; the calendar month uses Africa/Nairobi.

## Workspace

- Existing guarded dealer-platform customer routes now use the scoped database
  projection; list and timeline support bounded server-side pagination.
- Search by permitted buyer name/contact, vehicle or reference; filter all,
  repeat or known new this month and sort by purchase date, name, spend or count.
- Totals are unfiltered dealership-wide counts; the directory shows the filtered
  result count. Coverage is a recorded-purchase portfolio, not a claim of a
  complete customer database.
- Profile: qualifying purchases, transaction/outcome references, dealer/buyer
  enquiries, two-party conversation metadata and approved reviews. The existing
  authorised lead conversation is reused when linked. Unlinked conversations
  show metadata only; no new broader messaging or review-mutation access.
- Owners and staff with the existing canChatBuyers capability can read the same
  projection. Others cannot enumerate the directory or probe customer IDs. RPC
  grants are service-role-only. Session key changes unmount pending requests.
- No raw payment receipt, financial credential or unrelated tenant history is
  returned. No production database or provider operation is required.

## Verification and release gate

Run the focused customer backend/frontend tests, typecheck and build. Run the
full existing CI and PostgreSQL journey suite, including journeys 78 and 79
(78 requires 23 and 75 fixtures; 79 requires 78). The latter drives the real
authenticated browser at 320, 390, 768 and 1440 px; review screenshot artifacts
for visual issues rather than treating screenshot creation as a pass. Screenshots
are not committed to source.

This phase is stacked on the exact Phase 3A candidate, not the older main. Before
release, verify Phase 3A's resulting main tree, reconcile Phase 3B onto that
certified main, and certify the exact new candidate including all inherited
release blockers, official CI, CodeQL, Public HTML, PostgreSQL/database and
browser gates. A draft or local test success alone is not merge authorization.
