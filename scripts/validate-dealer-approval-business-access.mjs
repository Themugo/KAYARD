import fs from "node:fs";
const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const auth = read("backend/middleware/auth.js");
const dealerGate = read("backend/middleware/dealerVerification.js");
const policy = read("backend/services/onboardingPolicy.service.js");
const platform = read("backend/routes/dealerPlatformRoutes.js");
const carRoutes = read("backend/routes/carRoutes.js");
const webhook = read("backend/routes/webhookRoutes.js");
const approvalGate = read("backend/services/dealerApprovalGate.service.js");
const leadsUi = read("src/pages/dealer/dashboard/LeadsCentre.tsx");
const dealerUi = read("src/pages/dealer/dashboard/DealerDashboard.tsx");
const dealerRoutes = read("backend/routes/dealerRoutes.js");
const adminApplications = read("backend/services/adminApplications.service.js");
const authController = read("backend/controllers/authController.js");
const dealerOnboardingUi = read("src/pages/dealer/DealerOnboarding.jsx");
const legacyDealerDashboard = read("src/pages/dealer/DealerDashboard.jsx");
const dealerApi = read("src/services/dealerPlatformApi.js");
const authRoutes = read("backend/routes/authRoutes.js");
const checks = [
  ["central authentication reads access_state fresh on protected requests", /select\([^\n]*accessState/.test(auth) && /accessState !== "active"/.test(auth)],
  ["restricted users retain only session inspection and logout", /isSuspendedAccountAllowedPath\(req\)/.test(auth) && /accessState/.test(auth)],
  ["dealer middleware fails closed for restricted access_state", /accessState !== "active"/.test(dealerGate) && /DEALER_ACCOUNT_RESTRICTED/.test(dealerGate)],
  ["dealer publishing requires approved account, approved verification and active access", /accountStatus === "approved" && \(!verificationStatus \|\| verificationStatus === "approved"\)/.test(policy) && /accessState !== "active"/.test(policy)],
  ["pending dealer inventory remains draft-only through the shared car API", /requireDealerVerification/.test(carRoutes) && /isDealerDraftInventoryRequest/.test(dealerGate) && /status === "draft"/.test(dealerGate)],
  ["dealer CRM messages are approval-gated", /router\.get\("\/leads"[^\n]*requireDealerWorkspaceEligibility/.test(platform) && /router\.post\("\/leads\/:leadId\/messages"[^\n]*requireDealerWorkspaceEligibility/.test(platform)],
  ["dealer customer records and pipeline are approval-gated", /router\.get\("\/customers"[^\n]*requireDealerWorkspaceEligibility/.test(platform) && /router\.get\("\/pipeline"[^\n]*requireDealerWorkspaceEligibility/.test(platform)],
  ["external inventory webhook uses the same canonical dealer approval gate", /dealerInventorySyncEligibility/.test(webhook) && /isDealerApprovedForOperations/.test(webhook) && /emailVerified !== true/.test(webhook)],
  ["pending dealer command centre contains no customer or financial data", /buildPendingDealerCommandCentre/.test(approvalGate) && /leads: null/.test(approvalGate) && /financial: null/.test(approvalGate) && /auctions: null/.test(approvalGate)],
  ["pending dealer UI exposes only overview, inventory and settings", /PENDING_DEALER_ALLOWED_SECTIONS = new Set\(\['overview', 'inventory', 'settings'\]\)/.test(dealerUi) && /visibleDealerNavGroups/.test(dealerUi)],
  ["all dealer business routes use current verification and account status", /if \(req\.user\?\.role === "dealer"\)[\s\S]{0,500}requireDealerVerification/.test(dealerRoutes)],
  ["admin application queue flags stale approved dealer rows without an approved profile", /dealerDisplayStatus\(\{ userStatus, userAccessState, isBanned, deactivatedAt, deletedAt, verification, dealerProfile \}\)/.test(adminApplications) && /userStatus === "approved" && dealerProfile\?\.approved === true/.test(adminApplications)],
  ["auth responses expose a server-derived dealer approval projection from canonical Supabase columns", /serializeAuthUser/.test(authController) && /getDealerApprovalProjection/.test(authController) && /dealerApprovalStatus/.test(authController) && /from\(\"dealers\"\)\.select\(\"approved,is_suspended\"\)/.test(authController) && /from\(\"dealer_verifications\"\)\.select\(\"verification_status\"\)/.test(authController)],
  ["/auth/me uses the same canonical safe authentication serializer", /router\.get\([\s\S]{0,220}\/me[\s\S]{0,650}serializeAuthUser\(user\)/.test(authRoutes)],
  ["approved dealer navigation preserves all existing workspace destinations", /id: 'inventory'/.test(dealerUi) && /id: 'leads'/.test(dealerUi) && /pipeline: 'leads'/.test(dealerUi) && /\['pipeline','Sales pipeline'\]/.test(leadsUi) && /view=\{leadView\}/.test(dealerUi) && /id: 'customers'/.test(dealerUi) && /id: 'auctions'/.test(dealerUi) && /id: 'banking'/.test(dealerUi) && /id: 'inspections'/.test(dealerUi) && /id: 'escrow'/.test(dealerUi) && /id: 'finance'/.test(dealerUi) && /id: 'team'/.test(dealerUi) && /id: 'analytics'/.test(dealerUi) && /id: 'reputation'/.test(dealerUi) && /id: 'marketing'/.test(dealerUi) && /id: 'settings'/.test(dealerUi)],
  ["dealer workspace operations are wired to existing API endpoints", ['/dealer-platform/leads','/dealer-platform/customers','/dealer-platform/auctions','/dealer-platform/finance','/dealer-platform/inspections','/dealer-platform/team','/dealer-platform/reputation','/dealer-platform/marketing','/dealer-platform/analytics'].every((path) => dealerApi.includes(path))],
  ["dealer onboarding UI trusts the server approval projection over stale user.status", /hasServerApprovalProjection/.test(dealerOnboardingUi) && /user\.dealerApprovalStatus === 'approved'/.test(dealerOnboardingUi)],
  ["legacy dealer dashboard does not request CRM data before approval", /dealerApprovalGranted/.test(legacyDealerDashboard) && /if \(!dealerApprovalGranted/.test(legacyDealerDashboard) && /dealerApplicationRejected/.test(legacyDealerDashboard)],
];
let failed = 0;
for (const [label, ok] of checks) { console.log(`${ok ? "PASS" : "FAIL"} ${label}`); if (!ok) failed++; }
console.log(`\nDealer approval/business access audit: ${checks.length - failed}/${checks.length} PASS`);
process.exitCode = failed ? 1 : 0;
