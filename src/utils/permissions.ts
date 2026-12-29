// ============================================================
//  KAYARD — Frontend Permission Mirror
//  Mirrors backend/config/roles.js so the UI can compute the
//  same effective permissions the API enforces. The backend
//  remains the source of truth; this only controls what the UI
//  shows/hides. Never rely on it for security.
// ============================================================

export const PERM = {
  MANAGE_CARS:        "manage_cars",
  MANAGE_AUCTIONS:    "manage_auctions",
  MANAGE_USERS:       "manage_users",
  MANAGE_ESCROW:      "manage_escrow",
  VIEW_ESCROW:        "view_escrow",
  OPERATE_ESCROW:     "operate_escrow",
  APPROVE_ESCROW_RELEASE: "approve_escrow_release",
  APPROVE_ESCROW_REFUND: "approve_escrow_refund",
  SETTLE_ESCROW_PAYOUT: "settle_escrow_payout",
  RECONCILE_ESCROW:   "reconcile_escrow",
  CONFIGURE_ESCROW:   "configure_escrow",
  VIEW_ESCROW_AUDIT:  "view_escrow_audit",
  EMERGENCY_ESCROW_CONTROL: "emergency_escrow_control",
  MANAGE_ADS:         "manage_ads",
  MANAGE_MODERATION:  "manage_moderation",
  MANAGE_SUPPORT:     "manage_support",
  SUPPORT_AGENT:      "support_agent",
  SUPPORT_OVERSIGHT:  "support_oversight",
  MANAGE_FINANCE:     "manage_finance",
  MANAGE_STAFF:       "manage_staff",
  VIEW_LOGS:          "view_logs",
  VIEW_SYSTEM_HEALTH: "view_system_health", // OD-1: held by no role by default; Super Admin implicit; granted individually
  VIEW_ANALYTICS:     "view_analytics",
  MANAGE_INSPECTIONS: "manage_inspections",
  MANAGE_PLATFORM:    "manage_platform",
  BYPASS_RATE_LIMIT:  "bypass_rate_limit",
  PLATFORM_RECOVERY:  "platform_recovery",
  PERSONAL_AUCTION_GRANT:     "personal_auction_grant",
  PROVIDER_FEE_MANAGE:        "provider_fee_manage",
  DEALER_APPLICATION_REVIEW:  "dealer_application_review",
  DEALER_APPLICATION_APPROVE: "dealer_application_approve",
  FULL_ACCESS:        "full_access",
} as const;

export type Permission = typeof PERM[keyof typeof PERM];

export const ROLE_PERMISSIONS: Record<string, Permission[]> = {
  user:               [],
  dealer:             [PERM.MANAGE_CARS, PERM.MANAGE_AUCTIONS],
  ghost_checker:      [PERM.MANAGE_INSPECTIONS, PERM.VIEW_ANALYTICS],
  moderator:          [PERM.MANAGE_MODERATION, PERM.VIEW_LOGS],
  ad_manager:         [PERM.MANAGE_ADS, PERM.VIEW_ANALYTICS],
  marketing:          [PERM.VIEW_ANALYTICS, PERM.MANAGE_ADS],
  escrow_officer:     [PERM.VIEW_ESCROW, PERM.OPERATE_ESCROW, PERM.VIEW_ESCROW_AUDIT, PERM.VIEW_LOGS],
  technical_support:  [PERM.MANAGE_SUPPORT, PERM.SUPPORT_AGENT, PERM.VIEW_LOGS, PERM.MANAGE_USERS],
  hr:                 [PERM.MANAGE_STAFF, PERM.MANAGE_USERS],
  // STAGE 5F.5 (D-16): mirrors backend/config/roles.js — accounts also holds the escrow finance permissions (view, settle payout,
  // reconcile, audit view). The mirror had drifted and hid the Escrows entry from the accounts role.
  accounts:           [PERM.MANAGE_FINANCE, PERM.VIEW_ANALYTICS, PERM.VIEW_LOGS, PERM.VIEW_ESCROW,
                       PERM.SETTLE_ESCROW_PAYOUT, PERM.RECONCILE_ESCROW, PERM.VIEW_ESCROW_AUDIT],
  admin:              [PERM.MANAGE_CARS, PERM.MANAGE_AUCTIONS, PERM.MANAGE_USERS,
                       PERM.MANAGE_ESCROW, PERM.VIEW_ESCROW, PERM.OPERATE_ESCROW,
                       PERM.APPROVE_ESCROW_RELEASE, PERM.APPROVE_ESCROW_REFUND,
                       PERM.SETTLE_ESCROW_PAYOUT, PERM.RECONCILE_ESCROW, PERM.CONFIGURE_ESCROW,
                       PERM.VIEW_ESCROW_AUDIT, PERM.EMERGENCY_ESCROW_CONTROL, PERM.MANAGE_ADS, PERM.MANAGE_MODERATION,
                       PERM.MANAGE_SUPPORT, PERM.SUPPORT_OVERSIGHT, PERM.MANAGE_FINANCE, PERM.MANAGE_STAFF,
                       PERM.VIEW_LOGS, PERM.VIEW_ANALYTICS, PERM.MANAGE_INSPECTIONS,
                       PERM.MANAGE_PLATFORM, PERM.BYPASS_RATE_LIMIT],
  superadmin:         Object.values(PERM).filter((p) => p !== PERM.DEALER_APPLICATION_REVIEW && p !== PERM.DEALER_APPLICATION_APPROVE && p !== PERM.PROVIDER_FEE_MANAGE),
};

export const ASSIGNABLE_PERMISSIONS: Permission[] = [
  PERM.MANAGE_CARS, PERM.MANAGE_AUCTIONS, PERM.MANAGE_USERS, PERM.MANAGE_ESCROW,
  PERM.VIEW_ESCROW, PERM.OPERATE_ESCROW, PERM.APPROVE_ESCROW_RELEASE, PERM.APPROVE_ESCROW_REFUND,
  PERM.SETTLE_ESCROW_PAYOUT, PERM.RECONCILE_ESCROW, PERM.CONFIGURE_ESCROW, PERM.VIEW_ESCROW_AUDIT,
  PERM.EMERGENCY_ESCROW_CONTROL,
  PERM.MANAGE_ADS, PERM.MANAGE_MODERATION, PERM.MANAGE_SUPPORT, PERM.SUPPORT_AGENT, PERM.SUPPORT_OVERSIGHT, PERM.MANAGE_FINANCE,
  PERM.MANAGE_STAFF, PERM.VIEW_LOGS, PERM.VIEW_SYSTEM_HEALTH, PERM.VIEW_ANALYTICS, PERM.MANAGE_INSPECTIONS,
  PERM.MANAGE_PLATFORM, PERM.BYPASS_RATE_LIMIT, PERM.PLATFORM_RECOVERY,
  PERM.DEALER_APPLICATION_REVIEW, PERM.DEALER_APPLICATION_APPROVE, PERM.PERSONAL_AUCTION_GRANT, PERM.PROVIDER_FEE_MANAGE,
];

export interface PermLabel {
  label: string;
  desc: string;
  group: string;
}

export const PERM_LABELS: Record<Permission, PermLabel> = {
  [PERM.MANAGE_CARS]:        { label: "Manage Listings",    desc: "Approve, edit and remove car listings",     group: "Marketplace" },
  [PERM.MANAGE_AUCTIONS]:    { label: "Manage Auctions",    desc: "Start, end, extend auctions and bids",      group: "Marketplace" },
  [PERM.MANAGE_MODERATION]:  { label: "Moderation",         desc: "Review flagged content, reviews and chats", group: "Marketplace" },
  [PERM.MANAGE_USERS]:       { label: "Manage Users",       desc: "View and manage customer & seller accounts",group: "Users" },
  [PERM.MANAGE_STAFF]:       { label: "Manage Staff",       desc: "Manage dealer applications & staff records", group: "Users" },
[PERM.MANAGE_ESCROW]:      { label: "Escrow Operations",  desc: "Legacy escrow operations umbrella",             group: "Finance" },
  [PERM.VIEW_ESCROW]:        { label: "View Escrow", desc: "View escrow cases without money-moving authority", group: "Escrow" },
  [PERM.OPERATE_ESCROW]:     { label: "Operate Escrow", desc: "Process operational escrow steps", group: "Escrow" },
  [PERM.APPROVE_ESCROW_RELEASE]: { label: "Approve Release", desc: "Approve release of held funds", group: "Escrow" },
  [PERM.APPROVE_ESCROW_REFUND]: { label: "Approve Refund", desc: "Approve refund initiation", group: "Escrow" },
  [PERM.SETTLE_ESCROW_PAYOUT]: { label: "Settle Payouts", desc: "Record confirmed payout/refund settlement", group: "Escrow" },
  [PERM.RECONCILE_ESCROW]:   { label: "Reconcile Escrow", desc: "Reconcile custody, ledger and provider records", group: "Escrow" },
  [PERM.CONFIGURE_ESCROW]:   { label: "Configure Escrow", desc: "Manage custody accounts and escrow rules", group: "Escrow" },
  [PERM.VIEW_ESCROW_AUDIT]:  { label: "Escrow Audit", desc: "View escrow operational and financial audit history", group: "Escrow" },
  [PERM.EMERGENCY_ESCROW_CONTROL]: { label: "Emergency Escrow Control", desc: "Exceptional escrow controls reserved for senior administrators", group: "Escrow" },
  [PERM.MANAGE_FINANCE]:     { label: "Finance",            desc: "Transactions, refunds and payouts",         group: "Finance" },
  [PERM.MANAGE_ADS]:         { label: "Ads & Promotions",   desc: "Manage ad placements and campaigns",        group: "Growth" },
  [PERM.VIEW_ANALYTICS]:     { label: "View Analytics",     desc: "Access reports and market data",            group: "Growth" },
  [PERM.MANAGE_INSPECTIONS]: { label: "Inspections",        desc: "Ghost-check vehicles & NTSA queue",         group: "Operations" },
  [PERM.MANAGE_SUPPORT]:     { label: "Support",            desc: "Legacy support umbrella (does not open customer conversations)", group: "Operations" },
  [PERM.SUPPORT_AGENT]:      { label: "Support Agent",      desc: "Read and answer customer support conversations, including internal notes", group: "Operations" },
  [PERM.SUPPORT_OVERSIGHT]:  { label: "Support Oversight",  desc: "Read-only, audited, reason-required review of support cases (internal notes hidden)", group: "Operations" },
  [PERM.VIEW_LOGS]:          { label: "View Security Logs", desc: "Read audit and security logs",              group: "Operations" },
  [PERM.VIEW_SYSTEM_HEALTH]: { label: "View System Health", desc: "Read platform and service health status (technical staff; granted individually)", group: "Operations" },
  [PERM.MANAGE_PLATFORM]:    { label: "Platform Settings",  desc: "Edit platform-wide settings",               group: "System" },
  [PERM.BYPASS_RATE_LIMIT]:  { label: "Bypass Rate Limit",  desc: "Exempt from API rate limiting",             group: "System" },
  [PERM.PROVIDER_FEE_MANAGE]: { label: "Set provider platform fees", desc: "Set what the platform charges an inspection or garage business: per deal (percentage and/or flat fee) or per account. Reason required, audited, provider notified. Cannot operate the business.", group: "Marketplace" },
  [PERM.PERSONAL_AUCTION_GRANT]: { label: "Grant personal-account auctions", desc: "Switch auctions on or off for an individual personal account (reason required, audited). Does not skip the per-vehicle safety steps.", group: "Marketplace" },
  [PERM.DEALER_APPLICATION_REVIEW]: { label: "Review dealer applications", desc: "Inspect submitted dealer applications and request corrections or more information. Cannot approve or reject.", group: "Dealer onboarding" },
  [PERM.DEALER_APPLICATION_APPROVE]: { label: "Approve or reject dealer applications", desc: "Record the one-time approval or rejection decision. Does not include inspection or any control over approved dealers.", group: "Dealer onboarding" },
  [PERM.PLATFORM_RECOVERY]:  { label: "Platform Recovery",  desc: "Sign in during maintenance and end it (status + recover only; cannot start or scope maintenance)", group: "System" },
  [PERM.FULL_ACCESS]:        { label: "Full Access",        desc: "Unrestricted access to all features",       group: "System" },
};

/**
 * Effective permissions for a user object:
 *   role defaults ∪ grantedPermissions − revokedPermissions
 * Superadmin always has the full set.
 */
export interface UserPermissions {
  role?: string;
  isOwner?: boolean;
  effectivePermissions?: string[];
  grantedPermissions?: string[];
  revokedPermissions?: string[];
  /** Server-derived hint: the account holds the explicit platform_recovery grant (granted permissions are not otherwise sent to the browser). */
  platformRecovery?: boolean;
}

/** Mirrors backend PERMISSION_ROLE_ELIGIBILITY: a grant is effective only for these roles (server enforces it too). */
export const PERMISSION_ROLE_ELIGIBILITY: Partial<Record<Permission, string[]>> = {
  [PERM.VIEW_SYSTEM_HEALTH]: ["superadmin", "technical_support"],
};

export function isPermissionEligibleForRole(role: string | undefined, permission: Permission): boolean {
  const eligible = PERMISSION_ROLE_ELIGIBILITY[permission];
  return !eligible || eligible.includes(role || "");
}

export function getEffectivePermissions(user: UserPermissions | null | undefined): Permission[] {
  if (!user) return [];
  if (Array.isArray(user.effectivePermissions)) return user.effectivePermissions.filter((p): p is Permission => (Object.values(PERM) as string[]).includes(p) && isPermissionEligibleForRole(user.role, p as Permission));
  if (user.isOwner === true && user.role === "superadmin") return Object.values(PERM);
  if (user.role === "superadmin") return ROLE_PERMISSIONS.superadmin.filter(p => p !== PERM.PLATFORM_RECOVERY || user.platformRecovery === true);
  const base = new Set<Permission>(ROLE_PERMISSIONS[user.role || ""] || []);
  for (const p of (user.grantedPermissions || [])) base.add(p as Permission);
  for (const p of (user.revokedPermissions || [])) base.delete(p as Permission);
  if (user.platformRecovery === true) base.add(PERM.PLATFORM_RECOVERY);
  return ([...base] as Permission[]).filter((p) => isPermissionEligibleForRole(user.role, p));
}

export function userHasPermission(user: UserPermissions | null | undefined, permission: Permission): boolean {
  if (!user) return false;
  return getEffectivePermissions(user).includes(permission);
}

// Maps an admin route → the permission that unlocks it.
// A page is visible if the user's role grants it OR a permission was assigned.
export const PAGE_PERMISSIONS: Record<string, Permission> = {
  "/admin/users":         PERM.MANAGE_USERS,
  "/admin/private-seller-applications": PERM.MANAGE_USERS,
  "/admin/sellers":       PERM.MANAGE_STAFF,
  "/admin/cars":          PERM.MANAGE_CARS,
  "/admin/moderation":    PERM.MANAGE_CARS, // server: GET /api/admin/cars needs MANAGE_CARS and POST /cars/:id/moderate is admin/superadmin only
  "/admin/auctions":      PERM.MANAGE_AUCTIONS,
  "/admin/bids":          PERM.MANAGE_AUCTIONS,
  "/admin/escrows":       PERM.VIEW_ESCROW,
  "/admin/transactions":  PERM.MANAGE_FINANCE,
  "/admin/reviews":       PERM.MANAGE_MODERATION,
  "/admin/chats":         PERM.MANAGE_MODERATION,
  "/admin/referrals":     PERM.VIEW_ANALYTICS,
  "/admin/market-data":   PERM.VIEW_ANALYTICS,
  "/admin/ntsa-queue":    PERM.MANAGE_INSPECTIONS,
  "/admin/inspections":   PERM.MANAGE_INSPECTIONS,
  "/admin/inspector-applications": PERM.MANAGE_INSPECTIONS,
  "/admin/provider-governance": PERM.MANAGE_INSPECTIONS, // server: /api/admin/inspection-governance/* falls under the inspection family
  "/admin/security-log":  PERM.VIEW_LOGS,
  "/admin/ads":           PERM.MANAGE_ADS,
  "/admin/settings":      PERM.MANAGE_PLATFORM,
  "/admin/site-designs":  PERM.MANAGE_PLATFORM,
  "/admin/featured-vehicles": PERM.MANAGE_ADS,
  "/admin/platform-recovery": PERM.PLATFORM_RECOVERY,
};

// Pages whose SERVER routes are role-gated (allowRoles("admin","superadmin")) rather than permission-gated, so no permission can unlock
// them. Proven by the 2026-11-24 role matrix (ci/db-journeys/29_permission_matrix.mjs) and the moderator sweep: the moderator was offered
// these entries and every data call answered 403. This mirrors the server; the server remains the authority.
export const ADMIN_ROLE_ONLY = new Set([
  "/admin/feedback",
  "/admin/broadcast",
  "/admin/dealer-verifications",
  "/admin/businesses", // server: allowRoles("admin","superadmin")
  "/admin/applications", // server: /api/admin/applications is allowRoles("admin","superadmin")
  "/admin/config", // server: GET /api/config/stats is allowRoles("admin","superadmin")
  "/admin/public-platform", // index of public management screens (admin, superadmin); every linked screen keeps its own server authorization
]);

// Pages the server opens to more than one permission (any-of). Support: agent (technical_support) or read-only oversight (admin, superadmin).
export const PAGE_ANY_PERMISSIONS: Record<string, Permission[]> = {
  "/admin/support-tickets": [PERM.SUPPORT_AGENT, PERM.SUPPORT_OVERSIGHT],
  "/admin/support":         [PERM.SUPPORT_AGENT, PERM.SUPPORT_OVERSIGHT],
  // server: communications.config.read = [MANAGE_PLATFORM, MANAGE_SUPPORT] (backend/config/staffAccessPolicy.js)
  "/admin/communications":  [PERM.MANAGE_PLATFORM, PERM.MANAGE_SUPPORT],
};

/** Normalize the same pathname in routing, navigation and authentication. */
export function normalizeAdminPath(path: string): string {
  return path.replace(/\/+$/, '') || '/';
}
export function canonicalAdminPath(path: string): string {
  const clean = normalizeAdminPath(path);
  return clean === '/admin/dashboard' ? '/admin' : clean === '/admin/support' ? '/admin/support-tickets' : clean;
}
export const ADMIN_STAFF_ROLES = ['admin', 'superadmin', 'marketing', 'technical_support', 'hr', 'accounts', 'escrow_officer', 'ad_manager', 'moderator', 'ghost_checker'] as const;

/** Explicit page access rules. Unknown paths and non-staff fail closed. */
export function canOpenAdminPage(user: UserPermissions | null | undefined, path: string, perms: string[] = getEffectivePermissions(user)): boolean {
  if (!user || !(ADMIN_STAFF_ROLES as readonly string[]).includes(user.role || '')) return false;
  path = canonicalAdminPath(path);
  const superadmin = user.role === 'superadmin';
  if (SUPERADMIN_ONLY.has(path)) return superadmin;
  if (ADMIN_ROLE_ONLY.has(path)) return superadmin || user.role === 'admin';
  if (path === '/admin/platform-recovery') return user.isOwner === true && superadmin || user.platformRecovery === true || (!superadmin && perms.includes(PERM.PLATFORM_RECOVERY));
  if (path === '/admin/reports') return superadmin || user.role === 'admin' || user.role === 'moderator';
  if (['/admin', '/admin/cms', '/admin/automation'].includes(path)) return true;
  const anyOf = PAGE_ANY_PERMISSIONS[path];
  if (anyOf) return superadmin || anyOf.some((p) => perms.includes(p));
  const required = PAGE_PERMISSIONS[path];
  return !!required && (superadmin || perms.includes(required));
}

// Superadmin-only pages — never unlocked by a granted permission.
export const SUPERADMIN_ONLY = new Set([
  "/admin/platform-governance",
  "/admin/staff",
  "/admin/staff-permissions",
  "/admin/control-room",
  "/admin/panic-room",
  "/admin/webhoist",
  "/admin/traffic-analytics",
  "/admin/lowcode",
  "/admin/vxp",
  "/admin/xos",
  "/admin/ai",
  "/admin/digital-twin",
  "/admin/control-center",
  "/admin/integration",
  "/admin/governance",
  "/admin/intelligence",
  "/admin/command-center",
  "/admin/improvement",
  "/admin/platform-factory",
  "/admin/owners",
]);
