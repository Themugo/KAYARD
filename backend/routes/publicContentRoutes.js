import express from "express";
import asyncHandler from "../middleware/asyncHandler.js";
import { protect, adminOnly } from "../middleware/auth.js";
import { requirePermission, PERMISSIONS } from "../middleware/rbac.js";
import * as svc from "../services/publicContent.service.js";

import { uploadMemory, handleUploadError } from "../middleware/upload.js";
import { readPartnerLogo, storePartnerLogo } from "../services/partnerLogo.service.js";
const router = express.Router();
const send = (res, e) => {
  const status = e.status || 500;
  res.status(status).json({ success: false, code: e.code || "ERROR", message: status === 500 ? "Could not complete the request." : e.message, ...(e.errors ? { errors: e.errors } : {}) });
};
const wrap = (fn) => asyncHandler(async (req, res) => { try { await fn(req, res); } catch (e) { if (e.status) return send(res, e); throw e; } });

// PUBLIC: published copy only. 404 when nothing is published so the client uses its built-in default.
router.get("/:kind", wrap(async (req, res) => {
  const content = await svc.getPublished(req.params.kind);
  res.set("Cache-Control", req.params.kind === "partners" ? "no-store" : "public, max-age=60");
  if (content == null) return res.status(404).json({ success: false, code: "NOT_PUBLISHED", message: "No published content." });
  res.json({ success: true, data: content });
}));

const sendLogo = async (res, file) => {
  const logo = await readPartnerLogo(file);
  if (!logo) return res.status(404).end();
  res.set({"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Content-Type":logo.mime});
  res.send(logo.buffer);
};
router.get("/partners/logo/:file", wrap(async (req,res) => {
  const content = await svc.getPublished("partners");
  if (!content?.enabled || !content.partners.some(p=>p.logoUrl === "/api/public-content/partners/logo/" + req.params.file)) return res.status(404).end();
  await sendLogo(res,req.params.file);
}));
router.get("/admin/partners/logo/:file", protect, adminOnly, requirePermission(PERMISSIONS.MANAGE_SETTINGS), wrap(async(req,res)=>sendLogo(res,req.params.file)));
router.post("/admin/partners/logo", protect, adminOnly, requirePermission(PERMISSIONS.MANAGE_SETTINGS), uploadMemory.single("logo"), handleUploadError, wrap(async(req,res)=>res.json({success:true,data:await storePartnerLogo(req.file)})));
router.get("/admin/:kind", protect, adminOnly, requirePermission(PERMISSIONS.MANAGE_SETTINGS), wrap(async (req, res) => { res.set("Cache-Control", "no-store"); res.json({ success: true, data: await svc.getAdminView(req.params.kind) }); }));
router.put("/admin/:kind/draft", protect, adminOnly, requirePermission(PERMISSIONS.MANAGE_SETTINGS), wrap(async (req, res) => {
  res.json({ success: true, data: await svc.saveDraft(req.params.kind, req.body?.content, req.body?.expectedRevision, req.user) });
}));
router.post("/admin/:kind/publish", protect, adminOnly, requirePermission(PERMISSIONS.MANAGE_SETTINGS), wrap(async (req, res) => { res.json({ success: true, data: await svc.publish(req.params.kind, req.user, req.body?.expectedRevision) }); }));
router.post("/admin/:kind/unpublish", protect, adminOnly, requirePermission(PERMISSIONS.MANAGE_SETTINGS), wrap(async (req, res) => { res.json({ success: true, data: await svc.unpublish(req.params.kind, req.user) }); }));

export default router;
