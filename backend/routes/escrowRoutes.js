// backend/routes/escrowRoutes.js - Production v2.0 (State Machine)
// ─────────────────────────────────────────────────────────────
// Strict state machine escrow routes.
// Every state-changing endpoint validates the transition via
// escrowStateMachine before executing. Role permissions are
// checked at both route and state machine level.
// ─────────────────────────────────────────────────────────────

import express from "express";
import { protect } from "../middleware/auth.js";
import asyncHandler from "../middleware/asyncHandler.js";
import { validateObjectId, validateResponse, escrowResponseSchema, escrowStateResponseSchema } from "../middleware/validate.js";
import { createLimiter } from "../middleware/rateLimiter.js";
import { escrowAdminOnly, escrowViewOnly, escrowOperateOnly, escrowReleaseOnly, escrowRefundOnly, escrowSettlementOnly, escrowReconcileOnly, requireEscrowPermission, canViewEscrow } from "../utils/escrowAccess.js";
import { idempotencyCheck } from "../middleware/idempotency.js";
import { findById } from "../db/index.js";
import { resolveEscrowReleasePolicy, releaseDaysForEscrow } from "../services/escrowReleasePolicy.service.js";
import { getEscrowRules, getPrimaryEscrowAccount, sanitizeEscrowAccount, verifyEscrowFunding } from "../services/escrowConfiguration.service.js";
import { getEscrowOperationsDashboard, getEscrowOperationsCase, runEscrowReconciliation, runEscrowAnomalyScan, initiateEscrowPayout } from "../controllers/escrowOperationsController.js";

import {
  getAllEscrows,
  getUserEscrows,
  getEscrowById,
  getEscrowState,
  releaseEscrow,
  refundEscrow,
  confirmVehicleHandler,
  confirmDelivery,
  requestRelease,
  disputeEscrow,
  closeEscrowHandler,
  completeEscrowRefund,
} from "../controllers/escrowController.js";

const router = express.Router();

// =============================
// 🌐 PUBLIC PROGRAM STATUS
// The only unauthenticated escrow endpoint. It exposes whether the program is
// switched on and the admin-published rules — nothing about any deal, balance
// or account — so public pages can describe escrow from the platform's actual
// state instead of a hard-coded claim.
// =============================
router.get("/program", asyncHandler(async (req, res) => {
  const rules = await getEscrowRules();
  const releasePolicy = await resolveEscrowReleasePolicy();
  res.set("Cache-Control", "public, max-age=60");
  res.json({
    success: true,
    data: {
      enabled: rules.enabled === true,
      fundingMethods: rules.fundingMethods,
      releaseDays: releasePolicy.releaseDays,
      minimumAmount: Number(rules.minimumAmount || 0),
      maximumAmount: rules.maximumAmount == null ? null : Number(rules.maximumAmount),
      currency: "KES",
    },
  });
}));

// =============================
// 🏦 ESCROW OPERATIONS CENTER
// Projection/control layer over canonical escrow services.
// =============================
router.get("/operations/dashboard", protect, escrowViewOnly, asyncHandler(getEscrowOperationsDashboard));
router.get("/operations/case/:id", protect, escrowViewOnly, validateObjectId, asyncHandler(getEscrowOperationsCase));
router.post("/operations/reconcile", protect, escrowReconcileOnly, idempotencyCheck, asyncHandler(runEscrowReconciliation));
router.post("/operations/anomaly-scan", protect, escrowOperateOnly, idempotencyCheck, asyncHandler(runEscrowAnomalyScan));
router.post("/operations/case/:id/payout", protect, escrowSettlementOnly, idempotencyCheck, validateObjectId, asyncHandler(initiateEscrowPayout));

// =============================
// 📄 GET: USER ESCROWS
// =============================
router.get("/my", protect, asyncHandler(getUserEscrows));

// =============================
// 📄 GET: ALL ESCROWS (ADMIN)
// =============================
router.get("/", protect, escrowViewOnly, asyncHandler(getAllEscrows));

// =============================
// 🔍 GET: SINGLE ESCROW
// =============================
router.get("/:id", protect, validateObjectId, validateResponse(escrowResponseSchema), asyncHandler(getEscrowById));

// =============================
// 🔍 GET: STATE MACHINE INFO
// =============================
/**
 * @swagger
 * /api/escrow/{id}/state:
 *   get:
 *     summary: Get escrow state machine information
 *     description: Retrieves the current state of an escrow and available state transitions
 *     tags: [Escrow]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Escrow ID
 *     responses:
 *       200:
 *         description: Escrow state information retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 data:
 *                   type: object
 *                   properties:
 *                     currentState:
 *                       type: string
 *                     allowedTransitions:
 *                       type: array
 *                       items:
 *                         type: string
 *                     history:
 *                       type: array
 *                       items:
 *                         type: object
 *       400:
 *         description: Invalid escrow ID
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Not a party to this escrow and not authorized staff
 *       404:
 *         description: Escrow not found
 */
router.get("/:id/state", protect, validateObjectId, validateResponse(escrowStateResponseSchema), asyncHandler(getEscrowState));

// =============================
// ✅ VEHICLE CONFIRMED (BUYER)
// =============================
/**
 * @swagger
 * /api/escrow/{id}/confirm-vehicle:
 *   post:
 *     summary: Confirm vehicle receipt (buyer)
 *     description: Buyer confirms they have received the vehicle and it matches the description
 *     tags: [Escrow]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Escrow ID
 *     responses:
 *       200:
 *         description: Vehicle confirmed successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 message:
 *                   type: string
 *                 data:
 *                   type: object
 *       400:
 *         description: Invalid state transition
 *       401:
 *         description: Unauthorized
 *       404:
 *         description: Escrow not found
 */
router.post(
  "/:id/confirm-vehicle",
  protect,
  idempotencyCheck,
  validateObjectId,
  asyncHandler(confirmVehicleHandler),
);

// =============================
// 🚚 DELIVERED (SELLER)
// =============================
router.post(
  "/:id/confirm-delivery",
  protect,
  idempotencyCheck,
  validateObjectId,
  asyncHandler(confirmDelivery),
);

// =============================
// 📋 REQUEST RELEASE (BUYER)
// =============================
router.post(
  "/:id/request-release",
  protect,
  idempotencyCheck,
  validateObjectId,
  asyncHandler(requestRelease),
);

// =============================
// ⚠️ DISPUTE (BUYER / SELLER / ADMIN)
// =============================
router.post(
  "/:id/dispute",
  protect,
  idempotencyCheck,
  validateObjectId,
  asyncHandler(disputeEscrow),
);

// =============================
// 💰 RELEASE (ADMIN)
// =============================
router.post(
  "/:id/release",
  protect,
  escrowAdminOnly,
  escrowReleaseOnly,
  createLimiter,
  idempotencyCheck,
  validateObjectId,
  asyncHandler(releaseEscrow),
);

// =============================
// 🔁 REFUND (ADMIN)
// =============================
router.post(
  "/:id/refund",
  protect,
  escrowAdminOnly,
  escrowRefundOnly,
  createLimiter,
  idempotencyCheck,
  validateObjectId,
  asyncHandler(refundEscrow),
);

router.post(
  "/:id/refund/:refundId/complete",
  protect,
  escrowAdminOnly,
  escrowSettlementOnly,
  createLimiter,
  idempotencyCheck,
  validateObjectId,
  asyncHandler(completeEscrowRefund),
);

// =============================
// 🔒 CLOSE (ADMIN)
// =============================
/**
 * @swagger
 * /api/escrow/{id}/close:
 *   post:
 *     summary: Close escrow (admin only)
 *     description: Admin forcibly closes an escrow, typically for dispute resolution or cleanup
 *     tags: [Escrow]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Escrow ID
 *     responses:
 *       200:
 *         description: Escrow closed successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 message:
 *                   type: string
 *                 data:
 *                   type: object
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden - admin only
 *       404:
 *         description: Escrow not found
 */
router.post(
  "/:id/close",
  protect,
  escrowAdminOnly,
  requireEscrowPermission("emergency_escrow_control"),
  createLimiter,
  idempotencyCheck,
  validateObjectId,
  asyncHandler(closeEscrowHandler),
);

// =============================
// 🏦 BANK FUNDING INSTRUCTIONS / VERIFICATION
// =============================
router.get("/:id/funding-instructions", protect, validateObjectId, asyncHandler(async (req, res) => {
  const escrow = await findById("escrows", req.params.id);
  if (!escrow) return res.status(404).json({ success: false, message: "Escrow not found" });
  if (!canViewEscrow(escrow, req.user)) return res.status(403).json({ success: false, message: "Not authorized" });
  const rules = await getEscrowRules();
  const releaseDays = await releaseDaysForEscrow(escrow); // this escrow's own recorded terms, never a later policy change
  const account = await getPrimaryEscrowAccount();
  return res.json({ success: true, data: { fundingMethod: "bank_transfer", rules: { releaseDays, minimumAmount: rules.minimumAmount, maximumAmount: rules.maximumAmount }, account: sanitizeEscrowAccount(account), amount: escrow.amount, reference: escrow.fundingReference || `KAYARD-ESCROW-${escrow.id}` } });
}));

router.post("/:id/verify-funding", protect, escrowReconcileOnly, idempotencyCheck, validateObjectId, asyncHandler(async (req, res) => {
  const reference = String(req.body?.fundingReference || "").trim();
  if (!reference) return res.status(400).json({ success: false, message: "Funding reference is required" });
  const result = await verifyEscrowFunding(req.params.id, req.user.id, reference);
  return res.json({ success: true, data: result });
}));

// =============================
// 🚨 FALLBACK
// =============================
router.use((req, res) => {
  res.status(404).json({ success: false, message: "Escrow route not found" });
});

export default router;
