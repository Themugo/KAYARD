// backend/middleware/dealerVerification.js - Production Hardened v2.0
// ─────────────────────────────────────────────────────────────
// Dealer verification middleware to enforce verification requirements
// Protects listing creation, auction start, escrow initiation
// ─────────────────────────────────────────────────────────────

import Dealer from "../models/Dealer.js";
import DealerVerification from "../models/DealerVerification.js";
import User from "../models/User.js";
import Referral from "../models/Referral.js";
import { logInfo, logWarn, logError } from "../utils/logger.js";
import { getOnboardingPolicy } from "../services/onboardingPolicy.service.js"; // STAGE 5

// Inside a mounted Express router req.path is relative to the mount point
// (POST /api/cars arrives as "/"), so comparing it to "/cars" never matched and
// progressive access was unreachable. Use the full mounted path instead.
export const isListingCreationRequest = (req) => {
  if (req.method !== "POST") return false;
  const full = String(`${req.baseUrl || ""}${req.path || ""}` || req.originalUrl || "")
    .split("?")[0]
    .replace(/\/+$/, "");
  return /\/(cars|add-car|inventory)$/.test(full);
};

// KAYARD account rule: a dealer needs ONE initial administrator approval before any listing can become public. Until it is granted,
// a pending dealer may review their own workspace, maintain the business profile and prepare private drafts owned by that dealership.
// Publishing, auctions, payouts and other approval-sensitive features stay locked. Once approved, they operate independently.
export const isDealerSelfServiceRequest = (req) => {
  const method = String(req.method || "").toUpperCase();
  const full = String(`${req.baseUrl || ""}${req.path || ""}` || req.originalUrl || "")
    .split("?")[0]
    .replace(/\/+$/, "") || "/";
  const patterns = [
    ["GET", /^\/api\/dealer\/profile$/],
    ["PUT", /^\/api\/dealer\/profile$/],
    ["GET", /^\/api\/dealer-platform\/(inventory|command-centre)$/],
    ["GET", /^\/api\/cars\/my-listings$/],
  ];
  return patterns.some(([verb, pattern]) => method === verb && pattern.test(full));
};

// Governance Slice 3 — PRIVATE DRAFT INVENTORY. A dealer who is not (yet) approved may create, edit and delete PRIVATE drafts so the
// catalogue is ready on the day of approval. Nothing here publishes: createCar forces status "draft" when `req.draftOnly` is set, the
// database refuses any public status for an unapproved dealer, and a draft is published only by its owner (gov_publish_listing).
// Restricted accounts (suspended/rejected verification, banned/deactivated user) get no draft access.
export const isDealerDraftInventoryRequest = (req) => {
  const method = String(req.method || "").toUpperCase();
  const full = String(`${req.baseUrl || ""}${req.path || ""}` || req.originalUrl || "").split("?")[0].replace(/\/+$/, "") || "/";
  // New listing creation has no target id. Adding photos to an existing draft is a target-bound mutation.
  if (method === "POST") {
    if (/^\/api(\/v\d+)?\/(cars|dealer-platform\/inventory)$/.test(full)) return true;
    return /^\/api(\/v\d+)?\/cars\/[^/]+\/images$/.test(full);
  }
  // The shared /api/cars API and the dealer workspace API must enforce identical rules. Pending dealers may
  // edit/delete only their own private drafts, including photo management; every other listing stays locked.
  if (method === "PUT" || method === "DELETE") {
    return /^\/api(\/v\d+)?\/(?:dealer-platform\/inventory|cars)\/[^/]+$/.test(full)
      || (method === "DELETE" && /^\/api(\/v\d+)?\/cars\/[^/]+\/images\/[^/]+$/.test(full));
  }
  if (method === "PATCH") {
    return /^\/api(\/v\d+)?\/cars\/[^/]+\/images\/(?:order|cover)$/.test(full);
  }
  return false;
};
// Every mutation against an existing listing is allowed to an unapproved dealer only while THAT listing is the dealer's own private draft.
export const draftTargetAllowed = async (req) => {
  const method = String(req.method || "").toUpperCase();
  const full = String(`${req.baseUrl || ""}${req.path || ""}` || req.originalUrl || "").split("?")[0].replace(/\/+$/, "");
  if (method === "POST" && /^\/api(\/v\d+)?\/(cars|dealer-platform\/inventory)$/.test(full)) return true;
  const id = /\/(?:inventory|cars)\/([^/]+)(?:\/images(?:\/[^/]+)?)?$/.exec(full)?.[1];
  if (!id || !/^[0-9a-fA-F-]{36}$/.test(id)) return false;
  try {
    const { getSupabase } = await import("../utils/supabase.js");
    const { data, error } = await getSupabase().from("cars").select("id,status,dealer_id,deleted_at").eq("id", id).maybeSingle();
    if (error) throw error;
    return Boolean(data && !data.deleted_at && data.status === "draft" && String(data.dealer_id) === String(req.user.id));
  } catch (cause) {
    const error = new Error("We could not confirm that this is your private draft. Please retry shortly.");
    error.status = 503;
    error.code = "DEALER_DRAFT_ACCESS_UNAVAILABLE";
    error.cause = cause;
    throw error;
  }
};
const DRAFT_BLOCKED_USER_STATUSES = new Set(["suspended", "rejected", "banned", "deactivated", "deleted"]);
export const draftInventoryAllowed = (user, verification) => {
  if (!user || user.role !== "dealer") return false;
  if (user.isBanned === true || DRAFT_BLOCKED_USER_STATUSES.has(String(user.status || "").toLowerCase())) return false;
  const accessState = String(user.accessState || user.access_state || "active").toLowerCase();
  if (accessState !== "active") return false;
  const vs = String(verification?.verificationStatus || "none").toLowerCase();
  return ["none", "pending", "under_review"].includes(vs);
};

// =============================
// 🔒 REQUIRE DEALER VERIFICATION
// =============================
// Checks if dealer is verified before allowing protected operations
// Applied to: listing creation, auction start, escrow initiation
export const requireDealerVerification = async (req, res, next) => {
  try {
    const userId = req.user.id;

    // Check if user is a dealer
    let dealer = await Dealer.findOne({ user: userId });

    // PHASE 13D (DI-4): a private seller (individual_seller) listing their own vehicle is NOT a dealership. This
    // middleware used to INSERT an `approved: true` Dealer row for any individual_seller that reached it, whatever
    // their users.status, which silently created (and auto-approved) a dealership identity from a personal listing.
    // It no longer creates anything: a private seller with no Dealer row is let through to the listing handler (which
    // keeps its own seller email-verification / publication-review rules) with `req.dealer = null`, exactly the
    // authorization outcome the old auto-created row produced, minus the dealership record. Dealer rows that already
    // exist are neither modified nor removed here. Legitimate dealer onboarding (role `dealer`, trigger-created row,
    // verification workflow) is unchanged.
    // 13E: a personal account (role user) with an APPROVED private-seller capability (set by sellerListingAccess) is also a private seller.
    const isPrivateSeller = req.user.role === "individual_seller" || (req.user.role === "user" && req.sellerCapability?.status === "approved");

    if (!dealer && !isPrivateSeller) {
      return res.status(403).json({
        success: false,
        message: "Dealer profile not found",
        requiresAction: "create_dealer_profile",
      });
    }

    // Personal selling is a separate capability, not a dealership identity. Once the
    // upstream sellerListingAccess guard has admitted this personal seller, a legacy
    // Dealer row or DealerVerification decision must not block or impersonate that access.
    // Keep the legacy row untouched; genuine dealer accounts continue through verification.
    if (isPrivateSeller) {
      req.dealer = null;
      req.verification = null;
      return next();
    }

    const accessState = String(req.user.accessState || req.user.access_state || "active").toLowerCase();
    if (accessState !== "active" || ["suspended", "banned", "deactivated", "deleted"].includes(String(req.user.status || "").toLowerCase()) || req.user.isBanned === true || req.user.deactivatedAt || req.user.deletedAt || dealer.isSuspended === true) {
      return res.status(403).json({ success: false, code: "DEALER_ACCOUNT_RESTRICTED", message: "This account is restricted and cannot manage dealer inventory or customers." });
    }

    // A legacy approved flag must never override a current suspension or rejection.
    // Resolve the verification record before applying backward-compatible approval.
    const verification = await DealerVerification.findOne({ user: userId });

    if (verification?.verificationStatus === "suspended") {
      return res.status(403).json({
        success: false,
        code: "DEALER_ACCOUNT_SUSPENDED",
        message: "Dealer account is suspended and requires an explicit admin reinstatement.",
        verificationStatus: "suspended",
        suspensionReason: verification.suspensionReason || dealer?.suspensionReason || null,
        suspensionExpiresAt: verification.suspensionExpiresAt || null,
      });
    }

    if (verification?.verificationStatus === "rejected") {
      return res.status(403).json({
        success: false,
        code: "DEALER_VERIFICATION_REJECTED",
        message: "Dealer verification was rejected. Update the application and resubmit it.",
        verificationStatus: "rejected",
        requiresAction: "resubmit_verification",
        rejectionReason: verification.rejectionReason || null,
      });
    }

    // PHASE 13D: private seller without a Dealer row -> no dealership identity, listing flow continues.
    if (!dealer) {
      req.dealer = null;
      req.verification = verification || null;
      return next();
    }

    // The administrator's verification decision and the KAYARD account status are separate persisted projections.
    // Do not grant dealer privileges if one says approved while the other still says pending/restricted. The canonical
    // approval transaction must reconcile both before the business can publish or mutate non-draft inventory.
    if (verification?.verificationStatus === "approved" && String(req.user.status || "").toLowerCase() !== "approved") {
      return res.status(403).json({
        success: false,
        code: "DEALER_APPROVAL_SYNC_REQUIRED",
        message: "Your business verification decision is approved, but the account approval has not finished syncing. Please refresh shortly or contact KAYARD KE support if this continues.",
        verificationStatus: verification.verificationStatus,
      });
    }

    // Backward compatibility applies only when there is no newer blocking decision and the account projection is approved too.
    if (dealer.approved === true && String(req.user.status || "").toLowerCase() === "approved" && (!verification || verification.verificationStatus === "approved")) {
      req.dealer = dealer;
      req.verification = verification || null;
      return next();
    }

    if (!verification && isDealerSelfServiceRequest(req)) {
      req.dealer = dealer;
      req.verification = null;
      req.progressiveAccess = true;
      return next();
    }
    if (!verification && isDealerDraftInventoryRequest(req) && draftInventoryAllowed(req.user, null) && await draftTargetAllowed(req)) {
      req.dealer = dealer; req.verification = null; req.draftOnly = true;
      return next();
    }
    if (!verification) {
      return res.status(403).json({
        success: false,
        message: "Dealer verification required",
        verificationStatus: "none",
        requiresAction: "submit_verification",
        verificationUrl: "/api/verification/submit",
      });
    }

    // Check verification status — progressive access for pending/under_review
    if (verification.verificationStatus !== "approved") {
      // A dealer must submit the configured verification information, but does not need an
      // administrator approval for each listing. An untrusted policy fails closed; `closed`
      // only prevents new dealer applications and does not disable existing pending accounts.
      let progressiveAllowed = false;
      if (["pending", "under_review"].includes(verification.verificationStatus) && isDealerSelfServiceRequest(req)) {
        const onboarding = await getOnboardingPolicy();
        // `closed` controls new dealer applications only. An existing dealer who already
        // submitted verification may continue managing inventory while the review is pending.
        progressiveAllowed = onboarding.source === "default" || onboarding.source === "database";
      }
      // Pending dealers may use the read/profile allowlist above and may prepare or maintain ONLY their own private drafts;
      // public listings and all non-draft inventory mutations remain refused until one-time administrator approval.
      if (progressiveAllowed) {
        req.dealer = dealer;
        req.verification = verification;
        req.progressiveAccess = true;
        return next();
      }
      // Slice 3: private draft inventory for an unapproved (pending / under review) dealer. Draft-only; never publishes.
      if (isDealerDraftInventoryRequest(req) && draftInventoryAllowed(req.user, verification) && await draftTargetAllowed(req)) {
        req.dealer = dealer;
        req.verification = verification;
        req.draftOnly = true;
        return next();
      }

      return res.status(403).json({
        success: false,
        message: getVerificationMessage(verification.verificationStatus),
        code: ["pending", "under_review"].includes(verification.verificationStatus) ? "DEALER_APPROVAL_PENDING" : undefined,
        verificationStatus: verification.verificationStatus,
        requiresAction: getRequiredAction(verification.verificationStatus),
        verificationUrl: "/api/verification/status",
        rejectionReason: verification.rejectionReason,
        progressiveLimit: null,
        progressiveUsed: false,
      });
    }

    // Verification passed
    req.dealer = dealer;
    req.verification = verification;
    next();
  } catch (err) {
    logError("Dealer verification middleware error", err);
    if (err?.status === 503 && err?.code === "DEALER_DRAFT_ACCESS_UNAVAILABLE") {
      return res.status(503).json({ success: false, code: err.code, message: err.message, retryable: true });
    }
    return res.status(500).json({ success: false, code: "DEALER_VERIFICATION_CHECK_FAILED", message: "We could not complete the dealer verification check. Please retry shortly." });
  }
};

// =============================
// 🔒 REQUIRE DEALER VERIFICATION (WARN ONLY)
// =============================
// Logs verification status but doesn't block requests
// Used for gradual rollout and monitoring
export const requireDealerVerificationWarn = async (req, res, next) => {
  try {
    const userId = req.user.id;

    const dealer = await Dealer.findOne({ user: userId });
    if (!dealer) {
      logWarn("Dealer profile not found", { userId });
      req.dealer = dealer;
      return next();
    }

    if (dealer.approved === true) {
      req.dealer = dealer;
      return next();
    }

    const verification = await DealerVerification.findOne({ user: userId });

    if (!verification) {
      logWarn("Dealer verification not submitted", { userId, dealerId: dealer._id });
      req.dealer = dealer;
      return next();
    }

    if (verification.verificationStatus !== "approved") {
      logWarn("Dealer not verified", {
        userId,
        dealerId: dealer._id,
        verificationStatus: verification.verificationStatus,
        path: req.path,
      });
    }

    req.dealer = dealer;
    req.verification = verification;
    next();
  } catch (err) {
    logError("Dealer verification warn middleware error", err);
    req.dealer = null;
    next();
  }
};

// =============================
// 📋 GET VERIFICATION MESSAGE
// =============================
const getVerificationMessage = (status) => {
  const messages = {
    pending: "Your verification is pending review",
    under_review: "Your verification is under review",
    approved: "Verification approved",
    rejected: "Your verification was rejected",
    suspended: "Your account has been suspended",
  };
  return messages[status] || "Verification status unknown";
};

// =============================
// 📋 GET REQUIRED ACTION
// =============================
const getRequiredAction = (status) => {
  const actions = {
    none: "submit_verification",
    pending: "wait_for_review",
    under_review: "wait_for_review",
    approved: "none",
    rejected: "resubmit_verification",
    suspended: "contact_support",
  };
  return actions[status] || "contact_support";
};

// =============================
// 🔒 CHECK DEALER VERIFICATION STATUS
// =============================
// Helper function to check verification status without blocking
export const checkDealerVerificationStatus = async (userId) => {
  try {
    const dealer = await Dealer.findOne({ user: userId });
    if (!dealer) return { verified: false, reason: "no_dealer_profile" };

    const verification = await DealerVerification.findOne({ user: userId });

    if (verification?.verificationStatus === "suspended") {
      return { verified: false, reason: "suspended", suspensionReason: verification.suspensionReason || dealer.suspensionReason || null };
    }
    if (verification?.verificationStatus === "rejected") {
      return { verified: false, reason: "rejected", rejectionReason: verification.rejectionReason || null };
    }

    // Legacy approval is only a fallback when no newer blocking decision exists.
    if (dealer.approved === true && (!verification || verification.verificationStatus === "approved")) {
      return { verified: true, reason: verification ? "approved" : "legacy_approval" };
    }

    if (!verification) return { verified: false, reason: "no_verification" };

    if (verification.verificationStatus === "approved") {
      return { verified: true, reason: "approved" };
    }

    return {
      verified: false,
      reason: verification.verificationStatus,
      verificationStatus: verification.verificationStatus,
      rejectionReason: verification.rejectionReason,
    };
  } catch (err) {
    logError("Check dealer verification status error", err, { userId });
    return { verified: false, reason: "error" };
  }
};
