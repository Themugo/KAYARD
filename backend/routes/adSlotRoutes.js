import express from "express";
import asyncHandler from "../middleware/asyncHandler.js";
import { protect, adminOnly } from "../middleware/auth.js";
import { requirePermission, PERMISSIONS } from "../middleware/rbac.js";
import { validateObjectId } from "../middleware/validate.js";
import { adEventLimiter } from "../middleware/rateLimiter.js";
import {
  getAdSlots,
  getAllAdSlots,
  createAdSlot,
  updateAdSlot,
  deleteAdSlot,
  getAdStats,
  recordAdEvent,
} from "../controllers/adSlotController.js";

const router = express.Router();

// Public - every real visitor sees only currently-visible ad slots,
// optionally filtered by placement.
router.get("/", asyncHandler(getAdSlots));

// Admin-only - the Ad Manager panel's own reads/writes, including
// hidden slots.
router.get("/all", protect, adminOnly, requirePermission(PERMISSIONS.MANAGE_ADS), asyncHandler(getAllAdSlots));
router.get("/stats", protect, adminOnly, requirePermission(PERMISSIONS.MANAGE_ADS), asyncHandler(getAdStats));
router.post("/:id/events", adEventLimiter, validateObjectId, asyncHandler(recordAdEvent));
router.post("/", protect, adminOnly, requirePermission(PERMISSIONS.MANAGE_ADS), asyncHandler(createAdSlot));
router.put("/:id", protect, adminOnly, requirePermission(PERMISSIONS.MANAGE_ADS), validateObjectId, asyncHandler(updateAdSlot));
router.delete("/:id", protect, adminOnly, requirePermission(PERMISSIONS.MANAGE_ADS), validateObjectId, asyncHandler(deleteAdSlot));

export default router;
