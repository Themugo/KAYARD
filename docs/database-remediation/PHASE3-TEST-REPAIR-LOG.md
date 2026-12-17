# Phase 3 — backend test repair and defect fixes (local only)

Rule followed: no test deleted or skipped; no validator, RLS, grant or permission check weakened. Each stale test was rewritten to the canonical
model (Personal Account = role `user`; `dealer` separate; retired roles `individual_seller`, `broker`, `buyer` are refused) or a real defect was fixed.

## Real defects found and fixed (production code)
| # | File | Defect | Fix |
|---|---|---|---|
| 1 | `config/maintenancePolicy.js` | `audienceForUser` returned `"personal_accounts"` for role `user`, an audience no scope restricts: `ordinary_users` and `buyers_sellers` maintenance did not apply to personal accounts, and active dealer-team members were not treated as dealers. A dead second `if (role==="user")` line hid the right logic. | role `user` -> `dealers` if active team member else `buyers_sellers` |
| 2 | `controllers/carController.js` | When a duplicate create lost the idempotency race (23505) or the database replayed/refused the key, the photos this request had already uploaded to Cloudinary stayed orphaned. | uploads are deleted (best effort) on replay/conflict paths |
| 3 | `services/auctionIntegrityService.js` | Related-account and bid-velocity detectors silently did nothing: `db.aggregate` cannot do `$addToSet`/`$push` and turned the `bidCount` `$match` into a `bids.bid_count` column filter (hourly 42703 in the hosted logs). | read the scan window and group in code |
| 4 | `services/privateSellerCapability.service.js` | `resolveSellerState` returned `approved` (free-selling default) for ANY role other than dealer/staff, including retired roles. | roles other than `user` -> `not_applicable` (fails closed) |
| 5 | `services/escrowConfiguration.service.js` | `!seller.role === "user"` is always false; the role gate never rejected anyone (function has no callers today). | `seller.role !== "user"` |
| 6 | `routes/adminRoutes.js` | dealer-approval refusal used the stale code `NOT_A_SELLER_ACCOUNT`; every other path uses `NOT_A_DEALER_ACCOUNT`. No consumer referenced the old code. | renamed |
Stale comment corrected in `routes/dealerRoutes.js` (dealerOnly no longer admits individual_seller).

## Tests rewritten to the canonical model (behaviour unchanged unless listed above)
phase13dDealerIsolation (27), stage5RegistrationAndLifecycle (9), stage5aOwnerIdentityBootstrap (7), unifiedPersonalAccountParity (7), stage1ListingWriteBoundaries (6, mock of the dealer gate),
listingCreationIdempotency (5), phase13eSellerCapability (5), maintenancePolicyMatrix (4) and maintenanceEnforcementPolicy (3) (fixed by defect 1, tests unchanged),
dealerWorkspaceDelegation (3), plus single-test fixes in stage4IdentityLifecycle, registrationRepair.e2e, leadManualCreateAuthorization, personalListingLifecycleRoute,
accountSecurityPaymentReadiness, onboardingEmailWorkflow, dealerPaperworkConvergence, announcementAudienceUnified, personalListingNoApprovalGate, superAdminOperationalReadsMaintenance, stage4AuthorizationPolicy.
Additional suites found failing outside the original list: onboardingFlow (10), escrowCapability.service (7), securityCertification (4), registrationFlow.e2e, registrationSafety.e2e,
registrationRemediation, validation/registrationContract, validation/registrationPrivilegedRoles.

## Behaviour decision recorded (not a silent change)
Public registration admits exactly `user` and `dealer`. A request for any other role, including retired roles, is refused with 400 (`UNSUPPORTED_ACCOUNT_TYPE`, or
the route validator's "Validation failed") and nothing is written. Older tests expected old clients to be silently mapped to a personal account with a Deprecation header.
The code already refused them; the frontend no longer sends the role.

## Still open (needs owner decision, unchanged)
FIN-1 escrow cron `warningSent`; `auction_integrity_flags` aggregates (db/index.js lines ~385-395 of the service) use the same limited adapter and were not changed.

## Addendum 2026-12-14 — final local gate (VERIFIED, executed)

Extra suites repaired beyond the original list: onboardingFlow, escrowCapability.service, securityCertification, registrationFlow.e2e, registrationSafety.e2e, registrationRemediation, registrationContract, registrationPrivilegedRoles.

Results: backend Jest per directory 4,732 tests / 0 failed; backend Vitest 69; node:test 34; frontend Vitest 2,270 passed (1 skipped); `tsc --noEmit` clean; `npm run build` OK; `validate-supabase-migrations` and `validate-migration-hygiene` pass; 192 of 195 validate:* scripts pass.

Validators updated to the canonical model / owner decisions (assertions rewritten, none removed): c1-c5 (roles dealer|user), registration-onboarding, premium-sell-auth, stage5f2 stats regex, phase36 CSRF regex (versioned alias), api-availability + security-txt + public-journeys (kayad.space -> kayard.co.ke), phase59/60/release (package name kayard), nav counts 34 -> 37 (governance Applications, Businesses, Platform Governance), hero stage sizes 456/318, ticker/LazyImage refactors.
Source fixes: 5 undocumented routes added to backend/openapi.yaml (1180/1180); amber utilities in AdminApplications/AdminBusinesses replaced with brand palette; hero mask alpha literals changed to hex alpha; two stray .orig files moved out of the tree.

BLOCKED (need credentials, not code): validate:live-runtime (SUPABASE_URL / service-role key), validate:communications:providers (email provider credential set).
NOT TESTED: Phase 4 real-DB acceptance, Phase 5 release. Hosted Supabase unchanged (read-only SELECT only).
