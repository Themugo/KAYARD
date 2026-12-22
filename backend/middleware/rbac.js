import User from "../models/User.js";
import AuditLog from "../models/AuditLog.js";
import { PERM, ROLE_PERMISSIONS as CENTRAL_PERMISSIONS, WEBHOIST, getEffectivePermissions, DELEGATED_ONLY_PERMISSIONS } from "../config/roles.js";
import { isOwnerUser } from "../config/owners.js";

// Backward-compatible re-exports
export const PERMISSIONS = Object.freeze({
  MANAGE_USERS: PERM.MANAGE_USERS,
  MANAGE_CARS: PERM.MANAGE_CARS,
  MANAGE_AUCTIONS: PERM.MANAGE_AUCTIONS,
  MANAGE_BIDS: PERM.MANAGE_AUCTIONS,
  PERSONAL_AUCTION_GRANT: PERM.PERSONAL_AUCTION_GRANT,
  PROVIDER_FEE_MANAGE: PERM.PROVIDER_FEE_MANAGE,
  MANAGE_ESCROWS: PERM.MANAGE_ESCROW,
  VIEW_ESCROW: PERM.VIEW_ESCROW,
  OPERATE_ESCROW: PERM.OPERATE_ESCROW,
  APPROVE_ESCROW_RELEASE: PERM.APPROVE_ESCROW_RELEASE,
  APPROVE_ESCROW_REFUND: PERM.APPROVE_ESCROW_REFUND,
  SETTLE_ESCROW_PAYOUT: PERM.SETTLE_ESCROW_PAYOUT,
  RECONCILE_ESCROW: PERM.RECONCILE_ESCROW,
  CONFIGURE_ESCROW: PERM.CONFIGURE_ESCROW,
  VIEW_ESCROW_AUDIT: PERM.VIEW_ESCROW_AUDIT,
  EMERGENCY_ESCROW_CONTROL: PERM.EMERGENCY_ESCROW_CONTROL,
  MANAGE_PAYMENTS: PERM.MANAGE_FINANCE,
  MANAGE_REVIEWS: PERM.MANAGE_MODERATION,
  MANAGE_ADS: PERM.MANAGE_ADS,
  MANAGE_SETTINGS: PERM.MANAGE_PLATFORM,
  VIEW_ANALYTICS: PERM.VIEW_ANALYTICS,
  ISSUE_REFUND: PERM.MANAGE_FINANCE,
  KILL_SWITCH: PERM.MANAGE_PLATFORM,
  VERIFY_DEALER: PERM.MANAGE_USERS,
  MANAGE_DEALERS: PERM.MANAGE_STAFF,
  VIEW_AUDIT_LOG: PERM.VIEW_LOGS,
  ESCROW_OPERATIONS: PERM.MANAGE_ESCROW,
  MODERATE_CONTENT: PERM.MANAGE_MODERATION,
  GHOST_CHECK: PERM.MANAGE_INSPECTIONS,
  // STAGE 5F.5 (D-6): the admin path-layer guard referenced these four names but they were never exported, so the
  // lookup yielded `undefined` and the guard silently let every staff role through for the audit-log, support/chat,
  // inspection and staff path families.
  MANAGE_STAFF: PERM.MANAGE_STAFF,
  MANAGE_INSPECTIONS: PERM.MANAGE_INSPECTIONS,
  MANAGE_SUPPORT: PERM.MANAGE_SUPPORT,
  VIEW_LOGS: PERM.VIEW_LOGS,
  VIEW_SYSTEM_HEALTH: PERM.VIEW_SYSTEM_HEALTH,
  MANAGE_MODERATION: PERM.MANAGE_MODERATION,
});

// Merge centralized permissions into rbac's expected format,
// keeping backward compatibility for code that reads ROLE_PERMISSIONS directly.
const ROLE_PERMISSIONS = { ...CENTRAL_PERMISSIONS, guest: [] };

export function getEffectiveRole(user) {
  if (isWebhoist(user)) return "webhoist";
  return user?.role || "guest";
}

/**
 * Identifies the platform owner (Webhoist).
 * The owner has full system access regardless of the role field.
 * The owner is identified by an email match against process.env.WEBHOIST_EMAIL.
 *
 * @param {{email?: string} | null | undefined} user
 * @returns {boolean}
 */
export function isWebhoist(user) {
  return isOwnerUser(user);
}

export function hasPermission(user, permission) {
  if (isWebhoist(user)) return true;
  if (user?.role === "superadmin" && !DELEGATED_ONLY_PERMISSIONS.includes(permission)) return true;
  // Effective = role defaults ∪ granted − revoked (per-user assignments)
  return getEffectivePermissions(user).includes(permission);
}

export function getPermissions(user) {
  if (isWebhoist(user)) return Object.values(PERM);
  return getEffectivePermissions(user);
}

export function requirePermission(...permissions) {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ success: false, message: "Unauthorized" });
      }

      // Superadmin passes every gate EXCEPT delegated-only permissions, which only the owner holds implicitly and
      // everyone else (superadmin included) must have assigned individually.
      if (req.user.role === "superadmin" && !permissions.some((p) => DELEGATED_ONLY_PERMISSIONS.includes(p))) {
        return next();
      }

      for (const perm of permissions) {
        if (!hasPermission(req.user, perm)) {
          // The denial is the security decision; recording it is secondary. An audit
          // persistence failure must not turn the expected 403 into a 500.
          try {
            await AuditLog.create({
              action: "access_denied",
              userId: req.user.id,
              metadata: {
                permission: perm,
                path: req.originalUrl,
                method: req.method,
                role: req.user.role,
              },
            });
          } catch (auditErr) {
            console.error("RBAC access_denied audit write failed:", auditErr?.message || auditErr);
          }

          return res.status(403).json({
            success: false,
            message: `Missing permission: ${perm}`,
            requiredRole: Object.entries(ROLE_PERMISSIONS)
              .filter(([, perms]) => perms.includes(perm))
              .map(([role]) => role)
              .filter((r) => r !== "superadmin"),
          });
        }
      }

      req.user.effectiveRole = getEffectiveRole(req.user);
      next();
    } catch (err) {
      console.error("RBAC ERROR:", err);
      res.status(500).json({ success: false, message: "Authorization failed" });
    }
  };
}

/**
 * Phase 16: ANY-of permission gate (requirePermission is ALL-of). Used where two existing business roles legitimately share a
 * capability (for example platform administration OR customer support). Superadmin and the verified owner pass; every denial is audited.
 */
export function requireAnyPermission(...permissions) {
  return async (req, res, next) => {
    try {
      if (!req.user) return res.status(401).json({ success: false, message: "Unauthorized" });
      if (req.user.role === "superadmin" || permissions.some((perm) => hasPermission(req.user, perm))) {
        req.user.effectiveRole = getEffectiveRole(req.user);
        return next();
      }
      try {
        await AuditLog.create({ action: "access_denied", userId: req.user.id, metadata: { permission: permissions.join("|"), path: req.originalUrl, method: req.method, role: req.user.role } });
      } catch (auditErr) {
        console.error("RBAC access_denied audit write failed:", auditErr?.message || auditErr);
      }
      return res.status(403).json({ success: false, message: `Missing permission: ${permissions.join(" or ")}` });
    } catch (err) {
      console.error("RBAC ERROR:", err);
      return res.status(500).json({ success: false, message: "Authorization failed" });
    }
  };
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    if (req.user.role === "superadmin" || isWebhoist(req.user)) {
      return next();
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Access denied. Required roles: ${roles.join(", ")}`,
        yourRole: req.user.role,
      });
    }

    req.user.effectiveRole = req.user.role;
    next();
  };
}

export function requireAtLeast(minRole) {
  const hierarchy = [
    "user",
    "dealer",
    "ghost_checker",
    "moderator",
    "ad_manager",
    "marketing",
    "escrow_officer",
    "technical_support",
    "hr",
    "accounts",
    "admin",
    "superadmin",
  ];
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    if (req.user.role === "superadmin" || isWebhoist(req.user)) {
      return next();
    }

    const userLevel = hierarchy.indexOf(req.user.role);
    const minLevel = hierarchy.indexOf(minRole);

    if (userLevel === -1 || userLevel < minLevel) {
      return res.status(403).json({
        success: false,
        message: `Insufficient role level. Minimum required: ${minRole}`,
        yourRole: req.user.role,
      });
    }

    req.user.effectiveRole = req.user.role;
    next();
  };
}
