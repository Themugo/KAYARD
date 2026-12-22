# KAYARD.KE service-provider audit: registration to payout

Scope: registration, onboarding and approval, business configuration, availability, a personal account's request and booking,
payment, assignment, execution, report, review/acceptance, earnings, settlement, disputes, notifications and the garage flow.
Method: a new journey (`ci/db-journeys/70_provider_business_lifecycle.mjs`, 83 checks) drives the REAL API against a REAL database
from registration to payout, with five accounts (admin, business owner, inspector, customer, outsider) and a second business for isolation.
Only the M-Pesa callback is simulated (the admin payment route calls the same database function the callback calls).

## Gaps found and fixed

| # | Severity | Gap | Fix |
|---|---|---|---|
| 1 | Critical | **Cross-tenant data exposure.** `db.find` was aliased to `findAll(table, options)`, so every filter in ~25 inspection queries was dropped and the query returned every row (provider booking lists, customer bookings, earnings, transactions, settlements, reviews, slot conflicts). | Adapter rewritten so filters, sort, skip and limit are applied. Regression test over the real adapter; journey checks T1-T8 prove two businesses and two customers never see each other's data. |
| 2 | Critical | **No way to close a booking except by the provider closing its own job.** Settlement needs `closed`; the customer could not review before that; the provider could self-close and unlock its own payout with no customer acceptance and no dispute window. | Customer review moves the booking to `customer_reviewed`; customer "Accept inspection" closes it; unaccepted bookings auto-close after 7 days; an open dispute blocks both; providers can no longer set `customer_reviewed` or `closed`. Hourly sweep in the server. |
| 3 | High | **A database rebuilt from migrations could not take a payment, open a dispute or review a job.** `settlement_mode`, the dispute functions and `inspection_provider_scorecards` exist only on hosted. | Idempotent capture migration (no-op on hosted). |
| 4 | High | **Providers could not save payout details.** The API accepted `bank_*`, `mpesa_*`, `insurance_*` fields that have no columns (HTTP 500 on any save containing them), so settlements had no destination. | Columns added (private, never in the public projection; journey asserts it); strict validation. |
| 5 | High | **Providers had no way to create or edit packages (the price list).** No endpoint and no screen; the Settings tab pointed to a screen that did not exist. | Package API (create, price change, hide/show; own business only; verified businesses only; max 20) and a Settings panel for packages, opening hours, travel fee and payout details. |
| 6 | High | **Bookings in the past or outside opening hours were accepted**, and the slot list compared times in the server's timezone (hours wrong on a UTC host). | One rule for bookable slots (future, half-hour grid, inside that day's published hours, same-day/weekend switches) in fixed East Africa Time, shared by booking and the slot list. |
| 7 | High | **Provider configuration had no validation** (negative travel fee, malformed hours accepted). | Strict schema; unknown keys (status, commission, lifecycle) refused. |
| 8 | High | **Report scores were unvalidated** (0-100 scale, DB CHECK) so bad input became a 500. | Schema (0-100, at least one score). |
| 9 | Medium | **Admin manual-payment and refund routes had no authentication step** and always answered 401, even for a superadmin. | `requireAuth` added. Refund still fails closed (501) by design, see decisions. |
| 10 | Medium | **Nobody was told anything.** No notification for a new booking, payment, assignment, report, dispute, refund, payout or approval decision. | Best-effort notifications to the right party at each step (never block the money change). |
| 11 | Low | M-Pesa not configured returned a 500 with config detail. | Controlled 503 with a neutral message. |

## Verified working end to end (journey 70)

Registration (not public until approved) -> credential with document -> owner cannot self-verify or self-approve -> approval needs verified
evidence -> owner configures hours/fee/payout -> declares service -> invites inspector -> inspector accepts -> business confirms ->
capacity -> public discovery and slots -> customer books (server-derived price; browser price ignored; double booking refused) ->
payment (idempotent, commission server-side) -> provider confirms only after payment -> assigns approved inspector -> inspector worklist ->
status chain -> report -> only the customer can read it -> review -> acceptance -> earnings/transactions -> settlement (idempotent, arithmetic checked) ->
admin payout -> dispute -> refund endpoint fails closed -> auto-close and dispute interplay.

## Owner decisions still open (not changed)

1. **Refunds.** Inspection refunds return 501 on purpose until a payment-provider refund can be confirmed. A customer who pays and is then
   not served cannot be refunded through the product. This is the biggest remaining business gap.
2. **Garage jobs take no payment on the platform** (estimate, accept, work, complete, no charge, no commission). Confirm that is intended.
3. **Dispute resolution** runs through the admin approval functions, which also exist only on hosted (wider drift: 25 functions); a
   rebuilt database lacks the admin control plane. A separate capture of those is recommended.
4. `backend/inspectionBusinessCenter/` (analytics, engineer and report-review services) is not mounted.
5. ~~Commission had no UI~~ Resolved by the fee-terms work below.

## Deploy notes

New migrations (all idempotent, each with a rollback in `supabase/rollbacks/`), in this order, **before** the two rename migrations:

1. `20261220100000_capture_inspection_hosted_only_objects.sql` (no-op on hosted)
2. `20261220105000_inspection_booking_closure.sql` (replaces the review function; adds close and auto-close)
3. `20261220110000_inspection_provider_payout_details.sql` (adds 7 nullable columns)
4. `20261220115000_inspection_provider_fee_terms.sql` (fee-terms table, fee quote, payment and settlement functions re-created)
5. then `20261220120000_kayard_identifier_rename.sql` and `20261220130000_kayard_custody_and_asset_path_rename.sql` as before (still last).

Migrations 2 and 3 use the old `kayad_` function spelling on purpose; if the rename migration were applied first they would recreate old-named
copies. Keep the order. Deploy the backend only after migrations 1-3 are applied (the API now calls the close function and reads the payout columns).
Nothing here was applied to hosted by me; hosted was only read (SELECT).

## Platform fees, admin read-only, provider-set rates (2026-12-20)

**Who does what.** The account owner operates the business and sets their own prices (packages, travel fee, hours). Admins and superadmins
**monitor** (read) but can no longer operate a provider business: every write behind `requireProviderOwnership` now answers 403 `ADMIN_READ_ONLY`.
The platform's own levers stay under `/api/admin`: governance decisions and, new, fee terms.

**Fee terms.** Per provider, admin-set, append-only history (`inspection_provider_fee_terms`, update/delete refused by trigger):
- *Per deal*: percentage (0-50) and/or flat fee, optional minimum and cap, never above the booking amount.
- *Per account*: monthly amount, **recorded only** (nothing is deducted or collected until provider billing exists; the API says so).
- Optional future effective date. No terms yet: the previous 15% default (or the provider's legacy rate) still applies.
- The fee is **snapshotted into the booking's commission transaction at payment**. Settlements now sum those snapshots, so a later change never
  rewrites a paid booking (before this, a settlement recomputed from the provider's current rate).

**Authority.** New delegated permission `provider_fee_manage`: held by nobody by default, **not by superadmin**, only by the owner or an admin it is
assigned to one by one. `requirePermission` no longer lets a superadmin skip delegated-only permissions. Every change needs a reason (10+ characters),
is audit-logged, and notifies the provider. Any admin can read terms and history.

**Screens.** Admin > Businesses > a business: "Platform fees" (terms, scheduled changes, history, and the form only for permission holders).
Provider > Settings: a read-only "Platform fee" card and "you receive about KES X" next to each package.

**Verified.** Journey 71 (37 checks: permission gate, validation, snapshot and settlement arithmetic, admin read-only, scheduled change, per-account
record-only), journeys 33/35/44/46/49/70 still pass, new jest and vitest tests. **Not verified:** nothing was applied to hosted; the browser views
of the two new screens were not opened in a browser.
