# KAYARD KE — Onboarding, Listing and Customer-Management Flow Reconciliation

Status: source corrections prepared in the current project copy; hosted database migration and production deployment remain separate release steps.

## 1. Account types and authority

### Personal account
- Public self-registration creates an ordinary personal `user` identity; the registrant cannot select dealer, admin or staff roles.
- Email verification is required before sign-in.
- Personal accounts do not enter the dealer approval queue.
- Personal selling is part of the same personal account; the launch policy is free/open, with verified email and suspension/revocation controls still enforced.
- Personal listing creation, editing, photo management, visibility and customer conversations remain scoped to the signed-in owner and the existing personal-seller capability rules.

### Dealer account
- A dealer registers as a separate business identity with role `dealer` and a pending account state.
- The owner completes the existing business profile and submits the configured verification paperwork.
- Only an authorised administrator can approve or reject the business application; the decision must be reasoned and audited.
- Before approval, the dealer may maintain its application/profile and create, edit, delete and manage only its own private `draft` inventory. Drafts must not appear in public search, detail, sitemap, buyer chat, favourites, bids or counters.
- A pending dealer cannot publish, access customer leads/messages/CRM, start auctions, use payout/finance features, or synchronize public inventory through the API-key webhook. The pending workspace exposes only onboarding, business profile, private inventory and a sanitized draft-count dashboard; it does not expose customer or financial records.
- Publication requires both the KAYARD account projection and the dealer verification decision to be approved, with the account active. A stale verification flag alone is insufficient.
- Approval does not publish private drafts. The approved owner must explicitly use the existing Publish action after the listing meets the required fields and photo requirements.
- After approval, the dealer uses the existing Dealer Hub, inventory, leads/CRM, customer messages, pipeline and business settings. Staff permissions remain least-privilege and dealership-scoped.

## 2. Listing and communication lifecycle

1. A personal user or approved dealer creates a listing through the existing canonical listing service.
2. The backend derives the initial status; client-supplied status, verified-dealer flags, promotion, escrow or moderation fields are not trusted.
3. A pending dealer's listing is forced to `draft` and is not publicly queryable.
4. An eligible published listing can receive buyer enquiries through the existing lead/chat surfaces.
5. The listing owner or authorised dealership member can view and respond through the existing customer conversation/CRM workflow. Dealer team permissions such as `canChatBuyers`, `canListCars`, `canEditCars` and `canManageTeam` continue to be enforced server-side.
6. Personal seller communications remain owner-scoped and use the existing canonical conversation services; no synthetic replies or parallel messaging system are introduced.

## 3. Source corrections made in this project copy

- Replaced inaccurate registration, onboarding, dashboard, administrator-setting and email copy that promised pending dealers could publish.
- Aligned `sellerMayPublishDirectly` with the database approval rule: a dealer must have an approved KAYARD account status; a pending account with a stale `verificationStatus=approved` is refused.
- Made dealer listing creation fail closed when the database approval projection cannot be positively confirmed; an uncertain dealer can prepare a private draft, not a public listing.
- Applied `requireDealerVerification` to the shared `/api/cars/:id` edit/delete and image-management endpoints, not only Dealer Hub routes.
- Extended pending-dealer draft-only route recognition to shared listing and photo endpoints. Each mutation re-reads the listing and requires that it is an undeleted `draft` owned by the signed-in dealer.
- Restricted pending dealer workspace navigation to Dashboard, Inventory and Settings; direct links to CRM and operational sections return to the safe overview. The pending overview returns only a real private-draft count.
- Added a server-derived dealer approval projection to login, session restoration and profile responses. The UI no longer trusts `users.status=approved` by itself; a legacy approved-but-unverified dealer is shown as pending, can complete onboarding, and cannot see customer/financial operations.
- Added explicit rejected and suspended/restricted dealer states, application-review links, and a refresh-status action. After an administrator approves a dealer, refreshing the session unlocks the approved workspace and clears stale draft-only/customer data projections.
- Gated dealer CRM, customer timeline, lead messages, pipeline, analytics, auctions, finance, inspections, reputation and marketing routes on the same live approval projection.
- Aligned the API-key inventory webhook, dealer team-management gate, dealer inventory read projection and Slice 3 database publish guard to the same approval rule: active approved KAYARD account plus approved verification; a legacy account without a verification row is accepted only when its dealer profile is explicitly approved.
- Enforced `access_state` in central Express authentication and dealer delegation so stale `status=approved` values do not survive a suspension, ban or deactivation.
- Hardened the API-key inventory webhook: it now requires verified email, an approved + active KAYARD account, an approved verification decision and an existing non-suspended dealer profile. A legacy account without a verification row is accepted only when its dealer profile is explicitly approved. API-key possession is not an approval bypass.
- Added regression assertions for pending-dealer approval consistency, shared listing/photo mutation boundaries and the webhook approval gate.

## 4. Hosted database dependency — not silently changed

Read-only inspection of the connected KAYARD Supabase project found:
- `auth.users`: 0
- `public.users`: 8
- `public.profiles`: 8
- `public.user_auth`: 8
- `public.registration_applications`: 0
- `public.registration_application_revisions`: not installed
- `gov_owner_withdraw_application(...)`: not installed
- `gov_publish_listing(...)`: not installed
- the `cars` publish-guard trigger from Governance Slice 3: not installed

The project ZIP contains local Governance Slice 2 and Slice 3 migrations and local test evidence. The hosted database currently has Governance E1/Slice 1 prerequisites, but Slice 2 and Slice 3 have not been applied. Until those migrations are reviewed and applied to the intended hosted project, owner application history/withdrawal and the database-level draft publication backstop cannot be certified in production. Application-level guards are not a substitute for the database backstop.

## 5. Authentication authority status

The supplied project still uses the existing Express custom JWT/session implementation and has no frontend Supabase Auth client integration. The connected Supabase project currently has zero `auth.users` identities and eight existing KAYARD application identities. A safe migration therefore still requires:
- a verified account-recovery/linking process for existing users (email matching alone is not sufficient);
- a Supabase Auth registration/login/recovery design that preserves the current HttpOnly cookie, CSRF, account-status, session-revocation and RBAC contracts;
- a tested transition for existing user credentials without exposing or weakening password hashes;
- verified hosted Auth email/redirect configuration and a staged cutover.

This source correction does not claim that Supabase Auth has become the live authentication authority. The legacy auth path must not be decommissioned until the full migration and regression gates pass.

## 6. Verification limits

The focused source validation scripts were run in this working copy. Full npm installation/build/test execution was blocked because the supplied environment runs Node `22.16.0`, while both project package manifests require Node `>=22.22.2`; dependency installation did not complete. The source-level test changes are prepared but must be run under the repository's declared Node version and a complete dependency install before release.

## Verification executed for this source correction

| Verification | Result |
|---|---:|
| Dealer approval and business-access audit | 15/15 static checks passed |
| Listing publication and pending-draft audit | 25/25 static checks passed |
| Registration role matrix | 34/34 static checks passed |
| Registration/onboarding API and migration contract | 15/15 static checks passed |
| Dealer workspace navigation audit | 16/16 static checks passed |
| Personal account dashboard and lifecycle audit | 25/25 static checks passed |
| Personal seller lifecycle/enquiry/performance audit | 16/16 static checks passed |
| Communications static gate | Passed |
| Unified onboarding, owner identity and master authorization audits | 33/33 static checks passed |
| Modified backend JavaScript syntax | Passed with `node --check` |
| Modified TypeScript/JSX syntax parsing | Passed for both dealer dashboards, dealer onboarding, auth types and relevant UI tests |

The full Jest/Vitest/browser suite and PostgreSQL migration tests were **not** executed in this environment. The project declares Node `>=22.22.2`; the available runtime is Node `22.16.0`, and dependency installation did not complete before timeout. Static checks and parser checks are not a substitute for those runtime suites.

## Hosted Supabase preflight — read-only findings

The connected KAYARD project was inspected without applying any database changes:

- The current onboarding policy is configured for self-onboarding with administrator decision authority (`admins`). The legacy stored mode `approval_required` is normalized by the application to self-onboarding plus admin approval.
- Existing KAYARD application users and business records remain in place. Supabase `auth.users` is still empty; therefore Supabase Auth is **not yet** the live authentication authority and the custom JWT login remains active.
- The hosted database currently has no `registration_applications` rows, and the revision-history migration has not been applied. The source migration now includes a baseline backfill from existing dealer-verification records so existing dealer identities do not appear to have no application history.
- The hosted database does not yet have the `gov_publish_listing` RPC and publish-guard trigger introduced by Slice 3. The dealer Publish action therefore remains a deployment blocker until that reviewed migration is applied.
- One legacy dealer identity has `users.status=approved` but has neither an approved dealer profile nor an approved verification record. It is intentionally not auto-promoted by this correction; the unified admin Applications queue now displays it as `registered` rather than approved, and an authorised administrator must reconcile its business verification before operational access is granted.

**Deployment gates still outstanding:** review and apply the Slice 2 and Slice 3 SQL migrations to the hosted project; reconcile the legacy dealer identity; run the full backend/frontend/browser suites on the declared Node runtime; and complete the separately staged Supabase Auth identity migration before describing KAYARD as having one authentication authority.
