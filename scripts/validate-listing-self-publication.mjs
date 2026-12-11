import fs from 'node:fs';
import path from 'node:path';

const read = (file) => fs.readFileSync(path.join(process.cwd(), file), 'utf8');
const policy = read('backend/services/onboardingPolicy.service.js');
const privateCapability = read('backend/services/privateSellerCapability.service.js');
const sellerGuard = read('backend/middleware/sellerCapability.js');
const dealerVerification = read('backend/middleware/dealerVerification.js');
const carController = read('backend/controllers/carController.js');
const dealerRoutes = read('backend/routes/dealerRoutes.js');
const dealerPlatformRoutes = read('backend/routes/dealerPlatformRoutes.js');
const dealerPlatformController = read('backend/controllers/dealerPlatformController.js');
const webhook = read('backend/routes/webhookRoutes.js');
const carRoutes = read('backend/routes/carRoutes.js');
const dealerVerificationMiddleware = read('backend/middleware/dealerVerification.js');
const settingsUi = read('src/pages/admin/AdminSettingsOnboarding.jsx');
const carsAdminUi = read('src/pages/admin/AdminCars.jsx');
const dealerOnboardingUi = read('src/pages/dealer/DealerOnboarding.jsx');
const dealerDashboardUi = read('src/pages/dealer/dashboard/DealerDashboard.tsx');
const welcomeEmail = read('backend/services/email.service.js');
const publishGateSql = read('supabase/migrations/20261213100000_gov_slice3_private_draft_inventory.sql');

const checks = [
  ['per-listing review policy is fixed to auto_publish', /listingModeration: Object\.freeze\(\["auto_publish"\]\)/.test(policy)],
  ['legacy hold_for_review normalizes to auto_publish', /raw\[field\] === "hold_for_review"[\s\S]{0,180}policy\[field\] = "auto_publish"/.test(policy)],
  ['personal seller approval is fixed off and legacy required normalizes disabled', /privateSellerApprovalMode: Object\.freeze\(\["disabled"\]\)/.test(policy) && /raw\[field\] === "required"[\s\S]{0,180}policy\[field\] = "disabled"/.test(policy)],
  ['dealer self-onboarding is the default; legacy approval_required normalizes', /dealerOnboardingMode: "self_onboarding"/.test(policy) && /raw\[field\] === "approval_required"[\s\S]{0,180}policy\[field\] = "self_onboarding"/.test(policy)],
  ['personal self-listing retains verified-email and suspension checks', /personalSeller && user\.emailVerified !== true/.test(policy) && /blockedIdentityStatuses/.test(policy)],
  ['dealer publication is restricted to an approved KAYARD account and approved verification', /if \(role === "dealer"\)[\s\S]{0,900}accountStatus === "approved"/.test(policy) && /verificationStatus === "approved"/.test(policy)],
  ['private seller package mode does not gate dealer inventory', /if \(role === "dealer"\)[\s\S]{0,900}if \(!personalSeller\) return false;[\s\S]{0,400}privateSellerPackageMode/.test(policy)],
  ['pending dealer inventory access is allowlisted after verification submission', /isDealerSelfServiceRequest/.test(dealerVerification) && /progressiveAllowed = onboarding\.source === "default" \|\| onboarding\.source === "database"/.test(dealerVerification)],
  ['pending dealer inventory has no arbitrary three-listing cap', !/carCount < 3/.test(dealerVerification) && !/progressiveLimit: 3/.test(dealerVerification)],
  ['rejected and suspended dealer verification remains blocked', /verificationStatus === "suspended"/.test(dealerVerification) && /verificationStatus === "rejected"/.test(dealerVerification)],
  ['personal seller route keeps email and capability restriction guard', /sellerListingAccess/.test(sellerGuard) && /EMAIL_VERIFICATION_REQUIRED/.test(sellerGuard)],
  ['canonical createCar derives public status server-side', /status: publishNow \? "available" : "pending"/.test(carController)],
  ['dealer duplicate and bulk status use common self-publication eligibility', /sellerMayPublishDirectly\(/.test(dealerRoutes) && /sellerMayPublishDirectly\(/.test(dealerPlatformController)],
  ['dealer dashboard listing and bulk mutation routes require verification submission', /"\/inventory", protect, dealerWorkspaceAccess[\s\S]{0,100}requireDealerWorkspaceEligibility/.test(dealerPlatformRoutes) && /"\/inventory\/bulk", protect, dealerWorkspaceAccess[\s\S]{0,100}requireDealerWorkspaceEligibility/.test(dealerPlatformRoutes) && /"\/inventory", protect, dealerWorkspaceAccess[\s\S]{0,100}requireDealerVerification/.test(dealerPlatformRoutes)],
  ['approved dealer webhook publishes inventory and invalidates public caches after eligibility', /status: "available"/.test(webhook) && /dealerInventorySyncEligibility\(\{ dealer, verification, dealerProfile \}\)/.test(webhook) && /invalidatePublicListingCaches\(\{ strict: true \}\)/.test(webhook)],
  ['inventory webhook uses the canonical server-side dealer approval gate', webhook.includes('dealerInventorySyncEligibility') && webhook.includes('isDealerApprovedForOperations') && webhook.includes('emailVerified !== true') && webhook.includes('Dealer.findOne')],
  ['database publish guard requires an approved active KAYARD account and approved verification (or explicit legacy profile approval)', /LEFT JOIN dealer_verifications v/.test(publishGateSql) && /v\.verification_status = 'approved'/.test(publishGateSql) && /v\.\"user\" IS NULL AND COALESCE\(d\.approved, false\) = true/.test(publishGateSql) && /COALESCE\(u\.is_banned, false\) = false/.test(publishGateSql) && /u\.deactivated_at IS NULL/.test(publishGateSql) && /u\.deleted_at IS NULL/.test(publishGateSql)],
  ['shared listing edit, delete and photo mutations use the dealer verification gate', (carRoutes.match(/requireDealerVerification/g) || []).length >= 7],
  ['pending dealer draft-only middleware recognizes shared car API photo mutations', dealerVerificationMiddleware.includes('method === "PATCH"') && dealerVerificationMiddleware.includes('images') && dealerVerificationMiddleware.includes('data.status === "draft"') && dealerVerificationMiddleware.includes('dealer_id')],
  ['dealer leads and customer messaging require the administrator-approved workspace gate', /router\.get\(\"\/leads\"[^\n]*requireDealerWorkspaceEligibility/.test(read('backend/routes/dealerPlatformRoutes.js')) && /router\.post\(\"\/leads\/:leadId\/messages\"[^\n]*requireDealerWorkspaceEligibility/.test(read('backend/routes/dealerPlatformRoutes.js'))],
  ['admin onboarding UI no longer offers personal or listing approval switches', !/key: 'privateSellerApprovalMode'/.test(settingsUi) && !/key: 'listingModeration'/.test(settingsUi)],
  ['admin listing screen explains owner self-publication and retains safety moderation', /publish their own listings immediately/.test(carsAdminUi) && /safety moderation/.test(carsAdminUi)],
  ['dealer onboarding explains private drafts and administrator approval before publishing', /private vehicle drafts that only you can see/i.test(dealerOnboardingUi) && /only after KAYARD KE approves your business/i.test(dealerOnboardingUi)],
  ['dealer welcome email explains administrator approval and private drafts', /submit the required business-verification details/.test(welcomeEmail) && /administrator must approve your dealership before you can publish listings/.test(welcomeEmail) && /private vehicle drafts that only your business can see/.test(welcomeEmail)],
  ['dealer dashboard explains private drafts and approval-gated publishing', /Business verification is in progress/.test(dealerDashboardUi) && /private drafts that only you can see/.test(dealerDashboardUi) && /KAYARD KE approves your business/.test(dealerDashboardUi)],
];

let passed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
  if (ok) passed++;
}
console.log(`\nListing self-publication audit: ${passed}/${checks.length} PASS`);
if (passed !== checks.length) process.exit(1);
