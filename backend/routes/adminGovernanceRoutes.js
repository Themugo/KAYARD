// CORE PLATFORM: read-only business directory (admin + superadmin) and governance overview (superadmin only).
import express from "express";
import { allowRoles } from "../middleware/auth.js";
import asyncHandler from "../middleware/asyncHandler.js";
import { getPolicyProjection } from "../services/policyRegistry.service.js";
import { listBusinesses, getBusiness, governanceOverview, privilegedAccounts, governanceAudit, securitySignals } from "../services/adminGovernance.service.js";

const router = express.Router();
const fail = (res, err) => res.status(err.statusCode || 500).json({ success: false, message: err.statusCode ? err.message : "The request could not be completed." });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.get("/businesses", allowRoles("admin", "superadmin"), asyncHandler(async (req, res) => {
  try { res.json({ success: true, ...(await listBusinesses(req.query)) }); } catch (e) { fail(res, e); }
}));
router.get("/businesses/:kind/:id", allowRoles("admin", "superadmin"), asyncHandler(async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).json({ success: false, message: "Business not found." });
  try { res.json({ success: true, business: await getBusiness(req.params.kind, req.params.id) }); } catch (e) { fail(res, e); }
}));
router.get("/governance/overview", allowRoles("superadmin"), asyncHandler(async (_req, res) => {
  try { res.json({ success: true, overview: await governanceOverview() }); } catch (e) { fail(res, e); }
}));
router.get("/governance/privileged-accounts", allowRoles("superadmin"), asyncHandler(async (_req, res) => {
  try { res.json({ success: true, items: await privilegedAccounts() }); } catch (e) { fail(res, e); }
}));
router.get("/governance/audit", allowRoles("superadmin"), asyncHandler(async (req, res) => {
  try { res.json({ success: true, ...(await governanceAudit(req.query)) }); } catch (e) { fail(res, e); }
}));
router.get("/governance/security-signals", allowRoles("superadmin"), asyncHandler(async (req, res) => {
  try { res.json({ success: true, signals: await securitySignals(req.query.days) }); } catch (e) { fail(res, e); }
}));

// Platform Policy Centre: read-only registry + honest enforcement status. Superadmin only; changes still go through each policy's own audited API.
router.get("/policies/enforcement-status", allowRoles("superadmin"), asyncHandler(async (_req, res) => {
  res.set("Cache-Control", "no-store");
  try { res.json({ success: true, ...(await getPolicyProjection()) }); } catch (e) { fail(res, e); }
}));

export default router;
