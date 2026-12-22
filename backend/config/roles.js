// ============================================================
//  KAYARD — Centralized Role Definitions & Permissions
//  Single source of truth. All middleware imports from here.
//  ============================================================

// ─── Role Hierarchy (ascending) ──────────────────────────────
// Each level inherits permissions from all levels below.
export const ROLE_HIERARCHY = [
  "user", // 0 — basic authenticated user
  "dealer", // 2 — registered dealer
  "ghost_checker", // 4 — can inspect/ghost-check vehicles
  "moderator", // 5 — content moderator
  "ad_manager", // 6 — manages ads & placements
  "marketing", // 7 — marketing team
  "escrow_officer", // 8 — manages escrow releases
  "technical_support", // 9 — support team
  "hr", // 10 — human resources
  "accounts", // 11 — finance & accounts
  "admin", // 12 — full admin access
  "superadmin", // 13 — system superadmin
];

// ─── Virtual Roles (not in User model, used at runtime) ─────
export const WEBHOIST = "webhoist"; // platform owner — bypasses ALL checks

// ─── Staff Roles (can access /admin/*) ──────────────────────
export const STAFF_ROLES = [
  "admin",
  "superadmin",
  "marketing",
  "technical_support",
  "hr",
  "accounts",
  "escrow_officer",
  "ad_manager",
  "moderator",
  "ghost_checker",
];

// ─── Seller Roles (can list cars for sale) ──────────────────
export const SELLER_ROLES = ["dealer", "user"];

// ─── Dealer Team Sub-Roles (inside a dealer org) ─────────────
export const TEAM_ROLES = {
  viewer: { canViewCars: true, canViewEarnings: false, canManageTeam: false, canApproveDeals: false },
  sales: { canViewCars: true, canViewEarnings: false, canManageTeam: false, canApproveDeals: false },
  finance_officer: { canViewCars: true, canViewEarnings: true, canManageTeam: false, canApproveDeals: false },
  manager: { canViewCars: true, canViewEarnings: true, canManageTeam: true, canApproveDeals: true },
};

// ─── Permission Constants ────────────────────────────────────
export const PERM = {
  MANAGE_CARS: "manage_cars",
  MANAGE_AUCTIONS: "manage_auctions",
  MANAGE_USERS: "manage_users",
  MANAGE_ESCROW: "manage_escrow",
  VIEW_ESCROW: "view_escrow",
  OPERATE_ESCROW: "operate_escrow",
  APPROVE_ESCROW_RELEASE: "approve_escrow_release",
  APPROVE_ESCROW_REFUND: "approve_escrow_refund",
  SETTLE_ESCROW_PAYOUT: "settle_escrow_payout",
  RECONCILE_ESCROW: "reconcile_escrow",
  CONFIGURE_ESCROW: "configure_escrow",
  VIEW_ESCROW_AUDIT: "view_escrow_audit",
  EMERGENCY_ESCROW_CONTROL: "emergency_escrow_control",
  MANAGE_ADS: "manage_ads",
  MANAGE_MODERATION: "manage_moderation",
  MANAGE_SUPPORT: "manage_support",
  // Support case access is deliberately split from MANAGE_SUPPORT and is evaluated WITHOUT the superadmin/owner
  // "all permissions" shortcut (see middleware/supportAccess.js): working a customer conversation needs SUPPORT_AGENT;
  // administrative oversight is read-only, requires a stated reason and is audited.
  SUPPORT_AGENT: "support_agent",
  SUPPORT_OVERSIGHT: "support_oversight",
  MANAGE_FINANCE: "manage_finance",
  MANAGE_STAFF: "manage_staff",
  VIEW_LOGS: "view_logs",
  // Narrow, assignable-only technical permission (OD-1). Held by NO role by default (Super Admin/owner implicit); granted per person.
  VIEW_SYSTEM_HEALTH: "view_system_health",
  VIEW_ANALYTICS: "view_analytics",
  MANAGE_INSPECTIONS: "manage_inspections",
  MANAGE_PLATFORM: "manage_platform",
  BYPASS_RATE_LIMIT: "bypass_rate_limit",
  // Explicit, per-account technical recovery authority (see config/maintenancePolicy.js). Never part of any role default; only a verified
  // System Owner can grant it, and it permits ONLY maintenance status + ending maintenance (never activating or scoping it).
  PLATFORM_RECOVERY: "platform_recovery",
  // Dealer application delegation (owner decision 2, 2026-12-18). Two SEPARATE, individually assigned permissions.
  // Held by NO role by default, including admin and superadmin; only the verified platform owner holds them implicitly.
  // review  = inspect applications and request corrections/more information.
  // approve = approve or reject applications. Does NOT imply review. Neither grants any control over an approved dealer's business.
  DEALER_APPLICATION_REVIEW: "dealer_application_review",
  DEALER_APPLICATION_APPROVE: "dealer_application_approve",
  // Personal-account auction grant (owner decision 2026-12-18): grant/revoke a personal account's right to run auctions.
  // Admins hold it only when the owner assigns it; superadmin and the owner hold it by default.
  PERSONAL_AUCTION_GRANT: "personal_auction_grant",
  PROVIDER_FEE_MANAGE: "provider_fee_manage",
  FULL_ACCESS: "full_access", // superadmin + webhoist only
};

/** Delegated-only permissions: never implied by a role, including superadmin. Only the owner (webhoist) holds them implicitly. */
export const DELEGATED_ONLY_PERMISSIONS = Object.freeze([PERM.DEALER_APPLICATION_REVIEW, PERM.DEALER_APPLICATION_APPROVE, PERM.PROVIDER_FEE_MANAGE]);

// ─── Role → Permissions Mapping ──────────────────────────────
export const ROLE_PERMISSIONS = {
  user: [],
  dealer: [PERM.MANAGE_CARS, PERM.MANAGE_AUCTIONS],
  ghost_checker: [PERM.MANAGE_INSPECTIONS, PERM.VIEW_ANALYTICS],
  moderator: [PERM.MANAGE_MODERATION, PERM.VIEW_LOGS],
  ad_manager: [PERM.MANAGE_ADS, PERM.VIEW_ANALYTICS],
  marketing: [PERM.VIEW_ANALYTICS, PERM.MANAGE_ADS],
  escrow_officer: [
    PERM.VIEW_ESCROW,
    PERM.OPERATE_ESCROW,
    PERM.VIEW_ESCROW_AUDIT,
    PERM.VIEW_LOGS,
  ],
  technical_support: [PERM.MANAGE_SUPPORT, PERM.SUPPORT_AGENT, PERM.VIEW_LOGS, PERM.MANAGE_USERS],
  hr: [PERM.MANAGE_STAFF, PERM.MANAGE_USERS],
  accounts: [
    PERM.MANAGE_FINANCE,
    PERM.VIEW_ANALYTICS,
    PERM.VIEW_LOGS,
    PERM.VIEW_ESCROW,
    PERM.SETTLE_ESCROW_PAYOUT,
    PERM.RECONCILE_ESCROW,
    PERM.VIEW_ESCROW_AUDIT,
  ],
  admin: [
    PERM.MANAGE_CARS,
    PERM.MANAGE_AUCTIONS,
    PERM.MANAGE_USERS,
    PERM.MANAGE_ESCROW,
    PERM.VIEW_ESCROW,
    PERM.OPERATE_ESCROW,
    PERM.APPROVE_ESCROW_RELEASE,
    PERM.APPROVE_ESCROW_REFUND,
    PERM.SETTLE_ESCROW_PAYOUT,
    PERM.RECONCILE_ESCROW,
    PERM.CONFIGURE_ESCROW,
    PERM.VIEW_ESCROW_AUDIT,
    PERM.EMERGENCY_ESCROW_CONTROL,
    PERM.MANAGE_ADS,
    PERM.MANAGE_MODERATION,
    PERM.MANAGE_SUPPORT,
    PERM.SUPPORT_OVERSIGHT,
    PERM.MANAGE_FINANCE,
    PERM.MANAGE_STAFF,
    PERM.VIEW_LOGS,
    PERM.VIEW_ANALYTICS,
    PERM.MANAGE_INSPECTIONS,
    PERM.MANAGE_PLATFORM,
    PERM.BYPASS_RATE_LIMIT,
  ],
  superadmin: Object.values(PERM).filter((p) => !DELEGATED_ONLY_PERMISSIONS.includes(p)),
};

// ─── Helpers ──────────────────────────────────────────────────

export const getRoleLevel = (role) => ROLE_HIERARCHY.indexOf(role);

export const hasPermission = (role, permission) => {
  if (role === WEBHOIST) return true;
  const perms = ROLE_PERMISSIONS[role] || [];
  return perms.includes(permission);
};

export const getPermissions = (role) => {
  if (role === WEBHOIST) return Object.values(PERM);
  return [...(ROLE_PERMISSIONS[role] || [])];
};

export const isStaff = (role) => STAFF_ROLES.includes(role);

/**
 * Canonical "is this authenticated principal in the allowed role list" check.
 *
 * `protect()` attaches the platform owner as { role: "superadmin",
 * effectiveRole: "webhoist" }. Controllers that compared
 * `effectiveRole || role` against a list such as ['admin','superadmin']
 * therefore denied the owner (effectiveRole "webhoist" is never listed) even
 * though every route-level guard lets the owner through. Use this helper for
 * in-controller role checks so route and controller policy cannot drift.
 */
export const isRoleAllowed = (user, roles = []) => {
  if (!user) return false;
  if (user.effectiveRole === WEBHOIST) return true;
  return roles.flat().includes(user.role);
};

/**
 * Who may edit/delete a listing they do not own. Uses the documented
 * permission model (MANAGE_CARS: "Approve, edit and remove car listings")
 * including per-user grants/revokes, instead of "any STAFF_ROLES member",
 * which let e.g. ghost_checker or marketing delete any listing.
 */
export const canManageAnyListing = (user) => {
  if (!user) return false;
  if (user.effectiveRole === WEBHOIST) return true;
  // Sellers also hold MANAGE_CARS, but only for their OWN listings (ownership is
  // checked separately by the caller). Cross-owner authority is staff-only.
  if (!STAFF_ROLES.includes(user.role)) return false;
  return userHasPermission(user, PERM.MANAGE_CARS);
};

export const isSeller = (role) => SELLER_ROLES.includes(role);

export const isAtLeast = (role, minRole) => {
  if (role === WEBHOIST) return true;
  return getRoleLevel(role) >= getRoleLevel(minRole);
};

// ============================================================
//  ASSIGNABLE PERMISSIONS (superadmin grants/revokes per user)
// ============================================================

// Permissions a superadmin may grant or revoke on an individual staff member.
// FULL_ACCESS is intentionally excluded — it is reserved for superadmin/webhoist.
export const ASSIGNABLE_PERMISSIONS = [
  PERM.MANAGE_CARS,
  PERM.MANAGE_AUCTIONS,
  PERM.MANAGE_USERS,
  PERM.MANAGE_ESCROW,
  PERM.VIEW_ESCROW,
  PERM.OPERATE_ESCROW,
  PERM.APPROVE_ESCROW_RELEASE,
  PERM.APPROVE_ESCROW_REFUND,
  PERM.SETTLE_ESCROW_PAYOUT,
  PERM.RECONCILE_ESCROW,
  PERM.CONFIGURE_ESCROW,
  PERM.VIEW_ESCROW_AUDIT,
  PERM.EMERGENCY_ESCROW_CONTROL,
  PERM.MANAGE_ADS,
  PERM.MANAGE_MODERATION,
  PERM.MANAGE_SUPPORT,
  PERM.SUPPORT_AGENT,
  PERM.SUPPORT_OVERSIGHT,
  PERM.MANAGE_FINANCE,
  PERM.MANAGE_STAFF,
  PERM.VIEW_LOGS,
  PERM.VIEW_SYSTEM_HEALTH,
  PERM.VIEW_ANALYTICS,
  PERM.MANAGE_INSPECTIONS,
  PERM.MANAGE_PLATFORM,
  PERM.BYPASS_RATE_LIMIT,
  PERM.PLATFORM_RECOVERY,
  PERM.DEALER_APPLICATION_REVIEW,
  PERM.DEALER_APPLICATION_APPROVE,
  PERM.PERSONAL_AUCTION_GRANT,
  PERM.PROVIDER_FEE_MANAGE,
];

// Human-readable labels + descriptions for the superadmin assignment UI.
export const PERM_LABELS = {
  [PERM.DEALER_APPLICATION_REVIEW]: { label: "Review dealer applications", desc: "Inspect submitted dealer applications and request corrections or more information. Cannot approve or reject.", group: "Dealer onboarding" },
  [PERM.DEALER_APPLICATION_APPROVE]: { label: "Approve or reject dealer applications", desc: "Record the one-time approval or rejection decision. Does not include inspection or any control over approved dealers.", group: "Dealer onboarding" },
  [PERM.PROVIDER_FEE_MANAGE]: { label: "Set provider platform fees", desc: "Set what the platform charges an inspection or garage business: per deal (percentage and/or flat fee) or per account. Reason required, audited, provider notified. Cannot operate the business.", group: "Marketplace" },
  [PERM.PERSONAL_AUCTION_GRANT]: { label: "Grant personal-account auctions", desc: "Switch auctions on or off for an individual personal account (reason required, audited). Does not skip the per-vehicle safety steps.", group: "Marketplace" },
  [PERM.MANAGE_CARS]: { label: "Manage Listings", desc: "Approve, edit and remove car listings", group: "Marketplace" },
  [PERM.MANAGE_AUCTIONS]: {
    label: "Manage Auctions",
    desc: "Start, end, extend auctions and bids",
    group: "Marketplace",
  },
  [PERM.MANAGE_MODERATION]: {
    label: "Moderation",
    desc: "Review flagged content, reviews and chats",
    group: "Marketplace",
  },
  [PERM.MANAGE_USERS]: { label: "Manage Users", desc: "View and manage customer & seller accounts", group: "Users" },
  [PERM.MANAGE_STAFF]: { label: "Manage Staff", desc: "Manage dealer applications & staff records", group: "Users" },
  [PERM.MANAGE_ESCROW]: { label: "Escrow Operations", desc: "Legacy escrow operations umbrella", group: "Finance" },
  [PERM.VIEW_ESCROW]: { label: "View Escrow", desc: "View escrow cases without money-moving authority", group: "Escrow" },
  [PERM.OPERATE_ESCROW]: { label: "Operate Escrow", desc: "Process operational escrow steps and funding verification", group: "Escrow" },
  [PERM.APPROVE_ESCROW_RELEASE]: { label: "Approve Release", desc: "Approve release of held escrow funds", group: "Escrow" },
  [PERM.APPROVE_ESCROW_REFUND]: { label: "Approve Refund", desc: "Approve escrow refunds; does not prove external cash settlement", group: "Escrow" },
  [PERM.SETTLE_ESCROW_PAYOUT]: { label: "Settle Payouts", desc: "Record confirmed seller payout/refund settlement references", group: "Escrow" },
  [PERM.RECONCILE_ESCROW]: { label: "Reconcile Escrow", desc: "Reconcile custody, ledger and provider settlement records", group: "Escrow" },
  [PERM.CONFIGURE_ESCROW]: { label: "Configure Escrow", desc: "Change custody accounts and escrow business rules", group: "Escrow" },
  [PERM.VIEW_ESCROW_AUDIT]: { label: "Escrow Audit", desc: "View escrow-specific operational and financial audit history", group: "Escrow" },
  [PERM.EMERGENCY_ESCROW_CONTROL]: { label: "Emergency Escrow Control", desc: "Perform exceptional escrow controls reserved for senior administrators", group: "Escrow" },
  [PERM.MANAGE_FINANCE]: { label: "Finance", desc: "Transactions, refunds and payouts", group: "Finance" },
  [PERM.MANAGE_ADS]: { label: "Ads & Promotions", desc: "Manage ad placements and campaigns", group: "Growth" },
  [PERM.VIEW_ANALYTICS]: { label: "View Analytics", desc: "Access reports and market data", group: "Growth" },
  [PERM.MANAGE_INSPECTIONS]: { label: "Inspections", desc: "Ghost-check vehicles & NTSA queue", group: "Operations" },
  [PERM.MANAGE_SUPPORT]: { label: "Support", desc: "Legacy support umbrella (does not open customer conversations)", group: "Operations" },
  [PERM.SUPPORT_AGENT]: { label: "Support Agent", desc: "Read and answer customer support conversations, including internal notes", group: "Operations" },
  [PERM.SUPPORT_OVERSIGHT]: { label: "Support Oversight", desc: "Read-only, audited, reason-required review of support cases (internal notes hidden)", group: "Operations" },
  [PERM.VIEW_LOGS]: { label: "View Security Logs", desc: "Read audit and security logs", group: "Operations" },
  [PERM.VIEW_SYSTEM_HEALTH]: { label: "View System Health", desc: "Read platform and service health status (technical staff; granted individually)", group: "Operations" },
  [PERM.MANAGE_PLATFORM]: { label: "Platform Settings", desc: "Edit platform-wide settings", group: "System" },
  [PERM.BYPASS_RATE_LIMIT]: { label: "Bypass Rate Limit", desc: "Exempt from API rate limiting", group: "System" },
  [PERM.PLATFORM_RECOVERY]: { label: "Platform Recovery", desc: "Sign in during maintenance and end it (status + recover only; cannot start or scope maintenance)", group: "System" },
};

/**
 * Role-eligibility boundary for permissions that must never reach non-eligible staff
 * through a per-user grant. A permission listed here is effective ONLY when the holder's
 * role is in the list (Super Admin / platform owner always qualify). Granting it to any
 * other role is rejected at assignment time AND ignored when effective permissions are
 * computed, so a stale grant, a role change or a direct database edit cannot widen access.
 * Final-closure Phase 1: system health is technical-only (Super Admin + technical_support).
 */
export const PERMISSION_ROLE_ELIGIBILITY = {
  [PERM.VIEW_SYSTEM_HEALTH]: ["superadmin", "technical_support"],
};

export const isPermissionEligibleForRole = (role, permission) => {
  const eligible = PERMISSION_ROLE_ELIGIBILITY[permission];
  if (!eligible) return true;
  return role === WEBHOIST || eligible.includes(role);
};

/**
 * Compute a user's EFFECTIVE permissions:
 *   role defaults ∪ grantedPermissions − revokedPermissions
 * Superadmin and webhoist always receive the full permission set.
 * Permissions with a role-eligibility boundary are dropped for non-eligible roles.
 */
export const getEffectivePermissions = (user) => {
  if (!user) return [];
  if (user.role === WEBHOIST || user.effectiveRole === WEBHOIST) return Object.values(PERM);
  if (user.role === "superadmin") return Object.values(PERM).filter((p) => !DELEGATED_ONLY_PERMISSIONS.includes(p));
  const base = new Set(ROLE_PERMISSIONS[user.role] || []);
  for (const p of user.grantedPermissions || []) base.add(p);
  for (const p of user.revokedPermissions || []) base.delete(p);
  return [...base].filter((p) => isPermissionEligibleForRole(user.role, p));
};

/**
 * Permission check that honours per-user grants/revokes.
 * Pass the full user object (must include role + granted/revoked arrays).
 */
export const userHasPermission = (user, permission) => {
  if (!user) return false;
  if (user.role === WEBHOIST || user.effectiveRole === WEBHOIST) return true;
  if (user.role === "superadmin") return !DELEGATED_ONLY_PERMISSIONS.includes(permission);
  return getEffectivePermissions(user).includes(permission);
};
