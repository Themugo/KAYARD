// KAYARD canonical dealer verification controller.
// All persistence goes through dealerVerificationService + db adapter.
import { findById, findAll, updateMany, count } from "../db/index.js";
import {
  submitDealerVerification,
  getDealerVerification,
  requestDealerOtp,
  verifyDealerOtp,
  listDealerVerifications,
  transitionDealerVerification,
  requestDealerInformation,
  getVerificationProgress,
  deriveDealerOnboardingStage,
} from "../services/dealerVerificationService.js";
import { sendNotification } from "../services/notification.service.js";
import { getDealerPaperworkPolicy, validateSubmission } from "../services/dealerPaperwork.service.js";
import { logInfo, logError } from "../utils/logger.js";

const maskPhone = (phone) => String(phone || "").replace(/(\d{3})\d{6}(\d{2})/, "$1******$2");

export const submitVerification = async (req, res) => {
  try {
    // Same rule as PUT /api/dealer/onboarding: documents are checked against the owner-saved configuration, fail closed.
    const policy = await getDealerPaperworkPolicy();
    if (!policy.items) return res.status(503).json({ success: false, code: "DEALER_PAPERWORK_UNAVAILABLE", message: "The paperwork requirements could not be loaded. Try again shortly." });
    const existing = (await getDealerVerification(req.user.id))?.documents || {};
    const checked = validateSubmission(req.body?.documents || {}, policy.items, { existing });
    if (!checked.ok) return res.status(400).json({ success: false, code: "DEALER_PAPERWORK_INVALID", message: checked.errors.map((e) => e.message).join(" "), errors: checked.errors });
    const result = await submitDealerVerification(req.user.id, checked.accepted);
    // STAGE 5: acknowledge the APPLICATION (received ≠ verified email ≠ approved). Best effort: a
    // notification failure never turns a saved application into an error.
    await sendNotification({
      userId: req.user.id,
      title: "Dealer application received",
      message: "We've received your dealer application. It is now waiting for review — you will be notified of the decision. Receiving your application does not mean your dealer account is approved yet.",
      type: "verification",
    }).catch((e) => logError("Dealer application acknowledgement failed", e));
    // Tell the platform team an application is now reviewable (best effort; in-app only so it never e-mails every admin).
    try {
      const applicant = await findById("users", req.user.id, "id,name,email,businessName");
      const admins = await findAll("users", { filters: { role: { $in: ["admin", "superadmin"] } }, select: "id", limit: 50 });
      await Promise.all((admins || []).map((a) => sendNotification({
        userId: a.id, channels: [], type: "verification", link: "/?nav=admin",
        title: "Dealer application ready for review",
        message: `${applicant?.businessName || applicant?.name || "A dealer"} (${applicant?.email || "no e-mail"}) submitted a dealer application and is waiting for a decision.`,
        data: { dealerUserId: String(req.user.id) },
      })));
    } catch (e) { logError("Admin dealer-application notification failed", e); }
    return res.json({ success: true, message: "Verification submitted successfully", verification: result.verification, progress: result.progress });
  } catch (err) {
    logError("Submit verification error", err);
    return res.status(err.statusCode || 500).json({ success: false, message: err.statusCode ? err.message : "Failed to submit verification" });
  }
};

export const getVerificationStatus = async (req, res) => {
  try {
    const verification = await getDealerVerification(req.user.id);
    // STAGE 5: tell the client where the dealer is on the journey in plain, non-overlapping terms.
    const onboardingStage = deriveDealerOnboardingStage({ emailVerified: req.user.emailVerified === true, verification });
    if (!verification) return res.json({ success: true, verificationStatus: "none", onboardingStage, message: "No verification submitted" });
    return res.json({ success: true, verification, onboardingStage, progress: getVerificationProgress(verification) });
  } catch (err) {
    logError("Get verification status error", err);
    return res.status(500).json({ success: false, message: "Failed to get verification status" });
  }
};

export const requestPhoneVerification = async (req, res) => {
  try {
    const user = await findById("users", req.user.id);
    if (!user) return res.status(404).json({ success: false, message: "User not found" });
    const phoneNumber = String(user.phone || req.body?.phoneNumber || "").trim();
    if (!phoneNumber) return res.status(400).json({ success: false, message: "Phone number required" });
    if (!/^(?:\+?254|0)?7\d{8}$/.test(phoneNumber))  /* STAGE 5C: registration stores 2547XXXXXXXX (no "+"), which the old pattern rejected for every registered dealer */ return res.status(400).json({ success: false, message: "Invalid Kenyan phone number format" });
    const result = await requestDealerOtp(req.user.id, phoneNumber);
    return res.json({ success: true, message: "Verification code sent", expiresAt: result.expiresAt, phoneNumber: maskPhone(phoneNumber) });
  } catch (err) {
    logError("Request phone verification error", err);
    if (err?.code === "OTP_DELIVERY_UNAVAILABLE") return res.status(503).json({ success: false, message: "We couldn't send a verification code right now. Please try again shortly." });
    return res.status(err.statusCode || 502).json({ success: false, message: err.statusCode ? err.message : "Failed to send verification code" });
  }
};

export const verifyOTP = async (req, res) => {
  try {
    const otp = String(req.body?.otp || "").trim();
    if (!/^\d{6}$/.test(otp)) return res.status(400).json({ success: false, message: "Enter a valid 6-digit code" });
    const result = await verifyDealerOtp(req.user.id, otp);
    if (!result.valid) return res.status(400).json({ success: false, message: "Invalid verification code", remainingAttempts: result.remainingAttempts });
    await updateMany("users", { id: req.user.id }, { phoneVerified: true });
    return res.json({ success: true, message: "Phone verified successfully", verification: result.verification });
  } catch (err) {
    logError("Verify OTP error", err);
    return res.status(err.statusCode || 500).json({ success: false, message: err.statusCode ? err.message : "Failed to verify phone" });
  }
};

export const getAllVerifications = async (req, res) => {
  try {
    const result = await listDealerVerifications(req.query || {});
    // The service intentionally returns canonical verification rows. Resolve related records
    // here so the admin UI never has to guess whether user/dealer are IDs or objects.
    const verifications = await Promise.all(result.items.map(async (verification) => {
      const [user, dealer] = await Promise.all([
        verification.user ? findById("users", verification.user) : null,
        verification.dealer ? findById("dealers", verification.dealer) : null,
      ]);
      return { ...verification, user, dealer };
    }));
    const statuses = ["pending", "approved", "rejected", "suspended"];
    const statusCounts = await Promise.all(statuses.map(async (status) => [status, await count("dealer_verifications", { verificationStatus: status })]));
    const summary = Object.fromEntries(statusCounts);
    summary.total = await count("dealer_verifications");
    return res.json({ success: true, verifications, pagination: result.pagination, summary });
  } catch (err) {
    logError("Get all verifications error", err);
    return res.status(err.statusCode || 500).json({ success: false, message: err.statusCode ? err.message : "Failed to get verifications" });
  }
};

export const getVerificationById = async (req, res) => {
  try {
    const verification = await findById("dealer_verifications", req.params.id);
    if (!verification) return res.status(404).json({ success: false, message: "Verification not found" });
    return res.json({ success: true, verification, progress: getVerificationProgress(verification) });
  } catch (err) {
    logError("Get verification by ID error", err);
    return res.status(500).json({ success: false, message: "Failed to get verification" });
  }
};

/** The single effective-restriction mechanism (verification status + dealers + users.status + notification). Used by the direct
 *  Super Admin path AND by an approved suspension request, so there is one implementation of what "suspended" means. */
export const applyVerificationTransition = async (verificationId, status, actorId, body, message) => {
  const verification = await transitionDealerVerification(verificationId, status, actorId, body || {});
  const targetUserId = verification.user;
  if (targetUserId) {
    const userStatus = status === "approved" ? "approved" : status === "rejected" ? "rejected" : status === "suspended" ? "suspended" : null;
    if (userStatus) await updateMany("users", { id: targetUserId }, { status: userStatus });
    await sendNotification({ userId: targetUserId, title: message.title, message: message.body(verification), type: "verification" }).catch((e) => logError("Verification notification failed", e));
    if (status === "approved") await updateMany("cars", { dealer: targetUserId }, { isVerifiedDealer: true });
  }
  return verification;
};
export const SUSPEND_MESSAGE = {
  success: "Dealer suspended successfully", title: "Account Suspended", body: (v) => `Your dealer account has been suspended: ${v.suspensionReason || "See your account for details."}`,
};

const transition = async (req, res, status, message) => {
  try {
    const verification = await transitionDealerVerification(req.params.id, status, req.user.id, req.body || {});
    const targetUserId = verification.user;
    if (targetUserId) {
      const userStatus = status === "approved" ? "approved" : status === "rejected" ? "rejected" : status === "suspended" ? "suspended" : null;
      if (userStatus) await updateMany("users", { id: targetUserId }, { status: userStatus });
      await sendNotification({ userId: targetUserId, title: message.title, message: message.body(verification), type: "verification" }).catch((e) => logError("Verification notification failed", e));
      if (status === "approved") {
        // Approval is a one-time onboarding decision. Mark the dealer trust attribute only; the dealer publishes their own drafts
        // (no per-listing approval). Platform fraud/safety enforcement and suspension remain separate.
        await updateMany("cars", { dealer: targetUserId }, { isVerifiedDealer: true });
      }
    }
    return res.json({ success: true, message: message.success, verification });
  } catch (err) {
    logError(`Verification transition ${status} failed`, err);
    return res.status(err.statusCode || 500).json({ success: false, message: err.statusCode ? err.message : `Failed to ${status} verification` });
  }
};

export const approveVerification = (req, res) => transition(req, res, "approved", {
  success: "Verification approved successfully", title: "Verification Approved", body: () => "Your dealer application has been approved. You can now publish listings, add staff and run your dealership yourself; KAYARD.KE does not approve individual listings or team changes.",
});
export const rejectVerification = (req, res) => transition(req, res, "rejected", {
  success: "Verification rejected", title: "Verification Rejected", body: (v) => `Your dealer verification was rejected: ${v.rejectionReason || "Please update your documents and resubmit."}`,
});
export const REINSTATE_MESSAGE = {
  success: "Dealer reinstated successfully", title: "Account Reinstated", body: () => "Your dealer account has been reinstated. You can resume normal operations.",
};
export const suspendDealer = (req, res) => transition(req, res, "suspended", SUSPEND_MESSAGE);
export const reinstateDealer = (req, res) => transition(req, res, "approved", {
  success: "Dealer reinstated successfully", title: "Account Reinstated", body: () => "Your dealer account has been reinstated. You can resume normal operations.",
});

/** CORE PLATFORM: an administrator asks the applicant for more information; the application stays pending. */
export const requestMoreInformation = async (req, res) => {
  try {
    const verification = await requestDealerInformation(req.params.id, req.user.id, req.body?.message);
    if (verification.user) {
      await sendNotification({
        userId: verification.user,
        title: "More information needed for your dealer application",
        message: `KAYARD.KE needs more information before it can decide your dealer application: ${verification.infoRequestMessage} Update your details and resubmit; your application stays in the queue.`,
        type: "verification",
      }).catch((e) => logError("Information-request notification failed", e));
    }
    return res.json({ success: true, message: "Information requested from the applicant", verification });
  } catch (err) {
    logError("Request more information failed", err);
    return res.status(err.statusCode || 500).json({ success: false, message: err.statusCode ? err.message : "Failed to request information" });
  }
};
