import express from "express";
import { protect, allowRoles } from "../middleware/auth.js";
import asyncHandler from "../middleware/asyncHandler.js";
import { requireDealerVerification } from "../middleware/dealerVerification.js";
import { dealerWorkspaceAccess } from "../middleware/dealerWorkspace.js";
import { assertPersonalAuctionGranted, getPersonalAuctionAccess } from "../services/personalAuctionGrant.service.js";
import { validatePersonalAuctionInput, buildPersonalAuctionConfig, PERSONAL_SELLER_FIELDS } from "../utils/personalAuctionRules.js";
import { getAuctionPlatformPolicy } from "../services/auctionPlatformPolicy.service.js";
import { getAuctionSetup, saveAuctionSetup, publishAuctionSetup, requestAuctionAmendment } from "../services/auctionSetup.service.js";

const router = express.Router();
// The dealership owner passes straight through. A staff member (personal account with an ACTIVE membership) works in the dealership's context
// ONLY while the dealer has switched on their "canManageAuctions" permission (off by default for every role; per-staff activation).
const dealerGuard = [protect, dealerWorkspaceAccess(["canManageAuctions"]), requireDealerVerification];

router.get("/cars/:id/auction/setup", ...dealerGuard, asyncHandler(async (req, res) => {
  const result = await getAuctionSetup(req.params.id, req.user.id);
  if (result.forbidden) return res.status(403).json({ success: false, message: "Not authorized for this vehicle" });
  if (!result.car) return res.status(404).json({ success: false, message: "Vehicle not found" });
  res.json({ success: true, car: result.car, setup: result.setup, capabilities: result.capabilities });
}));

router.put("/cars/:id/auction/setup", ...dealerGuard, asyncHandler(async (req, res) => {
  const result = await saveAuctionSetup({ carId: req.params.id, userId: req.user.id, body: req.body, req });
  res.json({ success: true, ...result });
}));

router.post("/cars/:id/auction/publish", ...dealerGuard, asyncHandler(async (req, res) => {
  try {
    const result = await publishAuctionSetup({ carId: req.params.id, userId: req.user.id, req });
    res.json({ success: true, ...result });
  } catch (error) {
    if (error.details) return res.status(error.status || 422).json({ success: false, message: error.message, ...error.details });
    throw error;
  }
}));

router.post("/cars/:id/auction/amendments", ...dealerGuard, asyncHandler(async (req, res) => {
  const amendment = await requestAuctionAmendment({ carId: req.params.id, userId: req.user.id, body: req.body, req });
  res.status(201).json({ success: true, amendment });
}));

// ── PERSONAL ACCOUNTS (owner decision 2026-12-18) ─────────────────────────────────────────────────────────────────────────────
// A personal account may set up an auction only while auctions are switched ON for THAT account, with platform-fixed rules: the seller
// supplies price, optional reserve, dates, collection place and the terms acceptance only. The per-vehicle safety gate still applies at publish.
const personalGuard = [protect, allowRoles("user"), asyncHandler(async (req, res, next) => {
  if (req.user.emailVerified !== true) return res.status(403).json({ success: false, code: "EMAIL_VERIFICATION_REQUIRED", message: "Verify your e-mail address before setting up an auction." });
  try { await assertPersonalAuctionGranted(req.user.id); next(); }
  catch (e) { res.status(e.status || 503).json({ success: false, code: e.code || "PERSONAL_AUCTION_GRANT_UNAVAILABLE", message: e.message }); }
})];

// Tells a personal account whether auctions are switched on for it, and the fixed rules it would run with. Needs no grant.
router.get("/personal-auction/status", protect, allowRoles("user"), asyncHandler(async (req, res) => {
  res.set("Cache-Control", "no-store");
  let access = { granted: false, globalEnabled: false, individualGranted: false, eligible: false }; let unavailable = false;
  try { access = await getPersonalAuctionAccess(req.user.id); } catch (e) { if (e.status === 503) unavailable = true; else throw e; }
  const policy = await getAuctionPlatformPolicy().catch(() => ({}));
  const c = buildPersonalAuctionConfig({ startingBid: 0 }, policy.personalAuctionRules);
  res.json({ success: true, ...access, unavailable, emailVerified: req.user.emailVerified === true,
    sellerFields: PERSONAL_SELLER_FIELDS,
    fixedRules: { bidIncrement: c.bidIncrement, commitmentPercent: c.commitment.percent, commitmentHeldBy: "KAYARD.KE", antiSnipe: c.antiSnipe, antiSnipeWindowSeconds: c.antiSnipeWindowSeconds, antiSnipeExtensionSeconds: c.antiSnipeExtensionSeconds, maxExtensions: c.maxExtensions, settlement: c.settlement.mode, paymentDeadlineHours: c.paymentDeadlineHours } });
}));

// A personal account reads ITS OWN vehicle's saved setup (ownership is checked by the service); no grant is needed just to look.
router.get("/cars/:id/auction/personal-setup", protect, allowRoles("user"), asyncHandler(async (req, res) => {
  const result = await getAuctionSetup(req.params.id, req.user.id);
  if (result.forbidden) return res.status(403).json({ success: false, message: "Not authorized for this vehicle" });
  if (!result.car) return res.status(404).json({ success: false, message: "Vehicle not found" });
  res.json({ success: true, setup: result.setup });
}));

router.put("/cars/:id/auction/personal-setup", ...personalGuard, asyncHandler(async (req, res) => {
  const checked = validatePersonalAuctionInput(req.body);
  if (!checked.ok) return res.status(400).json({ success: false, code: "PERSONAL_AUCTION_RULE_FIXED", message: checked.errors.join("; "), errors: checked.errors });
  const policy = await getAuctionPlatformPolicy();
  const config = buildPersonalAuctionConfig(req.body, policy.personalAuctionRules);
  const result = await saveAuctionSetup({ carId: req.params.id, userId: req.user.id, body: { config }, req });
  res.json({ success: true, ...result, fixedRules: { bidIncrement: config.bidIncrement, commitmentPercent: config.commitment.percent, antiSnipe: config.antiSnipe, settlement: config.settlement.mode, paymentDeadlineHours: config.paymentDeadlineHours } });
}));

router.post("/cars/:id/auction/personal-publish", ...personalGuard, asyncHandler(async (req, res) => {
  try {
    const result = await publishAuctionSetup({ carId: req.params.id, userId: req.user.id, req });
    res.json({ success: true, ...result });
  } catch (error) {
    if (error.details) return res.status(error.status || 422).json({ success: false, message: error.message, ...error.details });
    throw error;
  }
}));

export default router;
