// ONE ACCOUNT, MANY CAPABILITIES. A read-only view over the existing authorities - it never grants, changes or infers anything.
//   personal         : the ONE personal identity with buying and selling capabilities. Selling is policy-controlled;
//                      explicit suspension/revocation remain enforceable without creating another account role.
//   dealer           : users.role === "dealer" (set only by administrator approval); the dealers/dealer_verifications rows are the
//                      application, separate from the identity.
//   inspector        : users.role === "ghost_checker" (set only by administrator approval); InspectorApplication is the application.
// A pending or rejected business application never reduces the personal capabilities.
import { findOne } from "../db/index.js";
import InspectorApplication from "../models/InspectorApplication.js";
import { resolveSellerState } from "./privateSellerCapability.service.js";

const BUSINESS_STATUS = (granted, application) => (granted ? "approved" : application || "none");

export async function getAccountCapabilities(user) {
  const userId = String(user.id ?? user._id);
  const isPersonalIdentity = user.role === "user";
  const seller = await resolveSellerState({ id: userId, role: user.role, status: user.status });
  // Account status governs the one personal identity. Selling suspension/revocation is evaluated separately as a capability.
  const active = (user.status || "approved") === "approved";
  const dealerRow = user.role === "dealer" ? null : await findOne("dealers", { user: userId });
  const dealerVerification = dealerRow ? await findOne("dealer_verifications", { user: userId }) : null;
  const inspectorApps = await InspectorApplication.find({ user: userId }).sort({ createdAt: -1 }).lean();
  const inspectorApp = inspectorApps?.[0]?.status || null;

  const dealerApplication = dealerRow ? (dealerVerification?.verificationStatus ?? "draft") : null;
  return {
    userId,
    identity: { role: user.role, status: user.status || "approved", emailVerified: user.emailVerified === true },
    // A dealer is a SEPARATE account type (own registration, verification and workspace), never a personal account.
    personal: {
      granted: isPersonalIdentity && active,
      buying: { granted: isPersonalIdentity && active },
      selling: {
        status: seller.status, // none | pending | approved | rejected | suspended | revoked | not_applicable
        granted: seller.status === "approved",
        canApply: user.role === "user" && ["none", "rejected"].includes(seller.status),
      },
    },
    dealer: {
      granted: user.role === "dealer",
      status: BUSINESS_STATUS(user.role === "dealer" && !dealerApplication, dealerApplication),
      canApply: false, // a dealer is a separate business account: no personal account can apply to become one
    },
    inspector: {
      granted: user.role === "ghost_checker",
      status: BUSINESS_STATUS(user.role === "ghost_checker", inspectorApp),
      canApply: user.role === "user" && inspectorApp !== "pending",
    },
  };
}
