# Admin dashboard audit (2026-12-17 12:53)

Scope audited: admin navigation (8 groups, ~35 destinations), command centre, listing/dealer/application pages, settings, modals; compared with the saved governance and dealer-independence rules.

## Already aligned (verified by reading code; no change)
- Dealer decisions: approve / reject / request information / suspend / reinstate only. No admin hard-delete of accounts, no admin reset or resubmit of a dealer application, no "Invitation Only" preset, no recurring or re-approval language anywhere in admin.
- Admin Listings page states that listings self-publish and moderation is for safety. Listing settings default to free listing for approved dealers; the "listings locked" switch stays as platform enforcement.
- Backend: approved dealers publish directly (see dealer report).

## Changed
1. **Modals (all admin pages).** New `useAdminModalBehavior` in `AdminLayout`: Escape closes the top-most modal through its own Close button (page "saving" guards still run), panels get `role="dialog"`, `aria-modal` and a name from their heading, focus moves in on open and returns to the opener on close. Covers ~10 modals that had none (Transactions, Auctions, Bids, Moderation, Staff create/edit, Staff permissions, etc.) without touching their markup.
2. **Listing Moderation page** no longer presents as an approval queue: title "Listing Moderation", a policy note (listings publish themselves; use this for reported/unsafe/fraudulent listings and older held records), filter labels "Held for review (older records)" and "Live".
3. **Command centre wording:** "Approval Workflows" -> "Review Queues"; "Vehicle Listings" -> "Listing Safety"; "Recent Vehicle Submissions" -> "Recent Listings"; accessible names say "review queue".
4. Tests/validators updated to the new wording (none weakened). New test: `AdminModalBehavior.test.tsx`. New harness `ci/image-visual/capture-admin.mjs`.

## Verified / Not verified
VERIFIED: tsc clean; frontend 266 files / 2,344 tests pass; validators = the 13 known failures; admin dashboard renders at 390px with no overflow (mock data).
NOT VERIFIED: no real admin API data (mock shapes triggered the "unavailable" banners, which is the intended degraded state); the modal behaviour was tested in jsdom, not on every page by hand; admin pages other than the dashboard were not visually audited; backend suites not re-run (no backend change).

## Recommendations (not done)
- The dashboard has three overlapping navigation blocks (Quick Actions, Marketplace lifecycle shortcuts, sidebar) and three notices about the same data-source state; merge into one shortcut block and one status line. Needs owner approval because many tests and validators pin them.
- Header logo image still reads "PREMIUM VEHICLE MARKETPLACE" (image asset).
- Admin console has ~45 pages; a page-by-page visual pass with real data is the next step.
