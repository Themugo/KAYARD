# Gap-fix report, 2026-12-17

## Fixed
- Logo PNGs (light and dark): removed "PREMIUM"; tagline is now exactly VEHICLE MARKETPLACE, re-centred with rules rebalanced.
- opengraph.jpg regenerated (1200x630): "KAYARD.KE", "VEHICLE MARKETPLACE". Old text said "KAYARD KE" / "KENYA'S VEHICLE MARKETPLACE".
- Tagline defaults now VEHICLE MARKETPLACE (Navbar, AdminSettings, backend siteDesign, BrandingContext). BrandingContext also normalises old stored taglines to the exact one.
- Admin dashboard: status line no longer says "Connected" while data is pending or a source failed.
- Dealer deep links (?section=team / banking) no longer bounce to the overview while the approval projection is still unresolved.
- Dealer Team duplicate heading removed; Inventory/status labels use "On hold".
- Admin modals: Escape, focus, dialog semantics (useAdminModalBehavior).

## Verified (executed, output seen)
- tsc --noEmit: clean.
- Frontend: 266 files, 2,346 tests passed, 1 skipped.
- Backend Jest per directory: all pass (regression 3,271; escrow 369; inspection 228; security 135; others pass). Rehearsal skipped by design.
- Backend Vitest 11 files / 69 tests; node tests 27/27.
- Validators: exactly the 13 known failures, none new.
- Phone (390px) captures: dealer overview, Inventory, Team, Payouts, Settings and admin dashboard show no horizontal overflow (mock data).

## Validator triage (13 failures, all pre-existing)
- Need credentials or environment: communications-provider-certification, live-runtime, local-supabase.
- Data hygiene: marketplace-auction-escrow-db-integration (duplicate migration bodies; migrations are immutable, owner decision).
- Stale pattern checks against refactored code, need owner decisions: admin-broadcast-end-to-end, communication-event-convergence, optional-provider-routing, personal-dashboard-coherence-03c, platform-integration-ux, public-homepage-premium-refinement-20261029, stage4-single-vehicle-hero, stage5-desktop-marketplace, unified-navigation-convergence.

## NOT verified / still open
- Live site is still the old build; none of this is deployed.
- DB journeys (ci/db-journeys/run.sh, ~55 min) NOT re-run.
- Admin pages other than the dashboard not visually audited with real data; dealer Auctions capture timed out.
- Admin hero Quick Actions vs lifecycle shortcuts overlap kept (design reference, pinned by tests).
- Personal-seller listingLifecycle still says "Under review" for pending.
- Dealer Analytics partly overlaps overview; legacy src/pages/dealer/DealerDashboard.jsx is dead code.
- Card status redesign awaits owner answers (meaning of Escrow chip, priority order, scope).
- Descriptive SEO copy ("Kenya's Premium Car Marketplace") deliberately untouched.


---
# Round 2 (same day): remaining items

## DB journeys: executed
`ci/db-journeys/run.sh` on a disposable loopback Postgres 16 (no hosted credentials): 257/257 migrations applied, **60 of 60 journeys passed (overall=PASS)**, database dropped and all ports closed afterwards. Hosted Supabase was only read (migration list).

## Validators: 13 failures reduced to 3 environment gates
Fixed by correcting the check to the real, current contract (no check weakened to "always pass"):
- admin-broadcast-end-to-end: personal audience is `user` only. The 20261212120000 consolidation migration now has a postcondition that no buyer/individual_seller/broker rows or constraints remain, and the validator pins that.
- communication-event-convergence: registration sends one verification email; the check now pins EMAIL_VERIFICATION, PASSWORD_RESET and DEALER_SUBMITTED in authController.
- optional-provider-routing: Brevo needs only the API key; the sender falls back to no-reply@kayard.co.ke (also pinned).
- personal-dashboard-coherence-03c, platform-integration-ux, unified-navigation-convergence: retired roles are gone; checks assert `user`/`dealer` only and that no retired role appears. A stale comment in PersonalSellingModule was corrected.
- public-homepage-premium-refinement: **real accessibility fix**: hero autoplay ignored the reduced-motion preference (the value was read but unused). `heroAutoplayAllowed` now includes `!prefersReducedMotion`. Remaining string checks updated to current structure.
- stage4-single-vehicle-hero: approved frame height is 318px (owner-approved 20261210); contained-image check now pins the cutout/photo rules.
- stage5-desktop-marketplace: hero identified through PremiumHero and single rotation mode.
- marketplace-auction-escrow-db-integration: migrations stay untouched. 20261213100000 repeats the body of the hosted-applied 20261211143619 (idempotent; both apply cleanly). That one pair is named in an allowlist; any new duplicate still fails.

Still failing by design (need things this environment does not have): communications-provider-certification (live Brevo/SMS credentials), live-runtime (SUPABASE_URL and service key), local-supabase (Docker).

## Wording and overlap
- Personal listings: pending now reads "On hold" (lifecycle util, My Vehicles filter, summary chip), matching the dealer side, with a description that no longer promises a moderation decision. Test updated.
- Dealer Analytics: tiles renamed "All-time revenue/sales" and a note links to Overview for period sales and trend.
- Admin Quick Actions vs lifecycle: only "Review Dealers" shares a destination with the "Dealer onboarding" step; the rest go to different pages. Left as-is (design reference).

## Still needs the owner
- Card status redesign (meaning of the Escrow chip, priority order, scope).
- Deployment (live site is still the old build).

## Admin visual pass (390px, mock data, 14 pages)
Users, Staff, Dealer Verifications, Cars, Moderation, Auctions, Escrows, Support, Broadcast, Security Log, NTSA Queue, Featured Vehicles, Site Designs, CMS, Inspections: no horizontal overflow; error and empty states are honest (no false zeros). Findings fixed:
- Short admin pages (access gates, error or empty states) showed the dark shell colour below the content on phones. `.kayard-admin-shell__content` now grows to fill the screen.
- Listing Management policy note said dealers "who have submitted verification" publish immediately; corrected to "Personal sellers with a verified email and approved dealers" (test updated).
Not visually re-checked with real data: pages beyond these 14 and desktop widths for them.

## Final verification (executed, output seen)
- tsc --noEmit clean; frontend 266 files / 2,346 tests passed (1 skipped).
- DB journeys 60/60 PASS (summary in docs/gap-fixes/db-journeys-summary-20261217.txt).
- All validators pass except the 3 environment gates (provider certification, live-runtime, local-supabase). validate-release passes.
- Backend code was not changed this round; the earlier backend Jest/Vitest/node results stand.

---
# Round 3 (2026-12-17 evening)
- Dealer Auctions screen visually checked at 360/390px: clean. Its two action buttons used an "opens elsewhere" icon although they open in the same tab; replaced by a forward arrow (the component is router-free by design, so links stay plain anchors).
- Admin at 1280px (Dashboard, Users, Cars, Dealer Verifications, Escrows): no overflow.
- Removed stray italic display styling from admin page headings and stat values (16 places) so admin headings are consistent. Italic kept only for review comment text and an empty-state note.
- Verified again: tsc clean; 266 files / 2,346 tests pass; all validators pass except the 3 environment gates; DB journeys 60/60 (round 2, no DB or backend change since).
- Git state note: origin/main at 5477e88 (2026-12-17 05:26) is a Revert of the vehicle-image commit. None of the later work (dashboard polish, navigation audit, dealer, admin, gap fixes) is on main. This tree includes the image feature again, intentionally.
