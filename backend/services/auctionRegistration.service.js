import { assertRegistrationWindow, registrationWindowOpen } from "./auctionWindow.js";
import { bidderNumber } from "../utils/bidderIdentity.js";
import { assertNotDealershipInsider, isDealershipInsider } from "./auctionConflictOfInterest.service.js";
import crypto from "crypto";
import { findById, findOne, create, update } from "../db/index.js";
import { logActionFromReq } from "../utils/securityLogger.js";
import { normalizeAuctionSetup, validateConfig } from "./auctionSetup.contract.js";
import { initiateBidSecurity } from "./bidSecurityService.js";
import { createAuctionSecurityHold } from "./auctionFinancialIntegrity.service.js";
import { getAuctionPlatformPolicy } from "./auctionPlatformPolicy.service.js";

const ACTIVE = "active";
const REGISTRATION_STATES = ["not_registered","registration_started","pending_verification","pending_eligibility","pending_commitment","active","suspended","withdrawn","disqualified","expired"];

function normalizeTerms(v) { return String(v || "").trim(); }

async function getContext(auctionId, userId) {
  const [car, setup, user] = await Promise.all([
    findById("cars", auctionId),
    findOne("auction_setups", { car_id: auctionId }),
    findById("users", userId),
  ]);
  return { car, setup, user };
}

export function evaluateEligibility(user, config) {
  const req = config.bidderRequirements || {};
  const checks = [
    { id: "personal_account", required: true, ok: ["user", "individual_seller"].includes(user?.role) },
    { id: "phone_verified", required: req.phoneVerified !== false, ok: Boolean(user?.phone && user?.phoneVerified) },
    { id: "email_verified", required: Boolean(req.emailVerified), ok: Boolean(user?.email && user?.emailVerified) },
    { id: "identity_verified", required: Boolean(req.identityVerified), ok: String(user?.verificationStatus || "").toLowerCase() === "verified" || Boolean(user?.identityVerified) },
    { id: "organization_verified", required: Boolean(req.organizationVerified), ok: Boolean(user?.organizationVerified || user?.businessVerified) },
    { id: "account_not_banned", required: true, ok: Boolean(user)
      && user?.isBanned !== true
      && user?.is_banned !== true
      && !["banned", "suspended", "rejected", "deactivated", "deleted"].includes(String(user?.status || "").toLowerCase())
      && user?.deactivatedAt == null
      && user?.deactivated_at == null
      && user?.deletedAt == null
      && user?.deleted_at == null
      && user?.isDeleted !== true
      && user?.is_deleted !== true },
  ];
  const blockers = checks.filter(c => c.required && !c.ok).map(c => c.id);
  return { eligible: blockers.length === 0, blockers, checks };
}

function commitmentRequired(config) { return Boolean(config.commitment?.required); }
export function commitmentAmount(config) {
  if (!commitmentRequired(config)) return 0;
  if (config.commitment.type === "percent") return Math.round(Number(config.startingBid || 0) * Number(config.commitment.percent || 0) / 100);
  return Number(config.commitment.amount || 0);
}

export async function getRegistration({ auctionId, userId }) {
  const { car, setup } = await getContext(auctionId, userId);
  if (!car || !setup || setup.publication_status !== "published") return { car, setup, registration: null };
  const registration = await findOne("auction_registrations", { auction_id: auctionId, bidder_id: userId });
  return { car, setup, registration };
}

export async function registerForAuction({ auctionId, userId, body, req }) {
  const { car, setup, user } = await getContext(auctionId, userId);
  if (!car || !setup) throw Object.assign(new Error("Auction is not configured"), { status: 404 });
  if (setup.publication_status !== "published") throw Object.assign(new Error("Auction registration is not open"), { status: 409 });
  const config = normalizeAuctionSetup(setup.config || {});
  if (!["user", "individual_seller"].includes(user?.role)) throw Object.assign(new Error("An existing Personal Account is required to register for bidding"), { status: 403, code: "PERSONAL_ACCOUNT_REQUIRED" });
  assertRegistrationWindow(car, setup);
  if (String(car.dealer || car.dealer_id) === String(userId)) throw Object.assign(new Error("Auction organizer cannot register as a bidder"), { status: 403 });
  await assertNotDealershipInsider({ dealerId: car.dealer || car.dealer_id, userId });
  const existing = await findOne("auction_registrations", { auction_id: auctionId, bidder_id: userId });
  if (existing) return { registration: existing, duplicate: true };
  const termsVersion = normalizeTerms(body.termsVersion);
  if (termsVersion !== config.termsVersion || body.acceptTerms !== true) throw Object.assign(new Error("Current auction terms must be explicitly accepted"), { status: 422 });
  const eligibility = evaluateEligibility(user, config);
  const state = eligibility.eligible ? (commitmentRequired(config) ? "pending_commitment" : ACTIVE) : "pending_eligibility";
  const registration = await create("auction_registrations", {
    auction_id: auctionId, bidder_id: userId, status: state, eligibility_status: eligibility.eligible ? "eligible" : "pending",
    eligibility_snapshot: { ...eligibility, capturedAt: new Date().toISOString() },
    terms_version: termsVersion, terms_accepted_at: new Date().toISOString(),
    commitment_required: commitmentRequired(config), commitment_amount: commitmentAmount(config), commitment_status: commitmentRequired(config) ? "pending" : "not_required",
    ...(state === ACTIVE ? { activated_at: new Date().toISOString() } : {}),
    bidder_number: bidderNumber(userId, auctionId), registration_source: body.source || "web", idempotency_key: body.idempotencyKey || null,
  });
  await create("auction_registration_events", { registration_id: registration.id, event_type: "registered", actor_id: userId, metadata: { state, eligibility } });
  await logActionFromReq(req, "auction_bidder_registered", { target: auctionId, targetModel: "Car", details: { registrationId: registration.id, state } });
  return { registration, eligibility };
}

/**
 * Re-check a previously blocked bidder after they complete profile/identity
 * requirements. This never skips the published terms, auction window, or a
 * configured financial commitment. Only pending_eligibility registrations
 * may be advanced by this member-facing operation.
 */
export async function refreshBidderEligibility({ auctionId, userId, req }) {
  const { car, setup, user } = await getContext(auctionId, userId);
  if (!car || !setup || setup.publication_status !== "published") {
    throw Object.assign(new Error("Auction is not published"), { status: 404, code: "AUCTION_NOT_PUBLISHED" });
  }
  const config = normalizeAuctionSetup(setup.config || {});
  assertRegistrationWindow(car, setup);
  const registration = await findOne("auction_registrations", { auction_id: auctionId, bidder_id: userId });
  if (!registration) throw Object.assign(new Error("Register for this auction first"), { status: 404, code: "BIDDER_REGISTRATION_REQUIRED" });
  if (registration.status !== "pending_eligibility") {
    return { registration, unchanged: true };
  }
  await assertNotDealershipInsider({ dealerId: car.dealer || car.dealer_id, userId });
  const eligibility = evaluateEligibility(user, config);
  if (!eligibility.eligible) {
    const updated = await update("auction_registrations", registration.id, {
      eligibility_status: "pending",
      eligibility_snapshot: { ...eligibility, capturedAt: new Date().toISOString() },
    });
    return { registration: updated, eligibility, unchanged: true };
  }
  const commitmentSatisfied = registration.commitment_status === "satisfied";
  const nextStatus = commitmentRequired(config) && !commitmentSatisfied ? "pending_commitment" : ACTIVE;
  const updated = await update("auction_registrations", registration.id, {
    status: nextStatus,
    eligibility_status: "eligible",
    eligibility_snapshot: { ...eligibility, capturedAt: new Date().toISOString() },
    ...(nextStatus === ACTIVE ? { activated_at: new Date().toISOString() } : {}),
  });
  await create("auction_registration_events", {
    registration_id: registration.id,
    event_type: "eligibility_rechecked",
    actor_id: userId,
    metadata: { state: nextStatus, eligibility },
  });
  await logActionFromReq(req, "auction_bidder_eligibility_rechecked", {
    target: auctionId, targetModel: "Car", details: { registrationId: registration.id, state: nextStatus },
  });
  return { registration: updated, eligibility, activated: nextStatus === ACTIVE };
}

export async function initiateRegistrationCommitment({ auctionId, userId, req }) {
  const { car, setup, user } = await getContext(auctionId, userId);
  const registration = await findOne("auction_registrations", { auction_id: auctionId, bidder_id: userId });
  if (!registration) throw Object.assign(new Error("Register for the auction first"), { status: 400 });
  if (registration.status === "active") return { registration, alreadyActive: true };
  if (registration.status !== "pending_commitment") throw Object.assign(new Error("Registration is not awaiting commitment"), { status: 409 });
  assertRegistrationWindow(car, setup);
  const config = normalizeAuctionSetup(setup?.config || {});
  await assertNotDealershipInsider({ dealerId: car.dealer || car.dealer_id, userId });
  if (!evaluateEligibility(user, config).eligible) throw Object.assign(new Error("Complete current account verification before paying commitment"), { status: 403 });
  if (config.commitment?.collectionMode === "manual") throw Object.assign(new Error("Use manual payment instructions and submit your receipt"), { status: 409, code: "MANUAL_COLLECTION_REQUIRED" });
  const amount = commitmentAmount(config);
  if (!amount || amount <= 0) throw Object.assign(new Error("A fixed commitment amount is required for payment initiation"), { status: 422 });
  const platformPolicy = await getAuctionPlatformPolicy();
  const hold = await createAuctionSecurityHold({
    auctionId, bidderId: userId, registrationId: registration.id, holdType: "commitment", amount,
    policySnapshot: {
      commitmentAmount: amount,
      creditTowardWinningPayment: platformPolicy.commitmentCreditTowardWinningPayment !== false
        && config.commitment?.creditTowardWinningPayment !== false,
      nonWinnerCommitmentRefundRequired: platformPolicy.nonWinnerCommitmentRefundRequired !== false,
    },
  });
  if (registration.commitment_status !== "satisfied") await update("auction_registrations", registration.id, { commitment_status: "payment_pending" });
  const result = await initiateBidSecurity({ auctionId, userId, phone: user.phone, amount, registrationId: registration.id, holdId: hold.id, holdType: "commitment" });
  if (!result.success) {
    const latest = await findById("auction_registrations", registration.id);
    if (latest?.commitment_status === "payment_pending") await update("auction_registrations", registration.id, { commitment_status: "failed" });
    throw Object.assign(new Error(result.message || "Unable to initiate commitment"), { status: result.code === "COLLECTION_UNAVAILABLE" ? 409 : 502, code: result.code });
  }
  await create("auction_registration_events", { registration_id: registration.id, event_type: "commitment_initiated", actor_id: userId, metadata: { amount, checkoutID: result.checkoutID } });
  return { ...result, registration: await findById("auction_registrations", registration.id) };
}

export async function finalizeCommitmentRegistration({ checkoutRequestID, success, receipt }) {
  const { findSecurityPaymentByCheckout } = await import("./securityPaymentStore.js");
  const tx = (await findSecurityPaymentByCheckout(checkoutRequestID))?.row;
  const registrationId = tx?.metadata?.auctionRegistrationId;
  if (!registrationId) return null;
  const registration = await findById("auction_registrations", registrationId);
  if (!registration) return null;
  // Replayed callbacks cannot revoke an already-confirmed pass or overwrite an administrative restriction.
  if (registration.commitment_status === "satisfied" && registration.status === ACTIVE && registration.activated_at) return registration;
  if (!success) {
    if (registration.commitment_status === "satisfied" || ["suspended", "withdrawn", "disqualified", "expired"].includes(registration.status)) return registration;
    return update("auction_registrations", registration.id, { commitment_status: "failed", status: "pending_commitment" });
  }
  // A payment cannot reverse an independent administrative or user withdrawal
  // state. Record the paid commitment but preserve the registration restriction.
  if (["suspended", "withdrawn", "disqualified", "expired"].includes(registration.status)) {
    return update("auction_registrations", registration.id, {
      commitment_status: "satisfied",
      commitment_transaction_id: tx.id,
      commitment_receipt: receipt || null,
    });
  }
  // A provider callback proves that money was received; it does not grant
  // bidder eligibility. Re-read the member and current auction requirements
  // before activating the bidder pass.
  const { car, setup, user } = await getContext(registration.auction_id, registration.bidder_id);
  // A late provider receipt is still money received, not a valid late entry.
  // Preserve settlement evidence; the existing hold reconciliation/refund workflow owns disposition.
  if (!registrationWindowOpen(car, setup)) {
    const expired = await update("auction_registrations", registration.id, {
      commitment_status: "satisfied", commitment_transaction_id: tx.id,
      commitment_receipt: receipt || null, status: "expired",
    });
    await create("auction_registration_events", { registration_id: registration.id,
      event_type: "commitment_confirmed_after_registration_closed", actor_id: registration.bidder_id,
      metadata: { transactionId: tx.id, receipt } });
    return expired;
  }
  const eligibility = evaluateEligibility(user, normalizeAuctionSetup(setup.config || {}));
  const insider = await isDealershipInsider(car.dealer || car.dealer_id, registration.bidder_id);
  if (insider) {
    eligibility.eligible = false;
    eligibility.blockers.push("auction_insider");
  }
  if (!eligibility.eligible) {
    const blockedStatus = eligibility.blockers.some(b => ["account_not_banned", "personal_account", "auction_insider"].includes(b)) ? "suspended" : "pending_eligibility";
    const updatedBlocked = await update("auction_registrations", registration.id, {
      commitment_status: "satisfied",
      commitment_transaction_id: tx.id,
      commitment_receipt: receipt || null,
      status: blockedStatus,
      eligibility_status: "pending",
      eligibility_snapshot: { ...eligibility, capturedAt: new Date().toISOString() },
    });
    await create("auction_registration_events", {
      registration_id: registration.id,
      event_type: "commitment_confirmed_eligibility_pending",
      actor_id: registration.bidder_id,
      metadata: { transactionId: tx.id, receipt, blockers: eligibility.blockers },
    });
    return updatedBlocked;
  }
  const updated = await update("auction_registrations", registration.id, { commitment_status: "satisfied", commitment_transaction_id: tx.id, commitment_receipt: receipt || null, status: ACTIVE, eligibility_status: "eligible", eligibility_snapshot: { ...eligibility, capturedAt: new Date().toISOString() }, activated_at: new Date().toISOString() });
  await create("auction_registration_events", { registration_id: registration.id, event_type: "commitment_confirmed", actor_id: registration.bidder_id, metadata: { transactionId: tx.id, receipt } });
  return updated;
}

export async function assertBidderAuthorized({ auctionId, userId }) {
  const { car, setup, user } = await getContext(auctionId, userId);
  if (!setup || setup.publication_status !== "published") throw Object.assign(new Error("Auction is not published"), { status: 409, code: "AUCTION_NOT_PUBLISHED" });
  await assertNotDealershipInsider({ dealerId: car?.dealer || car?.dealer_id, userId });
  const currentEligibility = evaluateEligibility(user, normalizeAuctionSetup(setup.config || {}));
  if (!currentEligibility.eligible) throw Object.assign(new Error("Current bidder account eligibility is not satisfied"), { status: 403, code: "BIDDER_NOT_ELIGIBLE", blockers: currentEligibility.blockers });
  const registration = await findOne("auction_registrations", { auction_id: auctionId, bidder_id: userId });
  if (!registration || registration.status !== ACTIVE || registration.eligibility_status !== "eligible") throw Object.assign(new Error("Active auction registration and eligibility are required before bidding"), { status: 403, code: "BIDDER_REGISTRATION_REQUIRED" });
  if (registration.commitment_required && registration.commitment_status !== "satisfied") throw Object.assign(new Error("Auction commitment must be satisfied before bidding"), { status: 403, code: "BIDDER_COMMITMENT_REQUIRED" });
  return registration;
}

export { REGISTRATION_STATES };
