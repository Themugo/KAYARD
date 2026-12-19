# Policy enforcement matrix
Source of truth: `backend/services/policyRegistry.service.js` (statuses are asserted by tests; enforcement locations were traced by reading code, not by runtime proof).

| Policy | Store | Status | Enforced by |
|---|---|---|---|
| dealerOnboardingMode (open/paused) | system_settings:onboarding_policy | Active | authController register; dealerRoutes POST /application |
| invitation_only | none | Unavailable | — (needs table, validation, route check) |
| dealerDecisionAuthority | onboarding_policy | Active (coarse) | requireDecisionAuthority |
| listingDecisionAuthority | onboarding_policy | Active | requireDecisionAuthority('listing') |
| privateSellerPackageMode | onboarding_policy | Active (free only) | privateSellerCapability |
| privateSellerRegistration | onboarding_policy | Saved, not enforced | — |
| subscriptionRequired | system_settings:dealer_listing_policy | Active | dealerListingPolicy, dealerSubscription |
| maxListingImages | platform_config | Active (create path); other paths unverified | carController |
| dealerCommission | platform_config | Active; historical preservation unproven | escrow.service, reconciliationService |
| bidCommitmentPct | platform_config | Saved, not enforced | — |
| escrowReleaseDays | platform_config | Saved, not enforced | — |
| ESCROW_AUTO_RELEASE_DAYS | env | Active | escrowCron |
| escrowRules.releaseDays | platform_config | Configuration error (conflicts with env) | display only |
| allowGuestBrowsing | platform_config | Saved, not enforced | — |
