import type { AuthIntent } from '../../utils/authIntent';

/**
 * Canonical public role matrix for registration.
 *
 * Every entry maps to a flow the backend genuinely supports. Staff roles and
 * `broker` are intentionally absent: staff are provisioned by administrators,
 * and a broker journey is not supported end to end. The role a person picks
 * here is a request - the backend (schema, RPC and approval workflow) decides
 * what they actually become.
 */
export type PublicRoleId = 'buyer' | 'dealer' | 'garage_business' | 'inspection_company';

/** How the person enters the system. */
export type RegistrationRoute =
  | 'account'                // POST /api/v1/auth/register
  | 'account_then_provider'  // account first, then the provider application (needs a verified, signed-in account)
  | 'account_then_affiliation' // account first, then ask a business to confirm them as staff
  | 'application';           // POST /api/inspector-applications/apply (no account until KAYARD.KE approves)

export interface PublicRole {
  id: PublicRoleId;
  title: string;
  summary: string;
  /** What happens to access, in one honest line. */
  outcome: string;
  intent: AuthIntent;
  /** Role string sent to /auth/register; null when the route is not an account registration. */
  backendRole: 'user' | 'dealer' | null;
  route: RegistrationRoute;
  /** Where a person should land after verifying and signing in, when it is not their default home. */
  afterSignIn: string | null;
  steps: Array<{ title: string; body: string }>;
  /** Business options only: who should register, services, verification, operations, staff and categories. */
  details?: Array<{ label: string; text: string }>;
}

export const PROVIDER_APPLICATION_PATH = '/?nav=inspections&action=apply-provider';
export const providerApplicationPath = (providerType: string) => `${PROVIDER_APPLICATION_PATH}&providerType=${encodeURIComponent(providerType)}`;
export const AFFILIATION_PATH = '/?nav=inspections&action=manage-business';

export const PUBLIC_ROLES: PublicRole[] = [
  {
    id: 'buyer', title: 'Personal account', summary: 'Buy, save and compare vehicles, and sell your own vehicle from the same account.',
    outcome: 'Buy and sell privately for free after email verification', intent: 'buyer', backendRole: 'user', route: 'account', afterSignIn: null,
    steps: [
      { title: 'Create your personal account', body: 'Name, email and a password. No documents, package or payment needed.' },
      { title: 'Verify your email', body: 'We email you a link. Email verification is required before sign-in.' },
      { title: 'Buy and sell straight away', body: 'Browse, save, bid and list your own vehicle for free. No seller application or administrator approval is required.' },
    ],
  },
  {
    id: 'dealer', title: 'Dealer', summary: 'Run a dealership with inventory and auctions.',
    outcome: 'Business verification before you can list', intent: 'dealer', backendRole: 'dealer', route: 'account', afterSignIn: '/dealer/onboarding',
    steps: [
      { title: 'Create your dealer account', body: 'Your dealership name and location. The account starts pending.' },
      { title: 'Verify your email', body: 'Required before you can sign in.' },
      { title: 'Complete business verification', body: 'After signing in you add payment details, an ID and your KRA PIN. KAYARD.KE reviews them; dealer tools unlock only when approved.' },
    ],
  },
  {
    id: 'inspection_company', title: 'Vehicle Inspection Business', summary: 'Independent inspection organisations, from one-person inspectors to multi-branch companies.',
    outcome: 'Business and each inspection service reviewed separately', intent: 'provider', backendRole: 'user', route: 'account_then_provider', afterSignIn: providerApplicationPath('inspection_company'),
    details: [
      { label: 'Who should register', text: 'Inspection companies, registered inspection businesses and independent inspectors operating as their own business.' },
      { label: 'Services', text: 'Pre-purchase vehicle inspections, condition reports and evidence.' },
      { label: 'Verification', text: 'Business identity, inspector credentials and each inspection service, reviewed by KAYARD.KE.' },
      { label: 'What you get', text: 'Inspection requests, assignment, scheduling, reports, history and business settings.' },
      { label: 'Staff', text: 'Invite inspectors, managers and reviewers; each works only within your business and their role.' },
      { label: 'Specialisations', text: 'Set after approval in your business profile (vehicle types, powertrains, coverage).' },
    ],
    steps: [
      { title: 'Create your personal account', body: 'The owner signs up with their own name and email. Inspectors who work for you are added later as staff.' },
      { title: 'Verify your email', body: 'Required before you can sign in.' },
      { title: 'Register your inspection business', body: 'Business identity, location and coverage, inspection services offered, and credentials. A solo inspector registers here too, as the owner and only inspector.' },
      { title: 'KAYARD.KE review', body: 'The business and each inspection service are reviewed separately. Then invite inspectors and administrators from your business portal.' },
    ],
  },
  {
    id: 'garage_business', title: 'Garage & Automotive Services Business', summary: 'Garages, workshops, mechanics, diagnostics, maintenance, roadside assistance and recovery.',
    outcome: 'Business and each service reviewed separately', intent: 'provider', backendRole: 'user', route: 'account_then_provider', afterSignIn: providerApplicationPath('garage_business'),
    details: [
      { label: 'Who should register', text: 'Garages, workshops, independent mechanics, diagnostic specialists, roadside assistance and recovery providers.' },
      { label: 'Services', text: 'Repairs, maintenance, diagnostics, roadside help and recovery, as categories of one business. KAYARD.KE does not dispatch or perform the work.' },
      { label: 'Verification', text: 'Business identity and each declared service, reviewed by KAYARD.KE. Unverified services are shown as declared only.' },
      { label: 'What you get', text: 'A public profile, service categories, locations, enquiries and business settings. Features not yet live are marked as such.' },
      { label: 'Staff', text: 'Invite mechanics, service advisers and recovery operators as staff of your business.' },
      { label: 'Specialisations', text: 'Configured in your profile after the business is created; they are not separate account types.' },
    ],
    steps: [
      { title: 'Create your personal account', body: 'The owner signs up with their own name and email. Mechanics and recovery operators who work for you are added later as staff.' },
      { title: 'Verify your email', body: 'Required before you can sign in.' },
      { title: 'Register your business', body: 'Business identity, locations, and the services you offer (repairs, diagnostics, maintenance, roadside and recovery). An independent mechanic registers here too, as the owner.' },
      { title: 'KAYARD.KE review', body: 'The business and each service are reviewed separately; only verified services are shown as verified. Then invite staff from your business portal.' },
    ],
  },
];

export const roleById = (id: PublicRoleId): PublicRole => PUBLIC_ROLES.find((r) => r.id === id)!;

export const roleForIntent = (intent: AuthIntent | null | undefined): PublicRoleId | null => {
  switch (intent) {
    case 'buyer': return 'buyer';
    case 'seller': return 'buyer';
    case 'dealer': return 'dealer';
    case 'provider': return null;
    case 'professional': return null; // legacy deep link: inspectors and mechanics are staff or owners of a canonical business, not an account type
    default: return null;
  }
};

/** Roles a visitor may never choose for themselves. Used by tests and as a guard. */
export const NON_SELF_REGISTRABLE = ['admin', 'superadmin', 'moderator', 'marketing', 'technical_support', 'hr', 'accounts', 'escrow_officer', 'ad_manager', 'ghost_checker'] as const;
