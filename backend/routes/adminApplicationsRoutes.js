// CORE PLATFORM: GET-only unified registration-application workspace. Mounted under the admin router, which already applies
// protect + adminOnly + auto-audit. Decisions are NOT made here: they go through the existing verification / governance endpoints.
import express from "express";
import { allowRoles } from "../middleware/auth.js";
import asyncHandler from "../middleware/asyncHandler.js";
import { getOnboardingPolicy } from "../services/onboardingPolicy.service.js";
import { listApplications, getApplication } from "../services/adminApplications.service.js";

const router = express.Router();
router.use(allowRoles("admin", "superadmin"));

const fail = (res, err) => res.status(err.statusCode || 500).json({ success: false, message: err.statusCode ? err.message : "Failed to load applications" });

router.get("/", asyncHandler(async (req, res) => {
  try {
    const policy = await getOnboardingPolicy();
    const { kind, status, source, q, page, limit } = req.query;
    res.json({ success: true, ...(await listApplications({ caller: req.user, policy, kind, status, source, q, page, limit })) });
  } catch (err) { fail(res, err); }
}));

router.get("/:kind/:id", asyncHandler(async (req, res) => {
  try {
    const policy = await getOnboardingPolicy();
    res.json({ success: true, application: await getApplication({ caller: req.user, policy, kind: req.params.kind, id: req.params.id }) });
  } catch (err) { fail(res, err); }
}));

export default router;
