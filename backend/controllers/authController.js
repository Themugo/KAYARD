import { STAFF_ROLES as PLATFORM_STAFF_ROLES, getEffectivePermissions, PERM } from "../config/roles.js";
import { isEmailVerificationRequired } from "../utils/emailVerificationPolicy.js";
import * as ownerMfa from "../services/ownerMfa.service.js";
import User from "../models/User.js";
import UserAuth from "../models/UserAuth.js";
import { getDealerApprovalProjection } from "../services/dealerApprovalGate.service.js";
import RefreshToken from "../models/RefreshToken.js";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import { formatPhone } from "../utils/format.js";
import * as R from "../utils/response.js";
import PlatformConfig from "../models/PlatformConfig.js";
import { sendNotification } from "../services/notification.service.js";
import { deliver } from "../services/communicationGateway.service.js";
// Email templates are loaded lazily so auth module load does not depend on the mail stack.
const escHtml = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
// Building an email must NEVER fail registration/recovery: fall back to a minimal escaped body.
const buildEmail = async (builder, args, fallback) => {
  try {
    return (await import("../services/email.service.js"))[builder](args);
  } catch (e) {
    console.warn("⚠️ Email template build failed, using plain fallback:", e.message);
    return fallback;
  }
};
import { emitCommunication, COMMUNICATION_EVENTS } from "../services/communicationEvents.service.js";
import { generateAccessToken, generateRefreshToken } from "../utils/generateToken.js";
import { invalidateUserCache } from "../middleware/auth.js";
import { checkPasswordStepUp, needsPhoneStepUp } from "../utils/stepUp.js"; // Phase 14.9
import { recordFailedAttempt, recordSuccessfulAttempt } from "../middleware/accountLockout.js";
import { logError, logWarn } from '../infrastructure/logging/index.js';
import { getSupabase } from '../utils/supabase.js';
import { mapRowIn } from '../utils/fieldMap.js';
import { isOwnerUser, isReservedOwnerEmail, isUnverifiedOwner, OWNER_IDENTITY_UNVERIFIED_RESPONSE } from '../config/owners.js'; // STAGE 5A/5B: owner identity gate
import { enforceMaintenance } from '../middleware/maintenanceEnforcement.js'; // central maintenance policy (scope + audience)
import { hasTechnicalRecovery } from '../config/maintenancePolicy.js';
import { getOnboardingPolicy, isPolicyTrusted } from '../services/onboardingPolicy.service.js'; // STAGE 5
import { parseReferralCode, referrerEligible } from '../utils/referralGuards.js'; // STAGE 4A (G9): string-only code; self/suspended referrer excluded
import { validateCompanyName } from '../utils/companyName.js'; // a dealer is a business: company name, never a personal name
const STAFF_ROLES = [
  "admin",
  "superadmin",
  "marketing",
  "technical_support",
  "hr",
  "accounts",
  "escrow_officer",
  "ad_manager",
  "moderator",
];

// Single-use email tokens (verify + password reset) are stored as SHA-256
// hashes so a database leak does not expose usable tokens.
const hashToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");
const normalizeEmail = (email) => String(email || "").normalize("NFKC").trim().toLowerCase();

const requiresEmailVerification = () => isEmailVerificationRequired();

const assertEmailDeliverySucceeded = (delivery, purpose) => {
  if (!delivery || delivery.status !== "sent") {
    const reason = delivery?.lastError || "Brevo did not confirm the email delivery";
    throw new Error(`${purpose} email delivery failed: ${reason}`);
  }
  return delivery;
};

// H-1 FIX: Strip sensitive fields before sending user data in any response.
// Without this, bankAccount, mpesaBusiness, paymentDetails, phoneOTP, emailVerifyToken,
// password reset tokens, and internal flags leak to the client.
const SAFE_USER_FIELDS = [
  "_id", "id", "name", "email", "role", "phone", "avatar", "status", "accessState",
  "dealerApprovalStatus", "dealerVerificationStatus", "dealerCanPublish", "dealerApprovalProjectionAvailable", "isBanned", "approved", "location", "dealerRating", "bio",
  "businessName", "businessType", "createdAt", "updatedAt",
  "lastLogin", "lastLoginAt", "referralCode", "credits",
  "emailVerified", "phoneVerified", "verificationStatus",
  "mustChangePassword",
  "dealerPackage", "packageListingMax", "packageFeatures", "packageExpiresAt",
  "packageAutoRenew", "subscriptionStatus", "wholesale", "deactivatedAt",
];

export const serializeUser = (user, authState = null) => {
  const raw = typeof user.toObject === "function" ? user.toObject() : user;
  const role = isOwnerUser(raw) ? "superadmin" : raw.role;
  const safe = {};
  for (const field of SAFE_USER_FIELDS) {
    if (raw[field] !== undefined) safe[field] = raw[field];
  }
  if (safe._id === undefined && raw.id !== undefined) {
    safe._id = String(raw.id);
  }
  safe.role = role;
  if (authState && authState.mustChangePassword !== undefined) {
    safe.mustChangePassword = Boolean(authState.mustChangePassword);
  }
  safe.isOwner = isOwnerUser(raw);
  // Display hint only (the server re-checks on every maintenance-control request): this account holds the explicit, owner-granted platform_recovery permission.
  if (!safe.isOwner && hasTechnicalRecovery(raw)) safe.platformRecovery = true;
  return safe;
};

export const serializeAuthUser = async (user, authState = null) => {
  const raw = typeof user?.toObject === "function" ? user.toObject() : { ...user };
  if (String(raw.role || "").toLowerCase() === "dealer") {
    const userId = raw._id || raw.id;
    try {
      // Read the canonical approval columns directly from Supabase. This projection is deliberately
      // independent of the legacy model field mapper: a mapper/schema mismatch must not silently turn
      // an approved dealer into a pending UI state. Operational APIs still enforce their own DB-backed gates.
      const supabase = getSupabase();
      if (!userId || !supabase) throw new Error("Dealer approval projection is unavailable: missing user identity or database client");
      const [dealerResult, verificationResult] = await Promise.all([
        supabase.from("dealers").select("approved,is_suspended").eq("user", userId).maybeSingle(),
        supabase.from("dealer_verifications").select("verification_status").eq("user", userId).order("updated_at", { ascending: false, nullsFirst: false }).order("id", { ascending: false }).limit(1).maybeSingle(),
      ]);
      if (dealerResult.error) throw Object.assign(new Error("Dealer profile lookup failed", { cause: dealerResult.error }), { stage: "dealer_profile", code: dealerResult.error.code });
      if (verificationResult.error) throw Object.assign(new Error("Dealer verification lookup failed", { cause: verificationResult.error }), { stage: "dealer_verification", code: verificationResult.error.code });
      Object.assign(raw, getDealerApprovalProjection({
        user: raw,
        dealer: dealerResult.data ? { approved: dealerResult.data.approved, is_suspended: dealerResult.data.is_suspended } : null,
        verification: verificationResult.data ? { verification_status: verificationResult.data.verification_status } : null,
      }), { dealerApprovalProjectionAvailable: true });
    } catch (error) {
      // Fail closed, but make projection failures observable instead of silently hiding the cause.
      logWarn("Dealer approval projection lookup failed; keeping dealer UI restricted", {
        userId: userId ? String(userId) : null,
        reason: error?.message || "unknown projection error",
        stage: error?.stage || "projection",
        databaseCode: error?.code || null,
      });
      Object.assign(raw, { dealerApprovalStatus: "unavailable", dealerVerificationStatus: "unavailable", dealerCanPublish: false, dealerApprovalProjectionAvailable: false });
    }
  }
  const safe = serializeUser(raw, authState);
  // Own-session permission projection only; raw grant/revoke records stay private.
  if (PLATFORM_STAFF_ROLES.includes(safe.role)) {
    safe.effectivePermissions = (safe.isOwner ? Object.values(PERM) : getEffectivePermissions(raw)).filter(p => Object.values(PERM).includes(p) && (p !== PERM.PLATFORM_RECOVERY || safe.isOwner || safe.platformRecovery === true));
  }
  return safe;
};

// =============================
// 🍪 COOKIE CONFIG
// =============================
// NOTE: Using sameSite: "lax" for production to work with Vercel+Render setup.
// Vercel rewrite makes API appear same-origin, so "lax" is appropriate.
// "none" is only needed for truly separate cross-origin domains.
const sendRefreshToken = (res, token) => {
  res.cookie("refreshToken", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
};

const sendAccessToken = (res, token) => {
  // FIX: Access token cookie maxAge was 7 days — identical to the refresh token.
  // This meant the access token never effectively expired in the browser even though
  // the JWT payload had a 1h expiry, widening the token-theft window.
  // Now set to 1 hour to match ACCESS_EXPIRES in generateToken.js.
  const ACCESS_COOKIE_MS = parseInt(process.env.ACCESS_COOKIE_MS || "") || 60 * 60 * 1000; // default 1h
  res.cookie("token", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: ACCESS_COOKIE_MS,
  });
};

// =============================
// 🧾 RESPONSE FORMAT
// =============================
const sendAuthResponse = async (res, user, oldRefreshToken = null, req = null, tokenVersion = 0, authState = null) => {
  const safeUser = await serializeAuthUser(user, authState);
  const refreshTokenExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  let sessionId = null;
  let familyId = null;
  let newRefreshToken;

  if (oldRefreshToken) {
    // Rotation is atomic in PostgreSQL. The old token is claimed once; a second
    // concurrent use is treated as refresh-token reuse and the family is revoked.
    const existing = await RefreshToken.findByTokenHash(oldRefreshToken);
    if (!existing) throw Object.assign(new Error("Refresh token not found"), { code: "AUTH_REFRESH_INVALID" });
    // IMPORTANT: do not reject a revoked/expired stored token here. The
    // PostgreSQL rotation RPC deliberately receives the historical token so
    // it can atomically classify replay as refresh-token reuse and revoke the
    // entire family. Returning early here would make that security control
    // unreachable for a replayed token.
    familyId = existing.familyId;
    newRefreshToken = generateRefreshToken(user, tokenVersion, familyId);
    const result = await RefreshToken.rotate({
      oldToken: oldRefreshToken, newToken: newRefreshToken, user: user._id, tokenVersion,
      deviceId: req?.body?.deviceId || req?.headers["x-device-id"] || existing.deviceId || "unknown",
      userAgent: req?.headers["user-agent"] || existing.userAgent || "",
      ipAddress: req?.ip || req?.connection?.remoteAddress || existing.ipAddress || "",
      expiresAt: refreshTokenExpiresAt, familyId,
    });
    if (result?.status === "reuse_detected") {
      await UserAuth.findOneAndUpdate({ user: user._id }, { $inc: { tokenVersion: 1 } });
      invalidateUserCache(user._id);
      throw Object.assign(new Error("Refresh token reuse detected. Please sign in again."), { code: "AUTH_REFRESH_REUSED" });
    }
    if (result?.status !== "rotated") throw Object.assign(new Error("Refresh token rotation failed"), { code: "AUTH_REFRESH_INVALID" });
    sessionId = result.session_id;
  } else {
    familyId = crypto.randomUUID();
    newRefreshToken = generateRefreshToken(user, tokenVersion, familyId);
    const session = await RefreshToken.createSession({
      user: user._id, token: newRefreshToken, tokenVersion, familyId,
      deviceId: req?.body?.deviceId || req?.headers["x-device-id"] || "unknown",
      userAgent: req?.headers["user-agent"] || "",
      ipAddress: req?.ip || req?.connection?.remoteAddress || "",
      expiresAt: refreshTokenExpiresAt,
    });
    sessionId = session.sessionId;
  }

  const accessToken = generateAccessToken(user, tokenVersion, sessionId);
  sendRefreshToken(res, newRefreshToken);
  sendAccessToken(res, accessToken);
  return res.json({ success: true, user: safeUser });
};

const notifyAdminsOfPendingSeller = async (seller) => {
  try {
    const admins = await User.find({ role: { $in: STAFF_ROLES } })
      .select("_id email")
      .lean();

    await Promise.all(
      admins.map((admin) =>
        emitCommunication({
          userId: admin._id,
          eventType: COMMUNICATION_EVENTS.DEALER_SUBMITTED,
          category: "system",
          title: "New seller approval pending",
          message: `${seller.businessName || seller.name} (${seller.email}) registered as a ${seller.role} and is awaiting approval.`,
          channels: ["in_app", "email"],
          metadata: { sellerId: seller._id, role: seller.role, sellerType: seller.role, sourceEvent: "seller.approval_pending" },
        }),
      ),
    );
  } catch (err) {
    console.warn("⚠️  Pending seller admin notification failed:", err.message);
  }
};

// =============================
// 📝 REGISTER
// =============================

// ----- Registration idempotency (lost-response recovery) -----
// The browser sends ONE Idempotency-Key per logical registration attempt and re-sends the SAME key when the outcome of an
// attempt is unknown (timeout, dropped connection). The email-verification token is then derived (HMAC with a server secret)
// from key + normalised email + effective role + password, so a retry of the same attempt is recognised by comparing the
// stored token hash. No schema change and no extra store. A key alone proves nothing: a different key, password or role,
// a missing/malformed key, or an already verified account all fall through to the ordinary 409 "account exists" answer.
const REGISTRATION_IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_-]{16,128}$/;
const parseRegistrationIdempotencyKey = (raw) => {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" && REGISTRATION_IDEMPOTENCY_KEY_RE.test(value) ? value : null;
};
// The domain-separation label was renamed with the brand. Accounts created by an attempt made before the rename stored a token
// derived with the previous label, so a retry of such an attempt is still recognised (isReplayOfSameAttempt tries both).
const REGISTRATION_TOKEN_LABEL = "kayard-registration-v1";
const LEGACY_REGISTRATION_TOKEN_LABEL = "kayad-registration-v1";
const deriveRegistrationVerifyToken = ({ key, email, role, password }, label = REGISTRATION_TOKEN_LABEL) => {
  const secret = process.env.JWT_SECRET;
  if (!key || !secret) return null;
  return crypto.createHmac("sha256", secret)
    .update([label, key, email, role, password].join("\u0000"))
    .digest("hex");
};
const registrationMessage = (role) => role === "dealer"
  ? "Dealer account created. Please verify your email and complete business verification. Your dealership must be approved by an authorised administrator before you can publish listings or use approval-sensitive business features. While your application is reviewed, you may prepare private vehicle drafts that only your business can see. Approval does not publish drafts automatically."
  : "Personal Account created. You can buy and sell from this account. Please verify your email before signing in.";

const buildRegistrationVerificationPayload = async (user, verifyToken) => {
  const verifyUrl = `${process.env.FRONTEND_URL || "https://kayard.co.ke"}/verify-email?token=${encodeURIComponent(verifyToken)}`;
  return {
    userId: user.id,
    channel: "email",
    eventType: COMMUNICATION_EVENTS.EMAIL_VERIFICATION,
    templateCode: "account_verification_email",
    recipient: user.email,
    ...(await buildEmail("buildRegistrationEmail", {
      name: user.name,
      role: user.role,
      verifyUrl
    }, {
      subject: "Welcome to KAYARD.KE - Verify Your Email",
      text: user.role === "dealer"
        ? `Welcome to KAYARD.KE, ${user.name || "there"}. We have received your dealer application. Please verify your email. Email verification does not mean dealer approval; your business application must still be reviewed. We will notify you when a decision is made. Verification link: ${verifyUrl} (expires in 24 hours). If you did not create an account, ignore this email.`
        : `Welcome to KAYARD.KE, ${user.name || "there"}. Your Personal Account lets you browse and buy vehicles and also sell privately from the same account. Verify your email to activate your account. Verification link: ${verifyUrl} (expires in 24 hours). If you did not create an account, ignore this email.`,
      html: user.role === "dealer"
        ? `<p>Welcome to KAYARD.KE, ${escHtml(user.name || "there")}.</p><p>We have received your dealer application. Please verify your email. Email verification does not mean dealer approval; your business application must still be reviewed. We will notify you when a decision is made.</p><p><a href="${escHtml(verifyUrl)}">Verify my email</a></p><p>This link expires in 24 hours. If you did not create an account, ignore this email.</p>`
        : `<p>Welcome to KAYARD.KE, ${escHtml(user.name || "there")}.</p><p>Your Personal Account lets you browse and buy vehicles and also sell privately from the same account. Verify your email to activate your account.</p><p><a href="${escHtml(verifyUrl)}">Verify my email</a></p><p>This link expires in 24 hours. If you did not create an account, ignore this email.</p>`,
    })),
    metadata: { verification: true },
    idempotencyKey: `registration-verification:${user.id}`,
  };
};

// True when `existingUser` was created by THIS attempt (unverified, token hash equals the one the attempt would have stored).
const isReplayOfSameAttempt = async (existingUser, ctx) => {
  if (!ctx || !existingUser || existingUser.emailVerified) return false;
  const auth = await UserAuth.findOne({ user: existingUser._id }).select("+emailVerifyToken +emailVerifyExpire");
  if (!auth?.emailVerifyToken) return false;
  const stored = Buffer.from(String(auth.emailVerifyToken));
  const matches = (token) => {
    if (!token) return false;
    const expected = Buffer.from(hashToken(token));
    return expected.length === stored.length && crypto.timingSafeEqual(expected, stored);
  };
  if (matches(ctx.derivedVerifyToken)) return true;
  if (matches(ctx.legacyDerivedVerifyToken)) { ctx.derivedVerifyToken = ctx.legacyDerivedVerifyToken; return true; }
  return false;
};

// The first response was lost but this same attempt created the account: answer exactly as the original success did.
const respondReplay = (res, user, ctx) => {
  void (async () => {
    // deliver() de-duplicates on the idempotency key, so a delivered original is not re-sent.
    await deliver(await buildRegistrationVerificationPayload(user, ctx.derivedVerifyToken));
  })().catch((e) => logError("Verification email dispatch failed (replay)", e, { userId: user.id }));
  return res.status(200).json({
    success: true,
    replayed: true,
    user: serializeUser(user, { tokenVersion: 0, mustChangePassword: false }),

    message: registrationMessage(ctx.role),
  });
};

export const register = async (req, res) => {
  let replayContext = null;
  try {
    let { name, email, password, phone } = req.body;

    if (!name || !email || !password) {
      return R.error(res, "Name, email, and password are required", 400);
    }
    if (password.length < 8) {
      return R.error(res, "Password must be at least 8 characters", 400);
    }
    if (!/[A-Z]/.test(password)) {
      return R.error(res, "Password must contain at least one uppercase letter", 400);
    }
    if (!/[a-z]/.test(password)) {
      return R.error(res, "Password must contain at least one lowercase letter", 400);
    }
    if (!/\d/.test(password)) {
      return R.error(res, "Password must contain at least one number", 400);
    }
    if (!/[^A-Za-z0-9]/.test(password)) {
      return R.error(res, "Password must contain at least one special character", 400);
    }

    email = normalizeEmail(email);

    // STAGE 5A (Gate A, finding A1): the owner identity is an EMAIL (config/owners.js). Public sign-up must never be
    // able to create or claim it, whether or not the owner row exists yet, and the answer must not reveal which.
    // Owner accounts are provisioned out of band (backend/seed.js, email_verified=true).
    if (isReservedOwnerEmail(email)) { // STAGE 5B: designated + current owners + pending owner invitations
      logWarn("Public registration attempted with a reserved platform-owner address", { event: "account.owner_identity_reserved", ip: req.ip });
      return res.status(403).json({ success: false, code: "OWNER_IDENTITY_RESERVED", message: "This email address cannot be used for public registration." });
    }

    const requestedRole = req.body.role || "user";
    // Public account identities are deliberately limited to one Personal Account and one Dealer Account.
    // Buying and selling are capabilities of `user`; dealer remains a separately approved business identity.
    if (!['user', 'dealer'].includes(requestedRole)) {
      return res.status(400).json({ success: false, code: "UNSUPPORTED_ACCOUNT_TYPE", message: "Choose Personal Account or Dealer Account." });
    }
    const role = requestedRole;
    const businessName = String(req.body.businessName || "").trim();
    const location = String(req.body.location || "").trim();

    if (role === "dealer") {
      const company = validateCompanyName(businessName, { personName: req.body.name });
      if (!company.ok) return res.status(400).json({ success: false, code: company.code, message: company.message });
    }
    if (role === "dealer" && !location) {
      return R.error(res, "Location or city is required for dealer registration", 400);
    }

    // STAGE 5: owner-controlled registration policy, enforced server-side BEFORE any side effect.
    // Private-seller registration defaults to open/free; dealer onboarding remains separately controlled.
    if (role === "dealer") {
      const onboarding = await getOnboardingPolicy();
      if (!isPolicyTrusted(onboarding)) {
        return res.status(503).json({ success: false, code: "ONBOARDING_POLICY_UNAVAILABLE", message: "Seller and dealer registration is temporarily unavailable. Please try again shortly." });
      }
      if (onboarding.policy.dealerOnboardingMode === "closed") {
        return res.status(403).json({ success: false, code: "DEALER_REGISTRATION_CLOSED", message: "Dealer registration is not open right now." });
      }
    }

    const idempotencyKey = parseRegistrationIdempotencyKey(req.headers?.["idempotency-key"]);
    const derivedVerifyToken = deriveRegistrationVerifyToken({ key: idempotencyKey, email, role, password });
    const legacyDerivedVerifyToken = deriveRegistrationVerifyToken({ key: idempotencyKey, email, role, password }, LEGACY_REGISTRATION_TOKEN_LABEL);
    replayContext = derivedVerifyToken ? { derivedVerifyToken, legacyDerivedVerifyToken, role } : null;

    const existing = await User.findOne({ email });
    if (existing) {
      if (await isReplayOfSameAttempt(existing, replayContext)) return respondReplay(res, existing, replayContext);
      return R.error(res, "An account with that email already exists", 409);
    }

    let referredBy = null;
    // STAGE 4A (G9): only a plain string may be used as a referral code. A JSON body such as
    // {"referralCode":{"$ne":null}} previously reached User.findOne as an operator object and could
    // attribute the bonus to an arbitrary account. Self-referral is compared on normalised emails
    // and a suspended/deactivated referrer is never credited.
    const referralCode = parseReferralCode(req.body.referralCode || req.query?.ref);
    if (referralCode) {
      const referrer = await User.findOne({ referralCode });
      if (referrerEligible(referrer, email, normalizeEmail)) referredBy = referrer._id;
    }

    const rawPhone = (phone || "").trim();
    const validPhone = rawPhone ? formatPhone(rawPhone) || rawPhone : "";
    const verifyToken = derivedVerifyToken || crypto.randomBytes(32).toString("hex");
    const passwordHash = await bcrypt.hash(password, 12);

    // Identity creation is one PostgreSQL transaction: users + the automatic
    // profiles/dealer triggers + user_auth either all commit or all roll back.
    // This removes the historical half-created-account window between two
    // independent Supabase inserts.
    const { data: createdRow, error: identityError } = await getSupabase().rpc("kayard_register_identity_atomic", {
      p_name: String(name).trim(),
      p_email: email,
      p_role: role,
      p_phone: validPhone,
      p_business_name: businessName || null,
      p_location: location || null,
      p_referred_by: referredBy || null,
      p_password_hash: passwordHash,
      p_email_verify_token: hashToken(verifyToken),
      p_email_verify_expire: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    });
    if (identityError) throw identityError;
    // A registration function that "succeeds" without returning the new user row is a broken/placeholder database
    // function (it was found in that state on the hosted project). Never continue with an empty identity: nothing
    // would have been persisted, yet the caller would be told the account exists and an email would be attempted.
    if (!createdRow || typeof createdRow !== "object" || !createdRow.id) {
      const broken = new Error("kayard_register_identity_atomic returned no user row");
      broken.code = "REGISTER_FUNCTION_INVALID";
      throw broken;
    }

    const user = mapRowIn("users", createdRow);
    const userAuth = { tokenVersion: 0, mustChangePassword: false };

    const verificationPayload = await buildRegistrationVerificationPayload(user, verifyToken);

    // Email delivery is external I/O and must never decide whether registration
    // succeeds. The account, credential row and hashed verification token are
    // already committed above; awaiting the provider here held the request open
    // for up to 30s (browser "timeout of 30000ms exceeded") and, on a provider
    // failure, deleted a valid account (see REGISTRATION_TIMEOUT_FIX_20260930.md).
    // If delivery fails the user simply uses "resend verification", which is
    // rate limited and generic by design.
    void deliver(verificationPayload).catch((e) => {
      logError("Verification email dispatch failed", e, { userId: user.id, event: "account.email_verification" });
    });

    if (role === "dealer") {
      void notifyAdminsOfPendingSeller(user).catch(() => {});
    }

    if (referredBy) {
      void (async () => {
        const REFERRAL_BONUS = Number(process.env.REFERRAL_BONUS_KES) || 500;
        try {
          // STAGE 4A (G9): record first, credit second, and never credit a referee twice. Previously the
          // counter was incremented before the record existed, so a failure in between left a credit with no
          // referral row (and no way to see or reverse it). Now a failed record means no credit.
          const ReferralModel = (await import("../models/Referral.js")).default;
          if (await ReferralModel.findOne({ referee: user.id })) return;
          await ReferralModel.create({
            referrer: referredBy,
            referee: user.id,
            status: "credited",
            bonusAmount: REFERRAL_BONUS,
            creditedAt: new Date(),
          });
          await User.findByIdAndUpdate(referredBy, {
            $inc: { credits: REFERRAL_BONUS, referralEarnings: REFERRAL_BONUS, referralCount: 1 },
          });
        } catch (refErr) {
          console.warn("Referral credit failed:", refErr.message);
        }
      })();
    }


    return res.status(201).json({
      success: true,
      user: serializeUser(user, userAuth),

      message: registrationMessage(role),
    });
  } catch (err) {
    logError("REGISTER ERROR", err);
    // The public message is intentionally generic, so record the real cause
    // (Postgres/PostgREST code + message) where operators can see it.
    console.error("REGISTER ERROR cause:", {
      code: err?.code,
      message: err?.message,
      details: err?.details,
      hint: err?.hint,
    });
    if ((String(err?.code) === "23505" || err?.code === 11000) && replayContext) {
      // A concurrent duplicate of the SAME attempt (double submit, retry racing a slow first request) loses the unique
      // constraint (email or dealer business name). If the winner is this attempt, answer as the original success.
      try {
        const winner = await User.findOne({ email: normalizeEmail(req.body?.email) });
        if (winner && await isReplayOfSameAttempt(winner, replayContext)) return respondReplay(res, winner, replayContext);
      } catch (replayErr) {
        logError("Registration replay lookup failed", replayErr);
      }
    }
    if ((String(err?.code) === "23505" || err?.code === 11000) && /dealers_business_name_unique|business_name/i.test(`${err?.message || ""} ${err?.details || ""}`)) {
      return res.status(409).json({ success: false, code: "COMPANY_NAME_TAKEN", message: "A dealership with that company name already exists. Use your registered company name." });
    }
    if (String(err?.code) === "23505" || err?.code === 11000) {
      return R.error(res, "An account with that email already exists", 409);
    }
    // PGRST202 / 42883: the kayard_register_identity_atomic function is not in
    // the database, i.e. supabase/migrations were not applied to this project.
    // Say so with a stable code instead of an opaque 500.
    // 2F005: the function ran to its end without RETURN (placeholder body). Same operator action: restore the function
    // from supabase/migrations/20261122200000_restore_register_identity_atomic.sql. The user gets the same honest 503
    // rather than a generic 500 that invites endless retries.
    if (err?.code === "PGRST202" || err?.code === "42883" || err?.code === "2F005" || err?.code === "REGISTER_FUNCTION_INVALID") {
      console.error(
        "❌ DATABASE MIGRATION REQUIRED: public.kayard_register_identity_atomic is missing. " +
          "Apply supabase/migrations/20261001090000_registration_onboarding_integrity.sql or, if the function exists but is a placeholder, " +
          "supabase/migrations/20261122200000_restore_register_identity_atomic.sql (owner approval required for hosted databases).",
      );
      return R.errorCode(res, "Registration is temporarily unavailable. Please try again shortly.", 503, "DATABASE_MIGRATION_REQUIRED");
    }
    if (process.env.NODE_ENV === "production") {
      return R.errorCode(res, "Registration could not be completed. Please try again.", 500, "REGISTRATION_FAILED");
    }
    R.error(res, err.message, 500);
  }
};

// STAGE 4 ACCOUNT/SESSION/IDENTITY CONVERGENCE FIX: a dummy, lazily-computed
// bcrypt hash used only to equalize login timing for an unknown email (see
// below) — never a real credential, never compared against anything a
// client supplies as a hash, only used as the second argument to
// bcrypt.compare() so an unknown-email request pays the same bcrypt cost a
// known-email request already pays.
let _dummyPasswordHash = null;
async function getDummyPasswordHash() {
  if (!_dummyPasswordHash) {
    // Matches models/_base.js's BCRYPT_ROUNDS (12), kept as a literal here
    // rather than imported, since this is only ever used for its bcrypt
    // cost, never compared against a real credential.
    _dummyPasswordHash = await bcrypt.hash(crypto.randomUUID(), 12);
  }
  return _dummyPasswordHash;
}

// =============================
// 🔑 LOGIN
// =============================
export const login = async (req, res) => {
  try {
    let { email, password } = req.body;

    if (!email || !password) {
      return R.error(res, "Email and password required", 400);
    }

    email = normalizeEmail(email);

    const user = await User.findOne({ email });

    // Auth fields live in user_auth table (H1 split)
    // STAGE 5C: this adapter treats "+field" selects as the COMPLETE column list. Without loginAttempts/lockUntil here the failed-attempt
    // counter read back as undefined on every request, so it never passed 1 and the 5-attempt account lock could not trigger.
    const userAuth = user ? await UserAuth.findOne({ user: user._id }).select("+password +tokenVersion +loginAttempts +lockUntil") : null;

    // STAGE 4 ACCOUNT/SESSION/IDENTITY CONVERGENCE FIX: when `userAuth` is
    // null (unknown email), the credential check below previously read
    // `!userAuth || !(await userAuth.matchPassword(password))` — the `||`
    // short-circuits before ever calling matchPassword/bcrypt.compare, so
    // an unknown-email request returned "Invalid credentials" immediately,
    // while a known-email/wrong-password request paid the full bcrypt
    // cost (BCRYPT_ROUNDS=12) first. Both paths already return the
    // identical response body/message (confirmed below, no enumeration
    // via content), but this created a measurable response-time oracle for
    // account enumeration via timing — inconsistent with this same
    // controller's own explicitly constant-time-shaped forgotPassword/
    // resendVerification flows. Running the same-cost dummy compare here
    // for an unknown email closes that timing gap without changing any
    // response content.
    if (!userAuth) {
      await bcrypt.compare(password, await getDummyPasswordHash());
    }

    // ─── Check lockout BEFORE password verification ──────
    // STAGE 5C: an expired lock starts a fresh attempt window (otherwise the stale counter re-locks on the very next typo).
    if (userAuth?.lockUntil && new Date(userAuth.lockUntil) <= new Date()) {
      userAuth.loginAttempts = 0;
      userAuth.lockUntil = null;
    }
    if (userAuth?.lockUntil && new Date(userAuth.lockUntil) > new Date()) {
      const remaining = Math.ceil((new Date(userAuth.lockUntil) - new Date()) / 60000);
      return R.error(res, `Account locked. Try again in ${remaining} minute(s).`, 429);
    }

    if (!userAuth || !(await userAuth.matchPassword(password))) {
      // ─── Record failed attempt for IP-based lockout ──────
      recordFailedAttempt(req);

      // ─── Account lockout ────────────────────────────────
      if (userAuth && !user.isBanned) {
        const attempts = (userAuth.loginAttempts || 0) + 1;
        if (attempts >= 5) {
          userAuth.loginAttempts = attempts;
          userAuth.lockUntil = new Date(Date.now() + 15 * 60 * 1000); // 15 min
          await userAuth.save();
          return R.error(res, "Account locked due to too many attempts. Try again in 15 minutes.", 429);
        }
        userAuth.loginAttempts = attempts;
        await userAuth.save();
      }
      return R.unauthorized(res, "Invalid credentials");
    }

    // ─── Reset lockout on successful login ────────────────
    if (userAuth.loginAttempts || userAuth.lockUntil) {
      userAuth.loginAttempts = 0;
      userAuth.lockUntil = null;
    }

    // ─── Record successful attempt for IP-based lockout ──
    recordSuccessfulAttempt(req);

    // STAGE 4A (G7): same owner exemption as protect() and refresh. Owners are immutable by design
    // (config/owners.js) and must not be locked out at login while an existing session still works.
    if (user.isBanned && !isOwnerUser(user)) {
      return R.error(res, "Account suspended", 403);
    }
    if (user.deactivatedAt && !isOwnerUser(user)) {
      return R.error(res, "Account deactivated", 403);
    }
    // CORE PLATFORM (Stage E, SE-17): users.status='suspended' is a real suspension (identity workflow / dealer suspension).
    if (user.status === "suspended" && !isOwnerUser(user)) {
      return res.status(403).json({ success: false, code: "ACCOUNT_SUSPENDED", message: "Your account is suspended. Contact support to restore access." });
    }
    // Phase 14.9: a soft-deleted account (staff deletion) must not authenticate; same response as unknown credentials.
    if (user.deletedAt && !isOwnerUser(user)) {
      return R.error(res, "Invalid credentials", 401);
    }

    // STAGE 5A (Gate A): an owner-email account that was never verified is not a provisioned owner. Refuse regardless of
    // REQUIRE_EMAIL_VERIFICATION / provider state (the general gate below is config-dependent and owner-exempt in protect()).
    if (isUnverifiedOwner(user)) {
      logWarn("Owner-email account is not verified; sign-in refused", { event: "account.owner_identity_unverified", userId: user.id });
      return res.status(403).json(OWNER_IDENTITY_UNVERIFIED_RESPONSE);
    }

    // Maintenance lets sign-in reach this handler so owners / authorised recovery staff can end it; the central policy refuses every
    // restricted audience here, after the password was verified and before any session, cookie or token exists (MFA comes later, unchanged).
    if (await enforceMaintenance(req, res, user, isOwnerUser(user))) return;

    // ─── Email verification gate ────────────────────────────────
    // Only enforce when verification can actually be completed. If Brevo
    // isn't configured there is no way to receive the
    // verification link, so blocking login would lock everyone out.
    // Override explicitly with REQUIRE_EMAIL_VERIFICATION=true|false.
    const requireVerification = isEmailVerificationRequired();
    if (requireVerification && !user.emailVerified) {
      return R.error(
        res,
        "Please verify your email before logging in. Check your inbox or request a new verification link.",
        403,
      );
    }

    // PHASE 16: owner second factor. Applies only to a verified platform owner whose authenticator is ACTIVE (policy off / store not installed = unchanged).
    // Evaluated after the password is proven, so the response never reveals anything about an address on its own. The code travels in the same
    // request (stateless: no half-authenticated session exists between the two steps). Refresh, password reset and recovery cannot bypass it:
    // sessions are only ever issued through this function, and a reset changes the password, not the second factor.
    if (isOwnerUser(user)) {
      let enforced = false;
      try { enforced = await ownerMfa.isEnforcedFor(user.id); }
      catch (e) { return res.status(503).json({ success: false, code: e?.code || "OWNER_MFA_STORE_UNAVAILABLE", message: "Owner sign-in is paused because the second-factor store cannot be read. This resolves by itself; see the owner recovery runbook if it persists." }); }
      if (enforced) {
        const mfaCode = req.body?.mfaCode;
        if (!mfaCode) return res.status(401).json({ success: false, code: "MFA_REQUIRED", mfaRequired: true, message: "Enter the 6-digit code from your authenticator app, or a recovery code." });
        try { await ownerMfa.verifyCode(user.id, mfaCode, { actorEmail: user.email }); }
        catch (e) { return res.status(e?.status || 403).json({ success: false, code: e?.code || "OWNER_MFA_INVALID", mfaRequired: true, message: e?.message || "The code is not valid." }); }
      }
    }

    // Fixed (Final Integration Phase 5 - API/database contract
    // certification): removed the redundant `user.lastLogin =
    // new Date()` line that was here - reproduced the real failure
    // directly ("Could not find the 'last_login' column of
    // 'users'"): no such column exists, only last_login_at
    // (which lastLoginAt already correctly maps to). This was a
    // real, blocking defect - user.save() writes every enumerable
    // field, so this alone failed every single successful login.
    user.lastLoginAt = new Date();
    await user.save();
    if (userAuth) await userAuth.save();

    return await sendAuthResponse(res, user, null, req, userAuth?.tokenVersion || 0, userAuth);
  } catch (err) {
    logError("❌ LOGIN ERROR", err);
    R.error(res, "Login failed", 500);
  }
};

// =============================
// 🔁 REFRESH TOKEN (ROTATING)
// =============================
export const refreshToken = async (req, res) => {
  try {
    const token = req.cookies.refreshToken;
    if (!token) return R.errorCode(res, "No refresh token", 401, "AUTH_SESSION_EXPIRED");

    let decoded;
    try {
      decoded = jwt.verify(token, process.env.REFRESH_TOKEN_SECRET || process.env.JWT_SECRET, { algorithms: ["HS256"] });
    } catch (err) {
      return R.errorCode(res, err.name === "TokenExpiredError" ? "Refresh token expired — please login again" : "Invalid refresh token", 403, "AUTH_SESSION_EXPIRED");
    }

    const storedToken = await RefreshToken.findByTokenHash(token);
    if (!storedToken) return R.errorCode(res, "Refresh token not found or revoked", 403, "AUTH_SESSION_EXPIRED");

    const user = await User.findById(decoded.id);
    const userAuth = user ? await UserAuth.findOne({ user: decoded.id }).select("+tokenVersion") : null;
    if (!user || !userAuth) return R.errorCode(res, "Invalid credentials", 403, "AUTH_SESSION_EXPIRED");
    // Same account-state gate as protect(): a suspended or deactivated account must
    // not be issued fresh tokens (owner exempt, as in protect()).
    const accountStatus = String(user.status || "").toLowerCase();
    const accessState = String(user.accessState || user.access_state || "active").toLowerCase();
    if ((user.deletedAt || accountStatus === "deleted") && !isOwnerUser(user)) return R.errorCode(res, "Invalid credentials", 403, "AUTH_SESSION_EXPIRED"); // Phase 14.9
    if ((accountStatus === "suspended" || accessState === "suspended") && !isOwnerUser(user)) {
      return R.errorCode(res, "Your account is suspended. Contact support to restore access.", 403, "ACCOUNT_SUSPENDED");
    }
    if ((user.isBanned || user.deactivatedAt || ["banned", "deactivated"].includes(accountStatus) || accessState !== "active") && !isOwnerUser(user)) {
      return R.errorCode(res, "Account restricted", 403, "AUTH_FORBIDDEN");
    }
    if (isUnverifiedOwner(user)) return res.status(403).json(OWNER_IDENTITY_UNVERIFIED_RESPONSE); // STAGE 5A (Gate A)
    // Same verification gate as login() and protect(): a refresh must not mint a session for an unverified account.
    if (isEmailVerificationRequired() && !user.emailVerified && !isOwnerUser(user)) {
      return R.errorCode(res, "Please verify your email before continuing.", 403, "AUTH_EMAIL_NOT_VERIFIED");
    }
    if (await enforceMaintenance(req, res, user, isOwnerUser(user))) return; // a stale refresh token cannot mint a session for a restricted audience
    if (decoded.tokenVersion !== undefined && decoded.tokenVersion !== (userAuth.tokenVersion ?? 0)) {
      return R.errorCode(res, "Session invalidated — please login again", 403, "AUTH_SESSION_EXPIRED");
    }

    return await sendAuthResponse(res, user, token, req, userAuth.tokenVersion || 0, userAuth);
  } catch (err) {
    logError("❌ REFRESH ERROR", err);
    if (err?.code === "AUTH_REFRESH_REUSED") return R.errorCode(res, err.message, 403, "AUTH_REFRESH_REUSED");
    if (err?.code === "AUTH_REFRESH_INVALID") return R.errorCode(res, err.message, 403, "AUTH_SESSION_EXPIRED");
    return R.errorCode(res, "Refresh failed", 500, "AUTH_REFRESH_FAILED");
  }
};

// =============================
// 🚪 LOGOUT (ALL DEVICES)
// =============================
export const logout = async (req, res) => {
  try {
    if (req.user?.id) {
      // 🔥 Revoke all refresh tokens for this user
      await RefreshToken.revokeAllForUser(req.user.id, "logout");

      // 🔥 Also increment tokenVersion to invalidate any existing tokens
      await UserAuth.findOneAndUpdate({ user: req.user.id }, {
        $inc: { tokenVersion: 1 },
      });

      // 🔥 Invalidate user cache to prevent stale auth state
      invalidateUserCache(req.user.id);
    }

    res.clearCookie("refreshToken", { path: "/" });
    res.clearCookie("token", { path: "/" });

    res.json({
      success: true,
      message: "Logged out from all devices",
    });
  } catch (err) {
    logError("❌ LOGOUT ERROR", err);
    R.error(res, "Logout failed", 500);
  }
};

// =============================
// 👤 PROFILE
// =============================
export const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user.id);

    if (!user) {
      return R.notFound(res, "User not found");
    }

    res.json({ success: true, user: await serializeAuthUser(user) });
  } catch (err) {
    logError("❌ PROFILE ERROR", err);
    R.error(res, "Failed to fetch profile", 500);
  }
};

// =============================
// 🔐 SESSIONS (DASHBOARD)
// =============================
export const getSessions = async (req, res) => {
  try {
    const sessions = await RefreshToken.getActiveSessions(req.user.id);
    res.json({ success: true, sessions, data: sessions });
  } catch (err) {
    logError("❌ SESSIONS ERROR", err);
    R.error(res, "Failed to fetch sessions", 500);
  }
};

export const revokeSession = async (req, res) => {
  try {
    const { tokenId } = req.params;
    const sessions = await RefreshToken.getActiveSessions(req.user.id);
    const session = sessions.find((item) => String(item.id) === String(tokenId));
    if (!session) return R.notFound(res, "Session not found");
    await RefreshToken.revokeSessionById(tokenId, req.user.id);
    res.json({ success: true, message: "Session revoked" });
  } catch (err) {
    logError("❌ REVOKE SESSION ERROR", err);
    R.error(res, "Failed to revoke session", 500);
  }
};

export const revokeAllSessions = async (req, res) => {
  try {
    await RefreshToken.revokeAllForUser(req.user.id, "logout");

    // Also increment tokenVersion to invalidate any existing tokens
    await UserAuth.findOneAndUpdate({ user: req.user.id }, {
      $inc: { tokenVersion: 1 },
    });

    // 🔥 Invalidate user cache to prevent stale auth state
    invalidateUserCache(req.user.id);

    res.json({ success: true, message: "All sessions revoked" });
  } catch (err) {
    logError("❌ REVOKE ALL SESSIONS ERROR", err);
    R.error(res, "Failed to revoke all sessions", 500);
  }
};
// ============================================================
// PUT /api/auth/profile — update own profile
// ============================================================
export const updateProfile = async (req, res) => {
  try {
    const {
      name,
      phone,
      location,
      businessName,
      bio,
      avatar,
    } = req.body;

    // Server-side validation (the client mirrors it, but the server is the authority): nothing is trimmed into emptiness or stored unbounded.
    const bad = [];
    const textOk = (v, min, max) => typeof v === "string" && v.trim().length >= min && v.trim().length <= max;
    if (name !== undefined && !textOk(name, 1, 100)) bad.push("name");
    if (location !== undefined && !(typeof location === "string" && location.trim().length <= 120)) bad.push("location");
    if (businessName !== undefined && !(typeof businessName === "string" && businessName.trim().length <= 120)) bad.push("businessName");
    if (bio !== undefined && !(typeof bio === "string" && bio.trim().length <= 1000)) bad.push("bio");
    if (avatar !== undefined && avatar !== "" && avatar !== null) {
      let okAvatar = typeof avatar === "string" && avatar.length <= 2048;
      if (okAvatar) { try { okAvatar = new URL(avatar).protocol === "https:"; } catch { okAvatar = false; } }
      if (!okAvatar) bad.push("avatar");
    }
    if (bad.length) {
      return res.status(400).json({
        success: false,
        code: "VALIDATION_FAILED",
        message: bad.includes("name") ? "Name must be 1-100 characters." : `Invalid value for: ${bad.join(", ")}.`,
        fields: bad,
      });
    }

    const updates = {};
    if (name !== undefined) updates.name = String(name).trim();
    let normalizedPhone;
    if (phone !== undefined) {
      // Same rule as the dealer profile: a phone must normalise to a Kenyan number; it is never silently erased or stored raw.
      normalizedPhone = formatPhone(phone);
      if (!normalizedPhone) {
        return res.status(400).json({
          success: false,
          code: "VALIDATION_FAILED",
          message: "Enter a valid Kenyan phone number (e.g. 0712345678).",
          fields: ["phone"],
        });
      }
      updates.phone = normalizedPhone;
    }
    if (location !== undefined) updates.location = String(location).trim();
    if (businessName !== undefined) updates.businessName = String(businessName).trim();
    if (bio !== undefined) updates.bio = String(bio).trim();
    if (avatar !== undefined) updates.avatar = avatar ? String(avatar) : "";

    // STAGE 5C: bank / M-Pesa / payment / onboarding / visibility / notifications fields are NOT columns of `users` (they never existed in any migration, so sending
    // them produced a 500 "column not found"). Dealer payout details are stored on the dealer record via PUT /dealer/settlement and
    // PUT /dealer/onboarding. Refuse them explicitly instead of failing late or pretending to save.
    const NOT_PROFILE_FIELDS = ["mpesaBusiness", "mpesaBusinessName", "bankName", "bankAccount", "bankBranch", "paymentDetails", "onboardingComplete", "visibility", "notifications"];
    const misplaced = NOT_PROFILE_FIELDS.filter((f) => req.body[f] !== undefined);
    if (misplaced.length) {
      return res.status(400).json({
        success: false,
        code: "PROFILE_FIELD_NOT_SUPPORTED",
        message: "Payout and onboarding details are not part of the account profile. Dealers save them from Settlement / Onboarding.",
        fields: misplaced,
      });
    }

    // A changed phone is a different number: its verification no longer applies. Applied in the same single write; unrelated updates and
    // an unchanged phone leave phoneVerified untouched.
    if (normalizedPhone !== undefined) {
      const existing = await User.findById(req.user.id).select("phone phoneVerified role");
      if (!existing) return R.notFound(res, "User not found");
      if (existing.phone !== normalizedPhone) {
        // Phase 14.9: the account phone is the payout destination for dealers / private sellers - a changed number needs password step-up.
        if (needsPhoneStepUp(existing.role)) {
          const refusal = await checkPasswordStepUp(req.user.id, req.body.currentPassword);
          if (refusal) return res.status(403).json(refusal);
        }
        updates.phoneVerified = false;
      }
    }

    if (updates.businessName !== undefined || updates.name !== undefined) {
      const current = await User.findById(req.user.id).select("name role businessName");
      if (current?.role === "dealer") {
        const company = validateCompanyName(updates.businessName ?? current.businessName, { personName: updates.name ?? current.name });
        if (!company.ok) return res.status(400).json({ success: false, code: company.code, message: company.message });
      } else if (updates.businessName !== undefined) {
        // Personal accounts have no business identity; it is never stored on them.
        delete updates.businessName;
      }
    }

    const user = await User.findByIdAndUpdate(req.user.id, updates, { new: true, runValidators: true });

    if (!user) return R.notFound(res, "User not found");

    // NOTE: Dealer approval must ONLY come from the admin verification
    // workflow (/api/verification). Never set Dealer.approved here — doing so
    // lets a pending dealer self-approve and bypass requireDealerVerification's
    // legacy-approval grandfather clause.

    res.json({ success: true, user: await serializeAuthUser(user) });
  } catch (err) {
    R.error(res, process.env.NODE_ENV === "production" ? "An error occurred" : err.message, 500);
  }
};

// ============================================================
// PUT /api/auth/change-password — change own password
// ============================================================
export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return R.error(res, "Both passwords required", 400);
    }
    if (newPassword.length < 8) {
      return R.error(res, "New password must be at least 8 characters", 400);
    }
    if (!/[a-z]/.test(newPassword)) {
      return R.error(res, "New password must contain at least one lowercase letter", 400);
    }
    if (!/[A-Z]/.test(newPassword)) {
      return R.error(res, "New password must contain at least one uppercase letter", 400);
    }
    if (!/\d/.test(newPassword)) {
      return R.error(res, "New password must contain at least one number", 400);
    }
    if (!/[^A-Za-z0-9]/.test(newPassword)) {
      return R.error(res, "New password must contain at least one special character", 400);
    }

    const user = await User.findById(req.user.id);
    const userAuth = user ? await UserAuth.findOne({ user: req.user.id }).select("+password +tokenVersion") : null;
    if (!user || !userAuth) return R.notFound(res, "User not found");

    const match = await userAuth.matchPassword(currentPassword);
    if (!match) return R.error(res, "Current password is incorrect", 400);

    userAuth.password = await bcrypt.hash(newPassword, 12);
    userAuth.mustChangePassword = false;
    userAuth.tokenVersion = (userAuth.tokenVersion || 0) + 1;
    await userAuth.save();

    // Password changes invalidate every previous refresh family; the current browser
    // receives a fresh session only after the new credential is committed.
    await RefreshToken.revokeAllForUser(req.user.id, "password_changed");
    invalidateUserCache(req.user.id);

    return sendAuthResponse(res, user, null, null, userAuth.tokenVersion || 0, userAuth);
  } catch (err) {
    R.error(res, process.env.NODE_ENV === "production" ? "An error occurred" : err.message, 500);
  }
};

// ============================================================
// POST /api/auth/verify-email — verify email with token
// ============================================================
export const verifyEmail = async (req, res) => {
  try {
    const { token } = req.params;
    if (!token) return R.error(res, "Token required", 400);

    const preRead = await UserAuth.findOne({ emailVerifyToken: hashToken(token), emailVerifyExpire: { $gt: new Date() } }).select("+emailVerifyExpire");
    const previousExpire = preRead?.emailVerifyExpire || new Date(Date.now() + 24 * 60 * 60 * 1000);
    const userAuth = await UserAuth.findOneAndUpdate(
      { emailVerifyToken: hashToken(token), emailVerifyExpire: { $gt: new Date() } },
      { emailVerifyToken: null, emailVerifyExpire: null },
      { new: true },
    );
    if (!userAuth) return R.error(res, "Invalid or expired verification link. Request a new one.", 400);

    // The token was consumed atomically above (single use). If marking the user verified then fails, put the
    // token back so the person is not stranded with a burned link and an unverified account.
    const restoreToken = async () => {
      try {
        await UserAuth.findOneAndUpdate(
          { user: userAuth.user, emailVerifyToken: null },
          { emailVerifyToken: hashToken(token), emailVerifyExpire: previousExpire },
        );
      } catch (restoreErr) {
        logError("Verification token could not be restored after a failed verification", restoreErr, { event: "account.email_verification" });
      }
    };
    try {
      const user = await User.findById(userAuth.user);
      if (!user) { await restoreToken(); return R.error(res, "Invalid or expired verification link. Request a new one.", 400); }
      user.emailVerified = true;
      await user.save();
    } catch (persistErr) {
      await restoreToken();
      throw persistErr;
    }

    res.json({ success: true, message: "Email verified successfully. You can now log in." });
  } catch (err) {
    R.error(res, process.env.NODE_ENV === "production" ? "An error occurred" : err.message, 500);
  }
};

// ============================================================
// POST /api/auth/resend-verification — resend verification email
// ============================================================
export const resendVerification = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return R.error(res, "Email required", 400);

    // STAGE 5A (Gate B): every outcome — unknown address, already verified, no credential row, cooldown, or "sent" — returns the
    // SAME status and body, so the endpoint reveals neither whether an address is registered nor whether it is verified.
    // (It previously answered 200 for unknown/verified addresses and 202 for unverified ones.)
    const GENERIC = { success: true, message: "If that email exists and is unverified, a verification email is being sent." };
    const user = await User.findOne({ email: normalizeEmail(email) });

    if (!user || user.emailVerified) {
      return res.status(202).json(GENERIC);
    }

    const userAuth = await UserAuth.findOne({ user: user._id }).select("+emailVerifyToken +emailVerifyExpire");
    if (!userAuth) {
      return res.status(202).json(GENERIC);
    }

    // STAGE 5A (Gate B): per-account resend cooldown. The IP+email rate limiter allows several sends per window; this stops a
    // burst to one mailbox. Stateless on purpose (no migration): the token lifetime is 24h, so "issued at" = expiry − 24h.
    const COOLDOWN_MS = Math.max(0, Number(process.env.VERIFICATION_RESEND_COOLDOWN_SECONDS ?? 60)) * 1000;
    if (COOLDOWN_MS && userAuth.emailVerifyToken && userAuth.emailVerifyExpire) {
      const issuedAt = new Date(userAuth.emailVerifyExpire).getTime() - 24 * 60 * 60 * 1000;
      if (Number.isFinite(issuedAt) && Date.now() - issuedAt < COOLDOWN_MS) {
        return res.status(202).json(GENERIC);
      }
    }

    // Generate the replacement token in memory first. Do not persist it until
    // Brevo has accepted the replacement email; otherwise a process crash between
    // the database write and provider acceptance could invalidate the only usable
    // verification link without delivering the replacement.
    const verifyToken = crypto.randomBytes(32).toString("hex");
    const nextVerifyTokenHash = hashToken(verifyToken);
    const nextVerifyExpire = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h

    // Resend is also an onboarding-critical path. Do not hold the browser request
    // open while Brevo performs network delivery. The old persisted token remains
    // valid until provider acceptance of this replacement, so a failed or killed
    // delivery cannot strand the account.
    void (async () => {
      try {
        const verifyUrl = `${process.env.FRONTEND_URL || "https://kayard.co.ke"}/verify-email?token=${encodeURIComponent(verifyToken)}`;
        const verificationDelivery = await deliver({
          userId: user.id || user._id,
          channel: "email",
          eventType: COMMUNICATION_EVENTS.EMAIL_VERIFICATION,
          templateCode: "account_verification_email",
          recipient: user.email,
          ...(await buildEmail("buildVerificationEmail", { name: user.name, verifyUrl, resend: true }, {
            subject: "Verify Your Email — KAYARD.KE",
            text: `Hi ${user.name || "there"}, verify your KAYARD.KE email: ${verifyUrl}`,
            html: `<p>Hi ${escHtml(user.name || "there")},</p><p><a href="${escHtml(verifyUrl)}">Verify my email</a></p>`,
          })),
          metadata: { verification: true, resend: true },
          idempotencyKey: `verification-resend:${user.id}:${nextVerifyTokenHash.slice(0, 16)}`,
        });
        // STAGE 5E: provider acceptance is the commit point in EVERY configuration. This used to run only when verification was required
        // (key present / flag on), so with the gate off a failed or undeliverable send still replaced the stored token with one nobody received.
        assertEmailDeliverySucceeded(verificationDelivery, "Verification");

        // Provider acceptance is the commit point for the replacement token.
        userAuth.emailVerifyToken = nextVerifyTokenHash;
        userAuth.emailVerifyExpire = nextVerifyExpire;
        await userAuth.save();
      } catch (e) {
        logError("Verification resend failed", e, { userId: user.id, event: "account.email_verification" });
        // The persisted token was never changed, so the previous verification link
        // remains valid. The response remains generic to prevent account enumeration.
      }
    })();

    return res.status(202).json(GENERIC);
  } catch (err) {
    R.error(res, process.env.NODE_ENV === "production" ? "An error occurred" : err.message, 500);
  }
};

// ============================================================
// POST /api/auth/forgot-password
// ============================================================
export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return R.error(res, "Email required", 400);

    const user = await User.findOne({ email: normalizeEmail(email) });
    // Always return 200 to prevent user enumeration
    if (!user || user.deletedAt) return res.json({ success: true, message: "If that email is registered, a reset link has been sent." });

    const userAuth = await UserAuth.findOne({ user: user._id });
    if (!userAuth) return res.json({ success: true, message: "If that email is registered, a reset link has been sent." });

    const token = crypto.randomBytes(32).toString("hex");
    userAuth.resetToken = hashToken(token);
    userAuth.resetTokenExpire = new Date(Date.now() + 60 * 60 * 1000); // 1 hour
    await userAuth.save();

    // Password-reset email delivery is external I/O and must not hold the HTTP
    // request open. The reset token is already persisted before dispatch, so a
    // provider timeout cannot turn a successful reset request into a browser
    // timeout. Keep the response identical for account-enumeration safety.
    const resetUrl = `${process.env.FRONTEND_URL || "https://kayard.co.ke"}/reset-password?token=${encodeURIComponent(token)}`;
    void deliver({
      userId: user.id || user._id,
      channel: "email",
      eventType: COMMUNICATION_EVENTS.PASSWORD_RESET,
      recipient: user.email,
      ...(await buildEmail("buildPasswordResetEmail", { resetUrl }, {
        subject: "Reset Your KAYARD.KE Password",
        text: `Reset your KAYARD.KE password: ${resetUrl}. This link expires in 1 hour.`,
        html: `<p><a href="${escHtml(resetUrl)}">Reset my password</a></p><p>This link expires in 1 hour.</p>`,
      })),
      metadata: { passwordReset: true },
      idempotencyKey: `password-reset:${user.id}:${hashToken(token).slice(0, 16)}`,
    }).catch((e) => logError("Password reset email dispatch failed", e, { userId: user.id, event: "account.password_reset" }));

    return res.json({ success: true, message: "If that email is registered, a reset link has been sent." });
  } catch (err) {
    R.error(res, process.env.NODE_ENV === "production" ? "An error occurred" : err.message, 500);
  }
};

// ============================================================
// POST /api/auth/reset-password
// ============================================================
export const resetPassword = async (req, res) => {
  try {
    const { token, password } = req.body;
    if (!token || !password) return R.error(res, "Token and password required", 400);
    if (password.length < 8) return R.error(res, "Password must be at least 8 characters", 400);
    if (!/[A-Z]/.test(password)) return R.error(res, "Password must contain at least one uppercase letter", 400);
    if (!/[a-z]/.test(password)) return R.error(res, "Password must contain at least one lowercase letter", 400);
    if (!/\d/.test(password)) return R.error(res, "Password must contain at least one number", 400);
    if (!/[^A-Za-z0-9]/.test(password)) return R.error(res, "Password must contain at least one special character", 400);

    const passwordHash = await bcrypt.hash(password, 12);
    const existingAuth = await UserAuth.findOne({ resetToken: hashToken(token), resetTokenExpire: { $gt: new Date() } }).select("+tokenVersion");
    if (!existingAuth) return R.error(res, "Reset link is invalid or has expired.", 400);

    const userAuth = await UserAuth.findOneAndUpdate(
      { resetToken: hashToken(token), resetTokenExpire: { $gt: new Date() } },
      { password: passwordHash, resetToken: null, resetTokenExpire: null, tokenVersion: (existingAuth.tokenVersion || 0) + 1, loginAttempts: 0, lockUntil: null }, // STAGE 5C: proof of mailbox control also clears a brute-force lock
      { new: true },
    );
    if (!userAuth) return R.error(res, "Reset link is invalid or has expired.", 400);
    await RefreshToken.revokeAllForUser(userAuth.user, "password_reset");
    // STAGE 4A (G7): tokenVersion changed above; drop cached auth state exactly as password change / logout / revoke-all do.
    invalidateUserCache(userAuth.user);

    res.json({ success: true, message: "Password reset successfully. You can now sign in." });
  } catch (err) {
    R.error(res, process.env.NODE_ENV === "production" ? "An error occurred" : err.message, 500);
  }
};
