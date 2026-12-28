import { requireAuctionInterventionReason } from "../middleware/auctionIntervention.js";
import express from "express";
import { protect, adminOnly } from "../middleware/auth.js";
import { requirePermission, PERMISSIONS } from "../middleware/rbac.js";
import asyncHandler from "../middleware/asyncHandler.js";
import { validateObjectId, validateBid, validateResponse, bidResponseSchema, validateQuery, bidListQuerySchema } from "../middleware/validate.js";
import { bidLimiter } from "../middleware/rateLimiter.js";
import { idempotencyCheck } from "../middleware/idempotency.js";
import { mpesaIpWhitelist, validateMpesaCallback } from "../middleware/mpesaSecurity.js";

import { placeBid, getAuctionBids, confirmBidPayment, endAuction, getMyBids } from "../controllers/bidController.js";

import Bid from "../models/Bid.js";
import { closeAuction } from "../services/auctionClose.service.js";
import { isMissingDatabaseObject } from "../middleware/provisioningGuard.js";

const router = express.Router();

// =============================
// ⚙️ SAFE PAGINATION
// =============================
const getPagination = (req) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Number(req.query.limit) || 20, 100);
  const skip = (page - 1) * limit;

  return { page, limit, skip };
};

// =============================
// 👤 MY BIDS (USER)
// =============================
router.get("/my", protect, validateQuery(bidListQuerySchema), asyncHandler(getMyBids));

// =============================
// ⚡ PLACE BID (USER) - Idempotent to prevent duplicate bids
// =============================
router.post(
  "/:id/bid",
  protect,
  bidLimiter, // 🚦 max 10 bids/min per user
  idempotencyCheck,
  validateObjectId,
  validateBid,
  asyncHandler(placeBid),
);

// =============================
// 📊 GET BIDS FOR A CAR
// =============================
router.get("/:id/bids", protect, validateObjectId, validateQuery(bidListQuerySchema), asyncHandler(getAuctionBids));

// =============================
// 📲 MPESA CALLBACK (SAFE ENTRY) - Idempotent to prevent duplicate callbacks
// =============================
router.post(
  "/mpesa/callback",
  mpesaIpWhitelist,
  validateMpesaCallback,
  idempotencyCheck,
  asyncHandler(confirmBidPayment),
);

// =============================
// 🏁 END AUCTION (ADMIN) - Idempotent to prevent duplicate auction endings
// =============================
router.post("/:id/end", protect, adminOnly, requirePermission(PERMISSIONS.MANAGE_BIDS), validateObjectId, requireAuctionInterventionReason("end"), idempotencyCheck, asyncHandler(endAuction));

// =============================
// 🧠 ADMIN: ALL BIDS (PAGINATED + FILTERS)
// =============================
router.get(
  "/admin/all",
  protect,
  adminOnly,
  requirePermission(PERMISSIONS.MANAGE_BIDS),
  asyncHandler(async (req, res) => {
    const { page, limit, skip } = getPagination(req);

    const filter = {};

    // 🔍 FILTERS
    if (req.query.carId) filter.carId = req.query.carId;
    if (req.query.userId) filter.user = req.query.userId;
    if (req.query.status) filter.status = req.query.status;

    // 💰 RANGE FILTER
    if (req.query.min || req.query.max) {
      filter.amount = {};
      if (req.query.min) filter.amount.$gte = Number(req.query.min);
      if (req.query.max) filter.amount.$lte = Number(req.query.max);
    }

    const [bids, total] = await Promise.all([
      Bid.find(filter)
        .populate("carId", "title")
        .populate("user", "name email")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),

      Bid.countDocuments(filter),
    ]);

    res.json({
      success: true,
      bids,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      },
    });
  }),
);

// =============================
// 🚨 ADMIN: FLAG SUSPICIOUS BIDS
// =============================
router.get(
  "/admin/suspicious",
  protect,
  adminOnly,
  asyncHandler(async (req, res) => {
    // Nothing in this repository writes bids.is_suspicious and the column is not in supabase/migrations: the flagging
    // pipeline (fraud_detections storage) is not provisioned. Say so (503) instead of a generic 500 or a fake empty queue.
    let bids;
    try {
      bids = await Bid.find({ isSuspicious: true })
        .populate("user", "name email")
        .populate("carId", "title")
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();
    } catch (err) {
      if (!isMissingDatabaseObject(err)) throw err;
      return res.status(503).json({
        success: false,
        code: "FEATURE_NOT_PROVISIONED",
        feature: "Suspicious-bid flagging",
        message: "Suspicious-bid flagging is not provisioned in this environment (no bid flag storage exists). The queue is unavailable, not empty.",
      });
    }

    res.json({
      success: true,
      bids,
    });
  }),
);

// =============================
// 🏆 ADMIN: MARK WINNER MANUALLY
// =============================
router.post(
  "/admin/:bidId/set-winner",
  protect,
  adminOnly,
  requirePermission(PERMISSIONS.MANAGE_BIDS),
  validateObjectId,
  requireAuctionInterventionReason("confirm-winner"),
  asyncHandler(async (req, res) => {
    const bid = await Bid.findById(req.params.bidId).lean();

    if (!bid) {
      return res.status(404).json({
        success: false,
        message: "Bid not found",
      });
    }

    // Winner selection must converge through the canonical atomic auction
    // close/settlement path; direct Bid.markWinner would create a second
    // transaction path that can diverge from escrow, losers and the ledger.
    const result = await closeAuction(bid.carId, {
      req,
      actor: req.user,
      reason: "admin_set_winner",
      winnerBidId: req.params.bidId,
    });

    if (!result.success && !result.alreadyClosed) {
      return res.status(409).json({
        success: false,
        message: result.message || "Unable to settle auction winner",
      });
    }

    res.json({
      success: true,
      result,
    });
  }),
);

export default router;
