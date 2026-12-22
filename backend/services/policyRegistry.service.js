// backend/services/policyRegistry.service.js
// Platform Policy Centre — READ-ONLY registry (stage 4 of the master prompt).
//
// This is NOT a second source of truth. Every entry points at the existing authoritative store and the code that
// enforces it. `status` is the honest enforcement state, established by tracing the code (see
// docs/platform-policy-centre/POLICY-ENFORCEMENT-MATRIX.md). Values are never stored here.
//
// Status vocabulary (matches the UI labels in the master prompt):
//   active_enforced | saved_not_enforced | unavailable_dependency | pending_activation | requires_owner_approval | configuration_error
import { getOnboardingPolicy, POLICY_FIELDS, INITIAL_DEFAULTS } from "./onboardingPolicy.service.js";
import { getDealerListingPolicy } from "./dealerListingPolicy.service.js";

export const POLICY_STATUS = Object.freeze({
  ACTIVE: "active_enforced",
  NOT_ENFORCED: "saved_not_enforced",
  UNAVAILABLE: "unavailable_dependency",
  PENDING: "pending_activation",
  OWNER: "requires_owner_approval",
  ERROR: "configuration_error",
});

const E = POLICY_STATUS;
export const POLICY_REGISTRY = Object.freeze([
  { key: "onboarding.dealerOnboardingMode", section: "dealer_onboarding", type: "enum", store: "system_settings:onboarding_policy", allowed: POLICY_FIELDS.dealerOnboardingMode, default: INITIAL_DEFAULTS.dealerOnboardingMode,
    status: E.ACTIVE, enforcedBy: ["controllers/authController.js (register)", "routes/dealerRoutes.js (POST /application)"], note: "self_onboarding (open for applications) and closed (paused) are enforced. invitation_only has no invitation infrastructure." },
  { key: "onboarding.invitation_only", section: "dealer_onboarding", type: "enum-value", store: "none", allowed: [], default: null,
    status: E.UNAVAILABLE, enforcedBy: [], dependsOn: ["invitation table", "invitation validation (expiry, single use, ownership)", "application route check"], note: "Not selectable until the dependencies exist and are tested." },
  { key: "onboarding.dealerDecisionAuthority", section: "dealer_governance", type: "enum", store: "system_settings:onboarding_policy", allowed: POLICY_FIELDS.dealerDecisionAuthority, default: INITIAL_DEFAULTS.dealerDecisionAuthority,
    status: E.NOT_ENFORCED, enforcedBy: [], note: "Superseded by the dealer_application_approve permission. The stored value no longer widens authority and the UI no longer offers it." },
  { key: "permission.dealer_application_review", section: "dealer_governance", type: "permission", store: "users.granted_permissions", allowed: null, default: "nobody",
    status: E.ACTIVE, enforcedBy: ["services/onboardingPolicy.service.js requireDealerApplicationReview", "routes/verificationRoutes.js (list, detail, request-info)", "services/adminApplications.service.js (workspace rows and actions)"], note: "Assigned individually by the owner. Independent of approval. Revocation applies on the next request." },
  { key: "permission.dealer_application_approve", section: "dealer_governance", type: "permission", store: "users.granted_permissions", allowed: null, default: "nobody",
    status: E.ACTIVE, enforcedBy: ["services/onboardingPolicy.service.js mayDecide / requireDecisionAuthority('dealer')", "routes/verificationRoutes.js (approve, reject)", "routes/adminRoutes.js (approve-dealer, verify-dealer)"], note: "Assigned individually by the owner. Does not imply review. Superadmins do not hold it implicitly; only the verified owner does. Fails closed if the policy store is untrusted." },
  { key: "providers.feeTerms", section: "inspection", type: "delegated permission + per-provider terms", store: "inspection_provider_fee_terms (migration 20261220115000)", allowed: ["per_deal (percent and/or flat, optional min/max)", "per_account (recorded only)"], default: "15% per deal until terms are set",
    status: E.ACTIVE, enforcedBy: ["routes/adminInspectionGovernanceRoutes.js (PUT /providers/:id/fees, permission provider_fee_manage)", "kayard_inspection_fee_quote + kayard_process_inspection_payment_atomic (fee snapshotted at payment)", "kayard_generate_inspection_settlement_atomic (sums snapshots)", "inspection/middleware/requireProviderOwnership.js (admins read-only)"],
    note: "Owner decision 2026-12-20. Held only by the owner until assigned one by one. Every change is audited and the provider notified. Per-account fees are recorded, never deducted, until provider billing exists. A change never alters a booking already paid." },
  { key: "auction.personalAccountGrant", section: "auction", type: "per-account grant", store: "personal_auction_grants (migration 20261218150000, NOT applied)", allowed: ["granted", "revoked"], default: "none (no personal account may auction)",
    status: E.PENDING, enforcedBy: ["services/personalAuctionGrant.service.js", "services/auctionSetup.service.js (save, publish)", "services/auctionLifecycle.service.js (startAuction)", "routes/privateSellerAuctionRoutes.js (proposal create)", "routes/auctionSetupRoutes.js (personal-setup, personal-publish)", "routes/adminRoutes.js (PUT /users/:id/personal-auction, permission personal_auction_grant)"],
    note: "Owner decision 2026-12-18. Active in code; the grant table exists only after the gated migration, so until then no personal account can auction (fail closed). The per-vehicle safety gate (kayard_private_seller_gate) still applies. Revocation stops NEW proposals/setups/starts; a live auction runs to completion." },
  { key: "auction.personalFixedRules", section: "auction", type: "object", store: "auction_platform_policies.config.personalAuctionRules (override) / code defaults", allowed: null, default: "increment 5000; anti-snipe 120s/120s/3; commitment 5% held by KAYARD; escrow settlement; 48h payment",
    status: E.OWNER, enforcedBy: ["utils/personalAuctionRules.js", "routes/auctionSetupRoutes.js (personal-setup refuses any other field)"], note: "Personal accounts set only price, reserve, dates, collection place and terms. The default values are NOT yet confirmed by the owner. Dealers keep full per-unit rule control." },
  { key: "onboarding.listingDecisionAuthority", section: "listing", type: "enum", store: "system_settings:onboarding_policy", allowed: POLICY_FIELDS.listingDecisionAuthority, default: INITIAL_DEFAULTS.listingDecisionAuthority,
    status: E.ACTIVE, enforcedBy: ["requireDecisionAuthority('listing') on admin listing moderation and bulk moderation"], note: "Applies to legacy pending/flagged listings and post-publication moderation." },
  { key: "onboarding.privateSellerPackageMode", section: "packages", type: "enum", store: "system_settings:onboarding_policy", allowed: POLICY_FIELDS.privateSellerPackageMode, default: INITIAL_DEFAULTS.privateSellerPackageMode,
    status: E.ACTIVE, enforcedBy: ["services/privateSellerCapability.service.js", "services/onboardingPolicy.service.js WRITABLE_FIELDS (writes accept only free)"], note: "Only free is operational and the backend now refuses to store optional or required. Legacy stored values still read and fail closed." },
  { key: "onboarding.privateSellerRegistration", section: "account", type: "enum", store: "system_settings:onboarding_policy", allowed: POLICY_FIELDS.privateSellerRegistration, default: INITIAL_DEFAULTS.privateSellerRegistration,
    status: E.NOT_ENFORCED, enforcedBy: [], note: "Registration does not read it. Removed from the UI; key retained for compatibility only." },
  { key: "dealer_listing_policy.subscriptionRequired", section: "listing", type: "boolean", store: "system_settings:dealer_listing_policy", allowed: [true, false], default: false,
    status: E.ACTIVE, enforcedBy: ["services/dealerListingPolicy.service.js", "services/dealerSubscription.service.js"], note: "Default free listing." },
  { key: "platform_config.maxListingImages", section: "listing", type: "int(1..20)", store: "platform_config", allowed: null, default: 20,
    status: E.ACTIVE, enforcedBy: ["controllers/carController.js: addCarImages, createCar, updateCar (config/listingLimits.js imageCapViolation)"], note: "Cap checks are unit-tested via the shared helper; the three handlers are not integration-tested. Bulk and auction-conversion paths not audited." },
  { key: "platform_config.dealerCommission", section: "packages", type: "number(0..50)", store: "platform_config", allowed: null, default: null,
    status: E.ACTIVE, enforcedBy: ["services/commission.service.js (single resolver) used by escrow.service.js and reconciliationService.js", "SQL kayard_settle_purchase_payment_atomic reads dealer_commission with the same 5% fallback"], note: "One calculation (utils/commission.js). 0% is now honoured. Stored commission is never recomputed; reconciliation judges escrow-backed payments by the commission recorded on the escrow." },
  { key: "platform_config.bidCommitmentPct", section: "auction", type: "number(0..100)", store: "platform_config", allowed: null, default: null,
    status: E.NOT_ENFORCED, enforcedBy: [], note: "Saved but the bid security service does not read it. UI locked." },
  { key: "platform_config.escrowReleaseDays", section: "escrow", type: "int(1..30)", store: "platform_config", allowed: null, default: null,
    status: E.NOT_ENFORCED, enforcedBy: [], note: "Legacy general-settings field, never read. Superseded by escrow.releaseDays below; UI locked." },
  { key: "escrow.releaseDays", section: "escrow", type: "int(1..90)", store: "platform_config.escrow_rules.releaseDays", allowed: null, default: 1,
    status: E.ACTIVE, enforcedBy: ["services/escrowReleasePolicy.service.js (single resolver)", "services/escrowCron.js", "routes/escrowRoutes.js (/program, funding-instructions)", "services/escrow.service.js + auctionSettlement.service.js (record releaseTerms)", "SQL kayard_verify_escrow_funding_atomic / kayard_settle_purchase_payment_atomic (migration 20261218120000)"],
    note: "Persisted policy first; ESCROW_AUTO_RELEASE_DAYS is a fallback only. Default is 1 day (owner decision 2026-12-18); the hosted row still persists 3 until the owner saves the policy. Switch releaseOnBuyerConfirmation (default off) releases when the buyer confirms receipt, for escrows created while it was on. Applies to new escrows only. Auto-release itself still needs ESCROW_AUTO_RELEASE_ENABLED=true." },
  { key: "platform_config.allowGuestBrowsing", section: "account", type: "boolean", store: "platform_config", allowed: null, default: true,
    status: E.NOT_ENFORCED, enforcedBy: [], note: "Public catalogue is always open. UI toggle removed." },
]);

/** Live projection: registry plus the current persisted values of the policies this service can read safely. */
export async function getPolicyProjection() {
  const live = {};
  try { const o = await getOnboardingPolicy(); live.onboarding = { source: o.source, revision: o.revision ?? o.meta?.revision ?? null, values: o.policy }; } catch { live.onboarding = { source: "unavailable" }; }
  try { const d = await getDealerListingPolicy(); live.dealer_listing_policy = { source: d.source, values: { subscriptionRequired: d.subscriptionRequired } }; } catch { live.dealer_listing_policy = { source: "unavailable" }; }
  const counts = POLICY_REGISTRY.reduce((a, p) => ({ ...a, [p.status]: (a[p.status] || 0) + 1 }), {});
  return { registry: POLICY_REGISTRY, live, counts };
}
