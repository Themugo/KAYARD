# Dealer self-service audit

Policy: one-time initial approval. An approved dealer lists freely (no per-listing approval), adds staff, and requests featuring. Fraud/safety/compliance enforcement is unchanged.

## Backend (audited, no change needed)
- `sellerMayPublishDirectly`: approved dealer (users.status approved + verification approved/absent) publishes directly; per-listing review is retired.
- `createCar`: status is `available` for approved dealers; `draft` only for non-approved dealers or when the dealer chooses "save as draft".
- `requireApprovedDealer` (team invite/roles): only checks the one-time approval and suspension/ban states, never a recurring approval.
- Featuring: dealers submit a *feature request* (`POST` vehicle request type `feature`, dealerPlatformController); admin decides. Stays a request.

## Root cause of the screenshots
`DealerDashboard.tsx` read `user.dealerApprovalStatus || 'unavailable'`. When the session user lacked that display projection, an approved dealer was shown "We could not confirm your dealer approval status", onboarding wording, and a locked nav, even though the server returned the full command centre (the server only returns the pending shape to non-approved dealers).

## Fix
- New `dealerApprovalResolution.ts`: when the projection is missing, a full server command-centre response (not `onboarding.status === 'pending_review'`) resolves to `approved`. Explicit projections (pending/rejected/suspended/restricted) are never overridden; no data stays `unavailable`.
- `CommandCentreData` typed with `onboarding`.
- Test: `src/__tests__/pages/dealer/DealerApprovalResolution.test.ts`.

## Not verified
- The live Render/Vercel build version; why the projection was absent in that session (hosted reads show clean data and 200s). Hosted data was read-only.
- Legacy `src/pages/dealer/DealerDashboard.jsx` has the same `unavailable` pattern; left as-is (secondary).

## UX polish (09:35 request)
- Menu regrouped by task: Sell (Inventory, Auctions, Marketing), Buyers (Leads, Pipeline, Customers, Reputation), Money & services (Escrow, Payouts, Finance, Inspections), Business (Team, Reports, Settings). Previously nine unrelated items sat under "Sales operations". No section added or removed; URLs unchanged.
- New "What would you like to do?" strip on the dashboard: List a new vehicle, Request featuring (opens the request form at the foot of Inventory), Add staff, Reply to enquiries. It states that nothing waits for approval.
- "Pending Review" inventory label is now "On hold", matching the policy that listings are not approval-queued.
- Team section description says no approval is needed for approved dealers.
- Tests: nav groups, quick actions; validator updated for the resolver.

## Verification
VERIFIED: tsc clean; frontend 265 files / 2,342 tests pass; validators: only the 13 known failures.
UNVERIFIED: no visual/phone check of the new strip or menu (no dealer capture harness); backend suites not re-run (no backend change); DB journeys not re-run.

## Phone check (added 11:47)
New harness `ci/image-visual/capture-dealer.mjs` (Chromium, mocked API, approved dealer with the approval projection MISSING, the exact failing case). VERIFIED at 360 and 390px: no lock banner, no "application is reviewed" wording, four menu groups, no horizontal overflow. Fixes from the screenshots: hero buttons hidden on phones (the quick-actions strip replaces them), quick actions in 2 columns, icons no longer squeezed out at 360px.
Legacy `src/pages/dealer/DealerDashboard.jsx` is imported only by tests (dead code); left in place. The header logo image text "PREMIUM VEHICLE MARKETPLACE" is inside an image asset and still needs replacing by the owner/designer.

## Menu, duplication and sign-out audit (12:17 request)
Live screenshot showed: the OLD menu (so the new build is not deployed there), the locked menu (Inventory + Settings only, i.e. the approval projection was missing), and "Request aborted" in the sidebar.

Fixes
- **Sign-out message.** "Request aborted" was the raw transport error from a failed sign-out. The app still keeps the dealer signed in when the server cannot confirm (a cookie session cannot be cleared client-side), but now says: "We could not reach the server to sign you out, so you are still signed in. Check your connection and tap Sign out again."
- **Leads + Pipeline merged** into one Leads page with a List / Pipeline switch. `?section=pipeline` links and the overview shortcuts still work (alias). Menu is now 14 destinations.
- **Verification status** shown once (sidebar Account status). The copy in Settings, which read the same source, is removed.
- **Overview de-duplicated:** removed the second "Quick actions" block, the hero buttons, the "Business overview" tiles and the Total Listings / Total Leads cards (the KPI row shows both). Page is ~30% shorter on a phone. Kept: financial, auctions, team, pipeline stages, recent activity, top vehicles.
- Tests and two validators updated to describe the single control per job; none weakened.

VERIFIED: tsc clean; frontend 265 files, all pass (the one failure in the full run was a sign-out test fixed mid-run and re-run green); validators back to the 13 known failures; phone capture 390px no overflow.
UNVERIFIED: live deployment (still the old build); backend suites and DB journeys not re-run (no backend change); Team, Payouts, Inventory form and Analytics not re-audited visually; Analytics still partly overlaps the overview figures (left as the detailed report page).
