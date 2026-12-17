// ============================================================
//  PRIVATE SELLER LISTING GUARD.
//  Free launch mode: every eligible personal account can sell without a capability application or approval.
//  Explicit suspended/revoked states remain blocked. When the administrator enables approval, the capability row is required.
//  A seller capability grants NO dealer privilege: this guard is not used on any dealer route.
// ============================================================
import { dealerOnly } from "./auth.js";
import { STAFF_ROLES } from "../config/roles.js";
import { resolveSellerState } from "../services/privateSellerCapability.service.js";
import { getOnboardingPolicy } from "../services/onboardingPolicy.service.js";

const deny = (res, status, code, message, sellerStatus) =>
  res.status(status).json({ success: false, code, message, sellerStatus });

export const sellerListingAccess = ({ write = true } = {}) => async (req, res, next) => {
  if (req.user?.effectiveRole === "webhoist") return next();
  const role = req.user?.role;
  if (!req.user) return res.status(401).json({ success: false, message: "Not authorized" });
  if (role === "dealer") return dealerOnly(req, res, next);
  // Staff may inspect seller-facing dashboards where explicitly routed, but must
  // never create or mutate a seller's inventory through the owner API. Cross-owner
  // moderation is handled by the dedicated /admin/cars/:id/moderate endpoint.
  if (STAFF_ROLES.includes(role)) {
    if (write) {
      return deny(res, 403, "LISTING_OWNER_ACTION_REQUIRED", "Only the listing owner may create or change seller inventory. Use the dedicated moderation workflow for platform actions.");
    }
    return dealerOnly(req, res, next);
  }
  if (role !== "user") {
    return res.status(403).json({ success: false, message: "Dealer or seller access only" });
  }
  let state;
  let onboarding;
  try {
    onboarding = await getOnboardingPolicy();
    state = await resolveSellerState(req.user);
  } catch (e) { return next(e); }
  req.sellerCapability = state;

  // Paid package modes are represented in the admin policy for future rollout, but must not
  // grant access until a real package catalogue and provider-confirmed checkout are deployed.
  if (onboarding.policy.privateSellerPackageMode !== "free") {
    return deny(res, 503, "SELLER_PACKAGE_CONFIGURATION_INCOMPLETE", "Paid seller packages are not available yet. Contact KAYARD.KE support.", state.status);
  }
  // role === "user"
  if (req.user.emailVerified !== true) {
    return res.status(403).json({ success: false, code: "EMAIL_VERIFICATION_REQUIRED", message: "Please verify your email address before using seller features." });
  }
  const allowed = state.status === "approved";
  if (!allowed) return deny(res, 403, "SELLER_CAPABILITY_REQUIRED", "Private-seller access is not enabled for this account under the current policy.", state.status);
  return next();
};
