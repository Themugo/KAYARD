import express from "express";
import { protect, adminOnly } from "../middleware/auth.js";
import { requirePermission, PERMISSIONS } from "../middleware/rbac.js";
import { requireDealerVerification } from "../middleware/dealerVerification.js";
import { validateObjectId } from "../middleware/validate.js";
import asyncHandler from "../middleware/asyncHandler.js";
import { findById, findOne } from "../db/index.js";
import { initiatePayment } from "../services/paymentService.js";
import { getAuctionOutcome, createOptionalEscrowForOutcome, defaultAuctionWinner } from "../services/auctionSettlement.service.js";
import { getDealerAuctionCapabilities, getAuctionPlatformPolicy, setAuctionPlatformPolicy } from "../services/auctionPlatformPolicy.service.js";
import { getWinnerHandover } from "../services/auctionHandover.service.js";
import { buildWinnerCertificate } from "../services/auctionCertificate.service.js";
import { logActionFromReq } from "../utils/securityLogger.js";

const router = express.Router();

router.get("/:id/outcome", protect, validateObjectId, asyncHandler(async (req, res) => {
  const outcome = await getAuctionOutcome(req.params.id);
  if (!outcome) return res.status(404).json({ success: false, message: "Auction outcome not available" });
  const isAdmin = ["admin", "super_admin", "superadmin", "staff"].includes(req.user?.role);
  const isParticipant = String(outcome.winnerUserId) === String(req.user.id) || String(outcome.organizerId) === String(req.user.id);
  if (!isAdmin && !isParticipant) return res.status(403).json({ success: false, message: "Not authorized to view this auction outcome" });
  // "pending" on the outcome means unpaid, including before any payment
  // attempt. Only the winner needs to know if an actual payment intent exists.
  // Use the same lookup as initiatePayment; never return payment IDs or PII.
  const winnerPaymentPending = String(outcome.winnerUserId) === String(req.user.id)
    && outcome.status === "payment_due" && outcome.settlementMode === "direct"
    ? Boolean(await findOne("payments", { user: req.user.id, car: outcome.carId, status: "pending", type: "auction_win" }))
    : false;
  res.set("Cache-Control", "no-store");
  res.json({ success: true, outcome, winnerPaymentPending });
}));

router.get("/:id/certificate", protect, validateObjectId, asyncHandler(async (req, res) => {
  res.json({ success: true, certificate: await buildWinnerCertificate({ auctionId: req.params.id, userId: req.user.id }) });
}));

router.get("/:id/handover", protect, validateObjectId, asyncHandler(async (req, res) => {
  res.json({ success: true, handover: await getWinnerHandover({ auctionId: req.params.id, userId: req.user.id }) });
}));

router.get("/:id/settlement-capabilities", protect, requireDealerVerification, asyncHandler(async (req, res) => {
  const setup = await findOne("auction_setups", { car_id: req.params.id });
  if (!setup || String(setup.organizerId) !== String(req.user.id)) return res.status(403).json({ success: false, message: "Not authorized for this auction" });
  res.json({ success: true, capabilities: await getDealerAuctionCapabilities() });
}));

router.post("/:id/outcome/payment", protect, validateObjectId, asyncHandler(async (req, res) => {
  const outcome = await getAuctionOutcome(req.params.id);
  if (!outcome) return res.status(404).json({ success: false, message: "Auction outcome not found" });
  if (String(outcome.winnerUserId) !== String(req.user.id)) return res.status(403).json({ success: false, message: "Only the auction winner may initiate winner payment" });
  if (outcome.settlementMode !== "direct") return res.status(409).json({ success: false, code: "AUCTION_ESCROW_SELECTED", message: "This auction uses escrow settlement. Use the configured custody funding flow." });
  if (outcome.status !== "payment_due") return res.status(409).json({ success: false, message: "Auction is not awaiting direct winner payment" });
  const auctionSetup = await findOne("auction_setups", { car_id: req.params.id, publication_status: "published" });
  if (auctionSetup?.config?.biddingMode === "commitment_only") return res.status(409).json({ success: false, code: "DEALER_DIRECT_PAYMENT", message: "Use the winning dealership’s configured balance payment instructions. KAYARD does not collect the dealer balance." });
  const winner = await findById("users", req.user.id);
  const verifiedPhone = String(winner?.phone || "").trim();
  if (!verifiedPhone || winner?.phoneVerified !== true) {
    return res.status(400).json({ success: false, code: "VERIFIED_PHONE_REQUIRED", message: "A verified phone number on your KAYARD.KE profile is required for winner payment" });
  }
  const suppliedPhone = String(req.body?.phone || "").trim();
  if (suppliedPhone && suppliedPhone !== verifiedPhone) {
    return res.status(400).json({ success: false, code: "PROFILE_PHONE_MISMATCH", message: "Winner payment must use the verified phone number on your KAYARD.KE profile" });
  }
  const result = await initiatePayment({
    userId: req.user.id,
    carId: outcome.carId,
    type: "auction_win",
    amount: Number(outcome.paymentDueAmount ?? outcome.winningAmount),
    phone: verifiedPhone,
    metadata: { auctionOutcomeId: outcome.id },
  });
  if (!result.success) {
    return res.status(409).json({
      success: false,
      code: result.payment?.status === "pending" ? "WINNER_PAYMENT_IN_PROGRESS" : "WINNER_PAYMENT_NOT_STARTED",
      message: result.message || "Winner payment could not be initiated",
      payment: result.payment ? { id: result.payment.id, status: result.payment.status, amount: result.payment.amount } : undefined,
    });
  }
  res.json({ success: true, ...result });
}));

router.post("/:id/outcome/escrow", protect, requireDealerVerification, validateObjectId, asyncHandler(async (req, res) => {
  const setup = await findOne("auction_setups", { car_id: req.params.id });
  if (!setup || String(setup.organizerId) !== String(req.user.id)) return res.status(403).json({ success: false, message: "Not authorized for this auction" });
  const outcome = await getAuctionOutcome(req.params.id);
  if (!outcome) return res.status(404).json({ success: false, message: "Auction outcome not found" });
  const updated = await createOptionalEscrowForOutcome({ outcomeId: outcome.id, actorId: req.user.id, req });
  res.json({ success: true, outcome: updated });
}));

router.post("/:id/outcome/default", protect, requireDealerVerification, validateObjectId, asyncHandler(async (req, res) => {
  const setup = await findOne("auction_setups", { car_id: req.params.id });
  if (!setup || String(setup.organizerId) !== String(req.user.id)) return res.status(403).json({ success: false, message: "Not authorized for this auction" });
  const outcome = await getAuctionOutcome(req.params.id);
  if (!outcome) return res.status(404).json({ success: false, message: "Auction outcome not found" });
  const updated = await defaultAuctionWinner({ outcomeId: outcome.id, actorId: req.user.id, req });
  res.json({ success: true, outcome: updated });
}));

router.get("/platform/policy", protect, adminOnly, asyncHandler(async (req, res) => {
  res.json({ success: true, policy: await getAuctionPlatformPolicy(), commitmentOnlyCertified: process.env.AUCTION_COMMITMENT_ONLY_CERTIFIED === "true" });
}));

// Changing the platform-wide auction policy was open to any staff role; it now needs manage_platform (admin, superadmin). Access control only; the policy service is unchanged.
router.put("/platform/policy", protect, adminOnly, requirePermission(PERMISSIONS.MANAGE_SETTINGS), asyncHandler(async (req, res) => {
  const policy = await setAuctionPlatformPolicy({ config: req.body || {}, actorId: req.user.id });
  await logActionFromReq(req, "auction_platform_policy_updated", { target: policy.id, targetModel: "AuctionPlatformPolicy", details: { feePolicyVersion: policy.config?.successFeePolicyVersion, feePolicyChangeReason: policy.config?.successFeePolicyReason } });
  res.json({ success: true, policy });
}));

export default router;
