// ─────────────────────────────────────────────────────────────────────────
// Admin Account Governance — CENTRAL permission registry (E1).
// One entry per governance action. Backend routes authorise through requireAdminPermission(key); the frontend may only HIDE controls.
// Rules (owner decisions of 2026-12-07):
//   • Every lifecycle action has its OWN permission — there is no shared "manage users".
//   • Individual grants (users.granted_permissions) are NOT honoured for governance keys; revocations ARE (a revoked key always denies).
//     Per-user exceptions must not become a back door to lifecycle powers.
//   • `second approver` actions are never executable by a single actor; the approval flow itself arrives in E5 (ban lift: E2/E5).
//   • Platform owner (effectiveRole === "webhoist") passes every check except where `ownerOnly` already restricts to the owner.
// This module is pure (no I/O) so it can be unit-tested exhaustively.
// ─────────────────────────────────────────────────────────────────────────

export const OWNER_ROLE = "webhoist";
const ADMINS = Object.freeze(["admin", "superadmin"]);
const SUPER = Object.freeze(["superadmin"]);
const OWNER = Object.freeze([]); // only the platform owner

const def = (label, roles, extra = {}) => Object.freeze({ label, roles, requiresReason: false, requiresConfirmation: false, secondApprover: false, reauth: false, dealerWorkflowOnly: false, ...extra });

export const GOV_PERMISSIONS = Object.freeze({
  // read
  "users.view": def("View accounts", ADMINS),
  "account.history.view": def("View account governance history", ADMINS),
  // registration lifecycle
  "registration.approve": def("Approve application", ADMINS, { dealerNote: "Dealer approval additionally requires complete verification (enforced by the dealer approval service)" }),
  "registration.reject": def("Reject application", ADMINS, { requiresReason: true }),
  "registration.request_correction": def("Request correction", ADMINS, { requiresReason: true }),
  "registration.reset": def("Reset registration for reapplication", ADMINS, { requiresReason: true, requiresConfirmation: true }),
  // access lifecycle
  "account.suspend": def("Suspend account", ADMINS, { requiresReason: true, requiresConfirmation: true, dealerWorkflowOnly: true }),
  "account.unsuspend": def("Unsuspend account", ADMINS, { requiresReason: true, requiresConfirmation: true, dealerWorkflowOnly: true }),
  "account.ban": def("Ban account", ADMINS, { requiresReason: true, requiresConfirmation: true, dealerWorkflowOnly: true, requiresEvidence: true }),
  "account.ban_lift": def("Lift ban", SUPER, { requiresReason: true, requiresConfirmation: true, secondApprover: true }),
  "account.deactivate": def("Deactivate account", SUPER, { requiresReason: true, requiresConfirmation: true }),
  "account.reactivate": def("Reactivate account", SUPER, { requiresReason: true, requiresConfirmation: true }),
  "account.unlock": def("Unlock login lockout", ADMINS, { requiresReason: true, reauth: false, note: "Never bypasses authentication or MFA" }),
  // deletion lifecycle
  "account.deletion.request": def("Request account deletion", ADMINS, { requiresReason: true }),
  "account.anonymise": def("Anonymise account", SUPER, { requiresReason: true, requiresConfirmation: true }),
  "account.delete_permanent": def("Permanently delete account", SUPER, { requiresReason: true, requiresConfirmation: true, secondConfirmation: true }),
  // policy and privileged access
  "policy.manage": def("Publish registration & onboarding policy", OWNER, { requiresReason: true, requiresConfirmation: true }),
  "permissions.grant": def("Grant permissions", SUPER, { requiresReason: true }),
  "permissions.revoke": def("Revoke permissions", SUPER, { requiresReason: true }),
  "privileged.grant": def("Request privileged role grant", SUPER, { requiresReason: true, requiresConfirmation: true, secondApprover: true, reauth: true }),
  "privileged.approve": def("Approve privileged role grant", SUPER, { requiresReason: true, reauth: true }),
  "privileged.break_glass": def("Break-glass privileged access", SUPER, { requiresReason: true, requiresConfirmation: true, reauth: true, retrospectiveReview: true }),
});

export const GOV_PERMISSION_KEYS = Object.freeze(Object.keys(GOV_PERMISSIONS));
export const MIN_REASON_LENGTH = 10;

export const isOwnerRole = (user) => user?.effectiveRole === OWNER_ROLE;

/** Pure decision. Never reads grants (see header); honours revocations; denies unknown keys. */
export function hasAdminPermission(user, key) {
  const entry = GOV_PERMISSIONS[key];
  if (!entry || !user) return false;
  if (user.isBanned === true || user.deactivatedAt) return false;
  if (user.accessState && user.accessState !== "active") return false;
  if (Array.isArray(user.revokedPermissions) && user.revokedPermissions.includes(key)) return false;
  if (isOwnerRole(user)) return true;
  return entry.roles.includes(user.role);
}

/** Structured reason/evidence validation shared by every governance route. Returns an error object or null. */
export function validateGovernanceInput(key, body = {}) {
  const entry = GOV_PERMISSIONS[key];
  if (!entry) return { status: 500, code: "UNKNOWN_GOVERNANCE_PERMISSION", message: "Unknown governance action." };
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (entry.requiresReason && reason.length < MIN_REASON_LENGTH) return { status: 400, code: "REASON_REQUIRED", message: `A reason of at least ${MIN_REASON_LENGTH} characters is required.` };
  if (entry.requiresEvidence && !(typeof body.evidenceRef === "string" && body.evidenceRef.trim().length >= 3)) return { status: 400, code: "EVIDENCE_REQUIRED", message: "An evidence reference is required." };
  if (entry.requiresConfirmation && body.confirm !== true) return { status: 400, code: "CONFIRMATION_REQUIRED", message: "Explicit confirmation is required (confirm: true)." };
  if (entry.secondConfirmation && body.confirmPermanent !== true) return { status: 400, code: "SECOND_CONFIRMATION_REQUIRED", message: "A second explicit confirmation is required (confirmPermanent: true)." };
  return null;
}
