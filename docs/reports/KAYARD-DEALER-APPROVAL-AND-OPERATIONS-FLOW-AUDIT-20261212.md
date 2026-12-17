# KAYARD Dealer Approval, Authentication and Operations Flow Audit

**Date:** 12 December 2026  
**Scope:** Supabase account state, backend authentication projection, approval gate, pending-draft inventory, frontend navigation, existing dealer operation routes, and seller-role isolation.

## Business rule to preserve

- An **approved, active, non-suspended dealer** receives the complete existing dealer workspace and all operations already granted to the dealership owner or its authorized staff.
- A **pending dealer** can complete onboarding and create/edit/delete only their own private draft listings. They cannot publish, access customer/CRM, auctions, payouts, escrow, finance or other approval-gated business operations.
- Rejected, suspended, banned, deactivated or deleted accounts remain restricted according to their account state.
- Brokers and individual sellers are not dealer accounts. Dealer approval must never be inferred for them or create a dealership identity.
- Visibility in the frontend is not authorization. Every protected backend operation continues to enforce its own current database-backed permission and approval checks.

## Live Supabase evidence (read-only)

Project: `ubvgixwhfybbyjuvxboj`.

The current non-deleted account snapshot returned:

| Account | Role | User status | Access | Dealer approved | Suspended | Verification |
|---|---|---|---|---|---|---|
| Eric Kamau | dealer | approved | active | true | false | approved |
| James Mugo | dealer | pending | active | false | false | no verification row |
| James Mugo (second dealer identity) | dealer | approved | active | true | false | approved |
| Purity | individual_seller | approved | active | not applicable | not applicable | not applicable |
| Other personal accounts | user | approved | active | not applicable | not applicable | not applicable |

There are two approved dealer identities, one pending dealer identity, and no suspended dealer in the returned snapshot. No production database rows were changed.

The approved Eric Kamau record agrees across `users`, `dealers`, and `dealer_verifications`. Therefore the restricted dashboard is not explained by the stored approval values; it is consistent with the deployed `/auth/me` projection falling into its lookup-error fallback, or the browser retaining a stale authentication projection.

## Source findings

1. `backend/controllers/authController.js` performs a canonical Supabase lookup for `dealers.approved/is_suspended` and `dealer_verifications.verification_status` when serializing a dealer login or `/auth/me` response.
2. On lookup failure, the previous code reported the dealer as `pending`. That conflated a real pending application with an infrastructure/schema/query failure and caused the frontend to show the private-draft banner.
3. `src/pages/dealer/dashboard/DealerDashboard.tsx` used that projection to choose between all existing dealer navigation and the restricted pending-dealer navigation.
4. The source already contains 15 existing dealer destinations: overview, inventory, leads, pipeline, customers, auctions, banking/payouts, inspections, escrow, finance, team, analytics, reputation, marketing and settings.
5. `backend/services/dealerApprovalGate.service.js` is the shared approval predicate used by listing publication, dealer command centre, organization access and webhook paths. It requires an approved dealer profile, approved user status, active account access, and—when a verification row exists—an approved verification state.
6. `backend/middleware/dealerVerification.js` explicitly supports private draft inventory for pending dealers and rejects public publishing through the shared approval/database guard. Restricted accounts do not receive draft access.
7. Existing dealer API clients and route modules are retained; this correction does not create replacement routes or duplicate dashboard features.
8. Broker, `individual_seller`, and personal `user` roles are not subject to dealer approval projection. Their existing role/capability paths remain separate.

## Corrections prepared in source

- Authentication projection failures now return `dealerApprovalStatus: unavailable`, `dealerVerificationStatus: unavailable`, `dealerCanPublish: false`, and `dealerApprovalProjectionAvailable: false` rather than incorrectly labelling the application pending.
- Successful canonical database projection marks `dealerApprovalProjectionAvailable: true` and returns the database-derived approval state.
- The dealer dashboard now trusts the server approval projection. It no longer infers dealer approval from `users.status` alone when the server projection is absent.
- The UI distinguishes a genuine pending application from an unavailable approval lookup. Lookup failure remains fail-closed, but it no longer tells the dealer that an application is pending or that onboarding is incomplete.
- The full approved-dealer navigation and the pending-only overview/inventory/settings navigation remain based on the same existing navigation definitions.
- The legacy dealer dashboard was aligned to the same explicit projection rule.
- Type definitions now include the explicit `unavailable` projection state.

## Route and permission coverage

Existing dealer API client/route pairs were checked for leads, customers, auctions, finance, inspections, team, reputation and analytics. The shared approval-gate validators also check customer/CRM access, pipeline, webhook operations, command-centre data, pending private inventory, and publication gating. Staff-level actions remain subject to their existing dealership permissions; approval does not bypass team permissions.

## Validation run

| Validation | Result |
|---|---:|
| Dealer approval/business access | 18/18 PASS |
| Pending dealer onboarding read/write boundary | 3/3 PASS |
| Dealer workspace navigation | 16/16 PASS |
| Authentication/navigation convergence | 5/5 PASS |
| Media delivery and gallery count regression | 12/12 PASS |
| Backend auth controller JavaScript syntax | PASS |
| Approval gate JavaScript syntax | PASS |

These are source-level contract/regression scripts. Full Vitest/Jest, TypeScript typecheck, production frontend build, authenticated HTTP tests against Render, browser tests, and end-to-end tests against real dealer/broker/individual accounts have not been run in this workspace because project dependencies and live authenticated sessions are unavailable.

## Release status and required production verification

**Prepared source correction only — not deployed.** No production database rows, permissions, migrations, or approval records were changed.

After merging into the existing repository:

1. Install dependencies with the repository's lockfile (`npm ci`).
2. Run `npm run validate:dealer-approval-business-access`, `npm run validate:dealer-onboarding-readonly-draft`, `npm run validate:dealer-workspace-navigation`, and `node scripts/validate-dealer-auth-navigation-convergence.mjs`.
3. Run `npm run typecheck` and `npm test`, then `npm run build`.
4. Deploy backend to Render first. Check Render logs for `Dealer approval projection lookup failed` and inspect `/api/v1/auth/me` for Eric Kamau. Expected: `dealerApprovalStatus: approved`, `dealerVerificationStatus: approved`, `dealerCanPublish: true`, `dealerApprovalProjectionAvailable: true`.
5. Deploy frontend to Vercel after the backend projection is verified.
6. Browser-test approved dealer, pending dealer, rejected/suspended dealer, broker, individual seller, and personal user. Confirm both navigation visibility and direct API authorization.

If Render still logs a projection failure, do not unlock the UI by trusting `users.status` alone. Resolve the exact Supabase query/configuration error from the log and retest.
