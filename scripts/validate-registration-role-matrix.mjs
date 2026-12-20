
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const flow = read('src/components/OnboardingFlow.tsx');
const roles = read('src/components/onboarding/roles.ts');
const validation = read('src/components/onboarding/validation.ts');
const onboarding = flow + roles + validation;
const schema = read('backend/validation/auth.schema.js');
const controller = read('backend/controllers/authController.js');
const routes = read('backend/routes/authRoutes.js');
const authApi = read('src/services/authApi.ts');
const httpClient = read('src/api/httpClient.ts');
const responseSchema = read('backend/validation/response.schema.js');
const freeSellerMigration = read('supabase/migrations/20261110140000_private_seller_free_access_defaults.sql');

const checks = [
  ['staff and broker roles are never offered on the public matrix', !/id: '(admin|superadmin|moderator|broker|ghost_checker)'/.test(roles) && /NON_SELF_REGISTRABLE/.test(roles)],
  ['buyer UI role exists', /id: 'buyer'/.test(onboarding)],
  ['private seller is not a separate public registration role', !/id: 'seller'/.test(roles) && /id: 'buyer'[\s\S]{0,300}sell your own vehicle from the same account/.test(roles)],
  ['dealer UI role exists', /id: 'dealer'/.test(onboarding)],
  ['buyer maps to canonical backend user role', /id: 'buyer'[\s\S]{0,300}backendRole: 'user'/.test(roles) && /role: backendRole/.test(flow)],
  ['legacy seller intent maps to personal buyer account', /case 'seller': return 'buyer'/.test(roles) && /id: 'buyer'[\s\S]{0,300}backendRole: 'user'/.test(roles)],
  ['dealer maps to canonical dealer role', /id: 'dealer'[\s\S]{0,300}backendRole: 'dealer'/.test(roles)],
  ['backend schema accepts exactly the two public roles (user, dealer); retired roles are rejected', /z\.enum\(\["dealer", "user"\]\)/.test(schema) && !/individual_seller/.test(schema)],
  ['dealer requires business name client-side', /backendRole === 'dealer'[\s\S]{0,80}!form\.businessName\.trim\(\)/.test(validation)],
  ['dealer requires location client-side', /backendRole === 'dealer'[\s\S]{0,200}!form\.location\.trim\(\)/.test(validation)],
  ['dealer requires business name server-side', /role === "dealer"[\s\S]{0,180}validateCompanyName\(businessName/.test(controller) && /if \(!company\.ok\)/.test(controller)],
  ['dealer requires location server-side', /role === "dealer" && !location/.test(controller)],
  ['personal account does not require business fields for private selling', /const isDealer = role\.backendRole === 'dealer'/.test(flow) && /{isDealer && \(/.test(flow) && /backendRole !== 'user' && form\.businessName\.trim\(\)/.test(flow)],
  ['retired individual_seller / broker registration is rejected with UNSUPPORTED_ACCOUNT_TYPE; only user or dealer is created', /\['user', 'dealer'\]\.includes\(requestedRole\)/.test(controller) && /UNSUPPORTED_ACCOUNT_TYPE/.test(controller) && /const role = requestedRole;/.test(controller)],
  ['personal and private-seller registrations are active by default', /WHEN p_role = 'individual_seller' AND v_seller_approval_required THEN 'pending'[\s\S]*ELSE 'approved'/.test(freeSellerMigration)],
  ['personal seller administrator approval is retired and legacy approval rows normalize to disabled', /privateSellerApprovalMode: Object\.freeze\(\[\"disabled\"\]\)/.test(read('backend/services/onboardingPolicy.service.js')) && /raw\[field\] === \"required\"/.test(read('backend/services/onboardingPolicy.service.js'))],
  ['future package modes remain configurable while free is the default', /privateSellerPackageMode: \"free\"/.test(read('backend/services/onboardingPolicy.service.js')) && /privateSellerPackageMode/.test(read('backend/services/onboardingPolicy.service.js'))],
  ['registration creates user record', /INSERT INTO public\.users/.test(read('supabase/migrations/20261001090000_registration_onboarding_integrity.sql'))],
  ['registration creates credential record', /INSERT INTO public\.user_auth/.test(read('supabase/migrations/20261001090000_registration_onboarding_integrity.sql'))],
  ['registration identity writes are transactionally atomic', /RETURNS JSONB[\s\S]*INSERT INTO public\.users[\s\S]*INSERT INTO public\.user_auth/.test(read('supabase/migrations/20261001090000_registration_onboarding_integrity.sql'))],
  ['verification delivery is non-blocking after atomic registration', controller.includes('void deliver(verificationPayload).catch') && !controller.includes('await deliver(verificationPayload)') && !controller.includes('User.findByIdAndDelete(user.id)')],
  ['registration returns a truthful role-specific onboarding message', /const registrationMessage = \(role\)/.test(controller) && /authorised administrator before you can publish listings/.test(controller) && /verify your email before signing in/.test(controller)],
  ['registration returns 201', /return res\.status\(201\)\.json\(\{/.test(controller)],
  ['registration uses atomic database identity function', /kayard_register_identity_atomic/.test(controller)],
  ['dealer registration provisions dealer domain record', /sync_dealer_profile_from_user/.test(read('supabase/migrations/20261001090000_registration_onboarding_integrity.sql'))],
  ['inspector application table exists in migration chain', /CREATE TABLE IF NOT EXISTS public\.inspector_applications/.test(read('supabase/migrations/20261001090000_registration_onboarding_integrity.sql'))],
  ['registration does not issue an authenticated session', (() => {
    const a = controller.indexOf('export const register');
    const b = controller.indexOf('// =============================\n// 🔑 LOGIN', a);
    const register = controller.slice(a, b);
    return !/sendAuthResponse\(res,/.test(register);
  })()],
  ['registration route uses canonical auth endpoint', /router\.post\("\/register"/.test(routes)],
  ['frontend uses canonical auth service', /authRegister\(body[,)]/.test(flow) && /authFetch\('\/api\/v1\/auth\/register'/.test(authApi)],
  ['state-changing requests bootstrap CSRF', /await ensureCsrfToken\(\)/.test(httpClient)],
  ['CSRF endpoint remains canonical', /CSRF_BOOTSTRAP_PATH = '\/v1\/auth\/csrf'/.test(httpClient)],
  ['auth response contract accepts created user', /user: z\.object\(\{[\s\S]*_id: z\.string\(\)/.test(responseSchema)],
  ['personal account explains free immediate private selling', /sell your own vehicle for free/.test(flow) && /No package selection, seller application or administrator approval is required/.test(flow)],
  ['dealer completion messaging explains private drafts and administrator approval', /complete and submit business verification/.test(flow) && /private vehicle drafts/.test(flow) && /administrator approval/.test(flow)],
];

let passed = 0;

for (const [name, ok] of checks) {
  if (ok) {
    passed++;
    console.log(`PASS ${name}`);
  } else {
    console.error(`FAIL ${name}`);
  }
}

console.log(`\nRegistration role matrix: ${passed}/${checks.length} PASS`);

if (passed !== checks.length) {
  process.exit(1);
}
