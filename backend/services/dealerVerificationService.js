import { create, findOne, findById, update, updateMany, findAll, count } from "../db/index.js";
import { PAPERWORK_ITEMS, PAPERWORK_KEYS } from "../config/dealerPaperwork.js";
import { createOtpChallenge, verifyOtpChallenge } from "./otpService.js";

export const VERIFICATION_STATUSES = Object.freeze(["pending", "approved", "rejected", "suspended"]);
const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 3;

const progressFor = (verification) => {
  const documents = verification?.documents || {};
  const checks = PAPERWORK_KEYS; // the catalogue, not a hand-written list
  const completed = checks.filter((key) => documents[key]?.verified === true).length;
  return { completed, total: checks.length, percentage: Math.round((completed / checks.length) * 100) };
};

export const getDealerVerification = (userId) => findOne("dealer_verifications", { user: userId });

export const submitDealerVerification = async (userId, documents = {}) => {
  const dealer = await findOne("dealers", { user: userId });
  if (!dealer) throw Object.assign(new Error("Dealer profile required before verification"), { statusCode: 400 });

  let verification = await getDealerVerification(userId);
  if (verification && !["rejected", "pending"].includes(verification.verificationStatus)) {
    throw Object.assign(new Error(`Verification already ${verification.verificationStatus}`), { statusCode: 409 });
  }

  const nextDocuments = { ...(verification?.documents || {}) };
  // Only catalogue entries are merged, and only when supplied: an omitted optional item never wipes what is already on file.
  for (const [key, def] of Object.entries(PAPERWORK_ITEMS)) {
    if (def.kind !== "entry") continue;
    if (documents[key]) nextDocuments[key] = { ...documents[key], verified: false };
  }
  if (documents.phoneVerification) {
    nextDocuments.phoneVerification = {
      phoneNumber: documents.phoneVerification.phoneNumber,
      verified: false,
    };
  }

  const payload = {
    user: userId,
    dealer: dealer.id,
    verificationStatus: "pending",
    documents: nextDocuments,
    submittedAt: new Date().toISOString(),
    rejectionReason: null,
    rejectionDetails: {},
    reviewedAt: null,
    reviewedBy: null,
    adminNotes: null,
    // A (re)submission answers any outstanding request for information.
    infoRequestedAt: null,
    infoRequestedBy: null,
    infoRequestMessage: null,
  };
  verification = verification
    ? await update("dealer_verifications", verification.id, payload)
    : await create("dealer_verifications", payload);

  return { verification, progress: progressFor(verification) };
};

export const requestDealerOtp = async (userId, phoneNumber) => {
  const verification = await getDealerVerification(userId);
  if (!verification) throw Object.assign(new Error("Submit dealer verification before phone verification"), { statusCode: 400 });

  const challenge = await createOtpChallenge({
    userId,
    purpose: "dealer_phone_verification",
    channel: "sms",
    recipient: phoneNumber,
    eventType: "otp",
  });

  const documents = { ...(verification.documents || {}) };
  documents.phoneVerification = {
    ...(documents.phoneVerification || {}),
    phoneNumber,
    verified: false,
  };
  const updated = await update("dealer_verifications", verification.id, { documents });
  return { verification: updated, expiresAt: challenge.expiresAt, challengeId: challenge.challengeId };
};

export const verifyDealerOtp = async (userId, otp) => {
  const verification = await getDealerVerification(userId);
  if (!verification) throw Object.assign(new Error("Submit dealer verification before phone verification"), { statusCode: 400 });

  const result = await verifyOtpChallenge({
    userId,
    purpose: "dealer_phone_verification",
    code: otp,
  });

  if (!result.valid) return result;

  const documents = { ...(verification.documents || {}) };
  documents.phoneVerification = { ...(documents.phoneVerification || {}), verified: true };
  const updated = await update("dealer_verifications", verification.id, { documents });
  return { valid: true, verification: updated, challengeId: result.challengeId };
};

export const listDealerVerifications = async ({ status, page = 1, limit = 20 } = {}) => {
  const p = Math.max(1, Number(page) || 1);
  const l = Math.min(100, Math.max(1, Number(limit) || 20));
  const supportedStatuses = ["pending", "approved", "rejected", "suspended"];
  if (status && !supportedStatuses.includes(String(status))) {
    throw Object.assign(new Error("Unsupported dealer verification status filter"), { statusCode: 400 });
  }
  const filters = status ? { verificationStatus: status } : {};
  const result = await findAll("dealer_verifications", {
    filters, orderBy: "submittedAt", ascending: false, limit: l, offset: (p - 1) * l, count: true,
  });
  return { items: result.data, pagination: { page: p, limit: l, total: result.count || 0, pages: Math.ceil((result.count || 0) / l) } };
};

export const mapApplicationGuard = (err) => {
  if (/APPLICATION_NOT_SUBMITTED/.test(String(err?.message || "")) || err?.code === "55000") {
    throw Object.assign(new Error("The application is a draft or was withdrawn by its owner, so it cannot be decided. Nothing was changed."), { statusCode: 409, code: "APPLICATION_NOT_SUBMITTED" });
  }
  throw err;
};

export const transitionDealerVerification = async (verificationId, status, actorId, details = {}) => {
  if (!VERIFICATION_STATUSES.includes(status)) throw Object.assign(new Error("Invalid verification status"), { statusCode: 400 });
  const current = await findById("dealer_verifications", verificationId);
  if (!current) throw Object.assign(new Error("Verification not found"), { statusCode: 404 });
  const allowed = {
    pending: ["approved", "rejected", "suspended"],
    rejected: ["pending"],
    approved: ["suspended"],
    suspended: ["approved"],
  };
  if (!allowed[current.verificationStatus]?.includes(status)) {
    throw Object.assign(new Error(`Invalid verification transition: ${current.verificationStatus} -> ${status}`), { statusCode: 409 });
  }
  // STAGE 5: compare-and-swap on the status we validated. Two concurrent decisions (e.g. approve vs reject)
  // can no longer both succeed: the loser updates zero rows and receives 409 instead of overwriting the winner.
  // The data layer refuses to decide a draft/withdrawn application (gov__guard_decision_needs_submission, SQLSTATE 55000). That is a
  // business-rule conflict, not a server fault: surface it as 409 rather than a generic 500.
  const swapped = await updateMany("dealer_verifications", { id: verificationId, verificationStatus: current.verificationStatus }, {
    verificationStatus: status,
    reviewedAt: new Date().toISOString(),
    reviewedBy: actorId,
    rejectionReason: status === "rejected" ? details.rejectionReason || "Verification rejected" : null,
    rejectionDetails: status === "rejected" ? details.rejectionDetails || {} : {},
    adminNotes: details.adminNotes ?? current.adminNotes ?? null,
    suspensionReason: status === "suspended" ? details.suspensionReason || "Dealer suspended" : null,
    suspensionExpiresAt: status === "suspended" && details.suspensionDays ? new Date(Date.now() + Number(details.suspensionDays) * 86400000).toISOString() : null,
    // A decision resolves any outstanding request for information (the DB constraint allows one only while pending);
    // the request itself remains in the audit log.
    infoRequestedAt: null,
    infoRequestedBy: null,
    infoRequestMessage: null,
  }).catch(mapApplicationGuard);
  if (!Array.isArray(swapped) || swapped.length !== 1) {
    throw Object.assign(new Error("Verification changed while you were deciding. Reload and review the current status."), { statusCode: 409 });
  }
  const verification = swapped[0];
  const dealer = await findById("dealers", current.dealer);
  if (dealer) {
    await update("dealers", dealer.id, {
      approved: status === "approved",
      isSuspended: status === "suspended",
      suspensionReason: status === "suspended" ? details.suspensionReason || "Dealer suspended" : null,
      verifiedAt: status === "approved" ? new Date().toISOString() : dealer.verifiedAt,
    });
  }
  return verification;
};

/**
 * CORE PLATFORM: ask the applicant for more information. The application stays `pending` (it is waiting on the applicant, not
 * decided); three columns record who asked, when and what. Only a pending application can be sent back, and the write is a
 * compare-and-swap on that status so it can never overwrite a concurrent approve/reject.
 */
export const requestDealerInformation = async (verificationId, actorId, message) => {
  const text = String(message || "").trim();
  if (text.length < 10) throw Object.assign(new Error("Say what information is needed (at least 10 characters)."), { statusCode: 400 });
  if (text.length > 1000) throw Object.assign(new Error("The request is too long (1000 characters maximum)."), { statusCode: 400 });
  const current = await findById("dealer_verifications", verificationId);
  if (!current) throw Object.assign(new Error("Verification not found"), { statusCode: 404 });
  if (current.verificationStatus !== "pending") {
    throw Object.assign(new Error(`Only a pending application can be sent back for information (this one is ${current.verificationStatus}).`), { statusCode: 409 });
  }
  const swapped = await updateMany("dealer_verifications", { id: verificationId, verificationStatus: "pending" }, {
    infoRequestedAt: new Date().toISOString(),
    infoRequestedBy: actorId,
    infoRequestMessage: text,
    reviewedAt: new Date().toISOString(),
    reviewedBy: actorId,
  });
  if (!Array.isArray(swapped) || swapped.length !== 1) {
    throw Object.assign(new Error("Verification changed while you were reviewing it. Reload and review the current status."), { statusCode: 409 });
  }
  return swapped[0];
};

export const getVerificationProgress = progressFor;

/**
 * STAGE 5: one derived, server-computed answer to "where is this dealer?" — never taken from the client.
 * Account creation, email verification, application and approval are distinct stages.
 */
export const deriveDealerOnboardingStage = ({ emailVerified, verification }) => {
  if (emailVerified !== true) return "email_unverified";
  const status = verification?.verificationStatus;
  if (!status) return "application_not_submitted";
  if (status === "pending") return verification?.infoRequestedAt ? "information_requested" : "pending_approval";
  if (status === "approved") return "approved";
  if (status === "rejected") return "rejected";
  if (status === "suspended") return "suspended";
  return "unknown";
};
