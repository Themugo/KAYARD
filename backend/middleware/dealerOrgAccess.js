import { getSupabase } from "../utils/supabase.js";
import { isDealerApprovedForOperations } from "../services/dealerApprovalGate.service.js";
import { isOwnerUser } from "../config/owners.js";
import { activeDutyPermissions } from "../services/dealerTemporaryDuties.service.js";

const OWNER_ROLE = "dealer";
const STAFF_BYPASS = new Set(["admin", "superadmin"]);

export const DEALER_TEAM_PERMISSIONS = Object.freeze([
  "canListCars", "canEditCars", "canDeleteCars", "canViewEarnings",
  "canManageTeam", "canApproveDeals", "canChatBuyers", "canEditSettings", "canManageAuctions",
]);

export async function resolveDealerOrg(req) {
  if (!req.user) return null;
  if (isOwnerUser(req.user) || STAFF_BYPASS.has(req.user.role)) {
    return { dealerId: req.user.id, isOwner: false, role: req.user.role, permissions: DEALER_TEAM_PERMISSIONS };
  }
  if (req.user.role === OWNER_ROLE) {
    return { dealerId: req.user.id, isOwner: true, role: "dealer", permissions: DEALER_TEAM_PERMISSIONS };
  }

  const sb = getSupabase();
  const { data, error } = await sb
    .from("dealer_teams")
    .select("id,dealer,member,role,permissions,status")
    .eq("member", req.user.id)
    .eq("status", "active")
    .limit(50);
  if (error) throw error;
  const rows = data || [];
  // The browser may NAME the dealership it is working in (X-Dealer-Org), but the name is only ever matched against this user's own ACTIVE
  // memberships read from the database on this request. It can never add access: a name that is not one of them is refused, never ignored.
  const requested = String(req.headers?.["x-dealer-org"] || "").trim().toLowerCase();
  let membership;
  if (requested) {
    membership = rows.find((m) => String(m.dealer).toLowerCase() === requested);
    if (!membership) return null;
  } else {
    // Phase 14.7: one user may hold active memberships in several dealerships. Without a selection, picking the first row would silently
    // authorize against an arbitrary organization, so ambiguous membership FAILS CLOSED until the caller selects one.
    if (new Set(rows.map((m) => String(m.dealer))).size > 1) return { ambiguous: true, choices: rows.map((m) => String(m.dealer)) };
    membership = rows[0];
  }
  if (!membership) return null;

  // Effective permissions = the role's permissions plus any duty currently lent to this membership (never persisted into the role).
  const base = membership.permissions || {};
  const lent = await activeDutyPermissions(membership.id);
  const permissions = lent.length ? { ...base, ...Object.fromEntries(lent.map((k) => [k, true])) } : base;
  return {
    dealerId: membership.dealer,
    membershipId: membership.id,
    isOwner: false,
    role: membership.role,
    permissions,
    ...(lent.length ? { temporaryPermissions: lent } : {}),
  };
}

export function dealerOrgAccess(requiredPermission) {
  return async (req, res, next) => {
    try {
      const org = await resolveDealerOrg(req);
      if (org?.ambiguous) return res.status(403).json({ success: false, code: "DEALER_ORG_AMBIGUOUS", message: "Your account is an active member of more than one dealership. Select your dealership using X-Dealer-Org before continuing." });
      if (!org) return res.status(403).json({ success: false, code: "DEALER_ORG_ACCESS_REQUIRED", message: "Active dealer organization access required" });
      if (requiredPermission && org.permissions?.[requiredPermission] !== true && !org.isOwner && !STAFF_BYPASS.has(req.user.role) && !isOwnerUser(req.user)) {
        return res.status(403).json({ success: false, code: "DEALER_PERMISSION_REQUIRED", message: `Missing dealer permission: ${requiredPermission}`, requiredPermission });
      }
      req.dealerOrg = org;
      req.dealerId = org.dealerId;
      next();
    } catch (err) {
      console.error("DEALER ORG ACCESS ERROR:", err);
      res.status(500).json({ success: false, message: "Dealer organization authorization failed" });
    }
  };
}

// Team administration is only for dealerships KAYARD has APPROVED and that are not restricted. Evaluated from the database on every call
// (never from a client flag). Platform admins acting on a team keep their own access. Reading the roster stays available to a pending dealer.
const DEALER_BLOCK_STATES = new Set(["suspended", "banned", "deactivated", "deleted", "anonymised"]);
export async function requireApprovedDealer(req, res, next) {
  try {
    if (STAFF_BYPASS.has(req.user?.role) || isOwnerUser(req.user)) return next();
    const dealerId = req.dealerId || req.user?.id;
    const sb = getSupabase();
    const [{ data, error }, { data: profileRows, error: profileError }, { data: verificationRows, error: verificationError }] = await Promise.all([
      sb.from("users").select("id,status,role,access_state,is_banned,deactivated_at,deleted_at").eq("id", dealerId).limit(1),
      sb.from("dealers").select("approved,is_suspended").eq("user", dealerId).limit(1),
      sb.from("dealer_verifications").select("verification_status").eq("user", dealerId).limit(1),
    ]);
    if (error) throw error;
    if (profileError) throw profileError;
    if (verificationError) throw verificationError;
    const dealer = (data || [])[0];
    const dealerProfile = (profileRows || [])[0];
    const verification = (verificationRows || [])[0] || null;
    if (!dealer || !dealerProfile) return res.status(403).json({ success: false, code: "DEALER_NOT_ELIGIBLE", message: "This dealership account could not be verified." });
    const approvedForOperations = isDealerApprovedForOperations({
      user: dealer,
      verification,
      dealer: { approved: dealerProfile.approved === true, is_suspended: dealerProfile.is_suspended === true },
    });
    if (!approvedForOperations) {
      const why = dealer.status === "pending" ? "Your dealership has not been approved yet. Team management opens once KAYARD.KE approves it."
        : DEALER_BLOCK_STATES.has(dealer.status) || String(dealer.access_state || "active").toLowerCase() !== "active" || dealer.is_banned === true || dealer.deactivated_at || dealer.deleted_at || dealerProfile.is_suspended === true ? "This dealership is restricted, so its team cannot be managed." : "This dealership is not approved to manage a team.";
      return res.status(403).json({ success: false, code: "DEALER_NOT_APPROVED", dealerStatus: dealer.status, message: why });
    }
    next();
  } catch (err) {
    console.error("DEALER APPROVAL CHECK ERROR:", err?.message);
    res.status(500).json({ success: false, message: "Dealer eligibility check failed" });
  }
}
