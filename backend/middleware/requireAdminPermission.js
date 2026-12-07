// Route guard for governance actions: authentication → registry permission → reason / evidence / confirmation. Backend-enforced; the UI is never trusted.
import { GOV_PERMISSIONS, hasAdminPermission, validateGovernanceInput } from "../config/adminPermissions.js";

export const requireAdminPermission = (key) => {
  if (!GOV_PERMISSIONS[key]) throw new Error(`requireAdminPermission: unknown governance permission "${key}"`); // fail at boot, not at request time
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ success: false, code: "AUTH_REQUIRED", message: "Unauthorized - login required" });
    if (!hasAdminPermission(req.user, key)) {
      return res.status(403).json({ success: false, code: "ADMIN_PERMISSION_DENIED", message: "You do not have permission to perform this action.", permission: key });
    }
    if (req.method !== "GET" && req.method !== "HEAD") {
      const invalid = validateGovernanceInput(key, req.body || {});
      if (invalid) return res.status(invalid.status).json({ success: false, code: invalid.code, message: invalid.message, permission: key });
    }
    req.govPermission = { key, ...GOV_PERMISSIONS[key] };
    next();
  };
};
export default requireAdminPermission;
