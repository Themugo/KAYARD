import AuditLog from "../models/AuditLog.js";

// Admin recovery remains available, but no privileged mutation is implicit.
// Authorization runs before this middleware. The existing canonical lifecycle
// still records the operation result, and this record retains the reason.
export const requireAuctionInterventionReason = (action) => async (req, res, next) => {
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  if (reason.length < 5 || reason.length > 1000) {
    return res.status(400).json({ success: false, code: "AUCTION_INTERVENTION_REASON_REQUIRED", message: "An intervention reason of 5–1000 characters is required." });
  }
  try {
    await AuditLog.create({
      action: "auction_admin_intervention_requested", actor: req.user?.id ?? req.user?._id, actorRole: req.user?.role, ip: req.ip,
      target: req.params.carId ?? req.params.id ?? req.params.bidId, targetModel: "Auction",
      details: { action, reason },
    });
    return next();
  } catch (error) { return next(error); }
};
