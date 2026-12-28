# Dealer inventory incident — targeted correction and production handoff (2026-12-28)

## Findings from a read-only production data audit

- No inventory records were deleted by the dealer command-centre redesign. The reported screen was a platform administrator's account displaying an owner-only dealer workspace. That account has no listings. The store which actually owns the 12 published vehicles has an approved dealer account, 12 available non-deleted listings, and two separately soft-deleted historical listings. Original IDs, listing numbers, ownership, statuses, prices and photo references remain intact. The 12 active listings all have a positive price and image records. There are no active team memberships linking the reported account to the listing owner.
- The inventory-owning business has no live auctions, leads, released escrow sales, payouts, marketing campaigns, finance applications, reviews or vehicle inspections in the audited records. Its team history includes one historical membership, none active. This is a data audit, not proof every production write flow functions.
- The API runtime was observed on commit `8ae19ae2a19605dcaede695a7df6b5b41887ec70` with automatic deployment disabled. It was not the redesign main baseline `934ba22b8b37d7f7896902aa1eb4819e9437dbca`. The live leads table also lacks later CRM columns (including lead_revision and follow_up_at). Read-only pg_proc audit confirms six required RPCs are absent: kayard_dealer_leads_page, kayard_dealer_lead_edit, kayard_dealer_customers_page, kayard_dealer_customer_timeline, kayard_dealer_reputation_page, and kayard_dealer_review_action. The existing listing lifecycle, publication and dealer verification RPCs are installed. Do not assume the latest frontend and backend/data schema are aligned.
- No production data, roles, memberships, ownership, deployment settings, or schema were changed. Do not recreate records, copy the other dealership's data, bypass approval, or undelete historical records to make the dashboard count match.

## Targeted source corrections

- Owner dashboard mounts only for an authenticated dealer account. Non-dealers see account mismatch guidance and a permitted admin listing link or team workspace entry, not owner data or zero-filled KPIs.
- Command-centre, legacy dashboard and inventory reads require a resolved dealer identity after the existing delegation middleware. Personal team members still require an active, permission-bearing membership. General administration paths remain unchanged.
- Shared own-listings API checks the response envelope and collection shape; errors cannot silently become an empty collection. Inconsistent summaries cannot mask valid non-empty owner records or falsely announce first-vehicle empty state. A refresh reconciles the two sources.
- Owner inventory and summary are re-read once per return to inventory/overview (one existing refresh boundary, not a duplicate effect), and the duplicate screen reader update is suppressed in the split support panel.
- Relevant tests cover the account mismatch, actual owner rows, false-empty responses, mismatched summary, and route isolation/authorized delegation.

## Production continuation / release gate

1. Keep the existing published inventory and historic records unchanged. Use the correct approved owner session or an explicitly invited personal team member. The platform administrator's listing review belongs in the admin inventory.
2. Reconcile the deployed backend revision, production migrations and RPC contracts with the exact main revision before deployment. Specifically reconcile migrations 20261226010000_dealer_leads_centre.sql, 20261226020000_dealer_customers_centre.sql, and 20261226030000_dealer_reputation_centre.sql (do not blindly apply; verify migration history and dependencies). Check lead, customer, reputation, inspection, marketing, team, listing lifecycle, auction and financial API contracts. Back up and validate migration effects in disposable staging first.
3. Validate an authenticated owner and a second isolated dealership against the actual API and browser: inventory count and original IDs, photo delivery, listing view, verification, all tabs/settings, permission enforcement, no cross-tenant leakage, and all mutation workflows in a safe environment. Verify public listings/photographs load; prove draft/deleted rows are not public.
4. Update/verify the runtime deployment intentionally. Do not certify complete or claim a production correction on the basis of source tests and database counts alone.
