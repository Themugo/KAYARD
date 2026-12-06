// CORE PLATFORM: business ownership transfer (garage/workshop and inspection businesses). Authenticated users only; every action is
// attributed, audited and, for the two ownership-changing actions, protected by a password step-up.
import express from "express";
import { protect } from "../middleware/auth.js";
import asyncHandler from "../middleware/asyncHandler.js";
import { stepUpLimiter } from "../middleware/rateLimiter.js";
import { checkPasswordStepUp } from "../utils/stepUp.js";
import { logActionFromReq } from "../utils/securityLogger.js";
import { initiateTransfer, acceptTransfer, declineTransfer, cancelTransfer, listMine, listOwnedBusinesses } from "../services/businessOwnershipTransfer.service.js";

const router = express.Router();
router.use(protect);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail = (res, err) => res.status(err.statusCode || 500).json({ success: false, code: err.code, message: err.statusCode ? err.message : "The request could not be completed." });
const guard = (fn) => asyncHandler(async (req, res) => { try { await fn(req, res); } catch (err) { fail(res, err); } });
const stepUp = async (req, res) => { const bad = await checkPasswordStepUp(req.user.id, req.body?.password); if (bad) { res.status(403).json(bad); return false; } return true; };

router.get("/", guard(async (req, res) => res.json({ success: true, transfers: await listMine(req.user.id), businesses: await listOwnedBusinesses(req.user.id) })));

router.post("/", stepUpLimiter, guard(async (req, res) => {
  const { businessId, toEmail, reason } = req.body || {};
  if (!UUID.test(String(businessId || ""))) return res.status(400).json({ success: false, code: "BUSINESS_REQUIRED", message: "Choose the business to transfer." });
  if (!(await stepUp(req, res))) return;
  const out = await initiateTransfer({ ownerId: req.user.id, businessId, toEmail, reason });
  await logActionFromReq(req, "ownership_transfer_initiate", { target: out.id, targetModel: "BusinessOwnershipTransfer", details: { businessId } });
  res.status(201).json({ success: true, transfer: out });
}));

router.post("/:id/accept", stepUpLimiter, guard(async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).json({ success: false, code: "TRANSFER_NOT_FOUND", message: "Transfer request not found." });
  if (!(await stepUp(req, res))) return;
  const out = await acceptTransfer({ userId: req.user.id, transferId: req.params.id });
  await logActionFromReq(req, "ownership_transfer_complete", { target: req.params.id, targetModel: "BusinessOwnershipTransfer", details: { businessId: out.businessId } });
  res.json({ success: true, ...out });
}));

router.post("/:id/decline", guard(async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).json({ success: false, code: "TRANSFER_NOT_FOUND", message: "Transfer request not found." });
  await declineTransfer({ userId: req.user.id, transferId: req.params.id });
  await logActionFromReq(req, "ownership_transfer_decline", { target: req.params.id, targetModel: "BusinessOwnershipTransfer" });
  res.json({ success: true });
}));

router.post("/:id/cancel", guard(async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).json({ success: false, code: "TRANSFER_NOT_FOUND", message: "Transfer request not found." });
  await cancelTransfer({ userId: req.user.id, transferId: req.params.id });
  await logActionFromReq(req, "ownership_transfer_cancel", { target: req.params.id, targetModel: "BusinessOwnershipTransfer" });
  res.json({ success: true });
}));

export default router;
