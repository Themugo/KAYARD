// backend/routes/leadRoutes.js - Production Hardened v7.0
// ─────────────────────────────────────────────────────────────
// Lead routes
// Dealer and admin routes for lead management
// ─────────────────────────────────────────────────────────────

import express from "express";
import {
  getLeads,
  getMySellerEnquiries,
  getLead,
  createLeadManual,
  updateStage,
  archiveLeadHandler,
  markAsHot,
  addNote,
  getTimeline,
  getAnalytics,
  getPipeline,
  getConversionReport,
} from "../controllers/leadController.js";
import { protect, adminOnly, dealerOnly } from "../middleware/auth.js";
import asyncHandler from "../middleware/asyncHandler.js";
import { validate, validateObjectId, validateQuery, analyticsQuerySchema } from "../middleware/validate.js";
import { createLeadSchema, leadNoteSchema } from "../validation/lead.schema.js";
import { paymentLimiter } from "../middleware/rateLimiter.js";
import { submitOfferSchema, respondOfferSchema, payOfferSchema, cancelSettlementSchema } from "../validation/offerNegotiation.schema.js";
import { getOffers, submitOffer, respondToOffer, getBuyerNegotiations, payOffer, getOfferSettlement, cancelOfferSettlement } from "../controllers/offerNegotiationController.js";

const router = express.Router();

// =============================
// 📋 DEALER ROUTES
// =============================

// Get dealer's leads
router.get("/", protect, validateQuery(analyticsQuerySchema), asyncHandler(getLeads));

// Personal seller inbox must precede the parameterized /:leadId routes.
router.get("/mine/seller-enquiries", protect, asyncHandler(getMySellerEnquiries));

// Buyer inbox must precede the parameterized /:leadId/offers route.
router.get("/mine/offers", protect, asyncHandler(getBuyerNegotiations));

// Canonical buyer/seller offer negotiation, attached to the existing lead.
router.get("/:leadId/offers", protect, asyncHandler(getOffers));
router.post("/:leadId/offers", protect, validate(submitOfferSchema), asyncHandler(submitOffer));
router.post("/:leadId/offers/:offerId/actions", protect, validate(respondOfferSchema), asyncHandler(respondToOffer));
router.get("/:leadId/offers/:offerId/settlement", protect, asyncHandler(getOfferSettlement));
router.post("/:leadId/offers/:offerId/pay", protect, paymentLimiter, validate(payOfferSchema), asyncHandler(payOffer));
router.post("/:leadId/offers/:offerId/settlement/cancel", protect, validate(cancelSettlementSchema), asyncHandler(cancelOfferSettlement));

// Get lead details
router.get("/:leadId", protect, validateObjectId, asyncHandler(getLead));

// Create lead manually — the caller becomes the lead's dealer, so only dealer/seller (and staff, per the existing
// dealerOnly convention shared with /api/dealer-platform/leads) may create one. Authorization precedes validation.
router.post("/", protect, dealerOnly, validate(createLeadSchema), asyncHandler(createLeadManual));

// Update lead stage
router.put("/:leadId/stage", protect, validateObjectId, asyncHandler(updateStage));

// Archive lead
router.put("/:leadId/archive", protect, validateObjectId, asyncHandler(archiveLeadHandler));

// Mark as hot
router.put("/:leadId/hot", protect, validateObjectId, asyncHandler(markAsHot));

// Add note
router.post("/:leadId/notes", protect, validateObjectId, validate(leadNoteSchema), asyncHandler(addNote));

// Get lead timeline
router.get("/:leadId/timeline", protect, validateObjectId, asyncHandler(getTimeline));

// Get lead analytics
router.get("/analytics/summary", protect, validateQuery(analyticsQuerySchema), asyncHandler(getAnalytics));

// Get lead pipeline
router.get("/pipeline/view", protect, validateQuery(analyticsQuerySchema), asyncHandler(getPipeline));

// Get conversion report
router.get("/conversion/report", protect, validateQuery(analyticsQuerySchema), asyncHandler(getConversionReport));

export default router;
