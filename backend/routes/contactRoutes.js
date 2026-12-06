import express from "express";
import rateLimit from "express-rate-limit";
import { submitContact, listContacts, markRead } from "../controllers/contactController.js";
import { protect, adminOnly } from "../middleware/auth.js";
import { requirePermission, requireAnyPermission, PERMISSIONS } from "../middleware/rbac.js";
import { validateObjectId, validateQuery, analyticsQuerySchema } from "../middleware/validate.js";

const router = express.Router();

const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  skipFailedRequests: true,
  message: { success: false, message: "Too many messages. Try again later." },
});

// Two layers: at most 5 messages SENT per hour per address, and at most 30 attempts of any kind, so a typo does not use up the
// allowance while scripted probing is still bounded.
const contactAttemptLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  message: { success: false, message: "Too many attempts. Try again later." },
});

router.post("/", contactAttemptLimiter, contactLimiter, submitContact);
router.get("/", protect, adminOnly, validateQuery(analyticsQuerySchema), listContacts);
router.patch("/:id/read", protect, adminOnly, requirePermission(PERMISSIONS.MANAGE_SUPPORT), validateObjectId, markRead);

export default router;
