# KAYARD KE — Dealer Authentication, Navigation & Role Regression Audit

**Date:** 12 December 2026  
**Scope:** Existing source snapshot, live Supabase read-only account evidence, dealer navigation, auth projection, route/API wiring and role boundaries.

## Executive result

The live dealer account shown in the supplied dashboard screenshot (Eric Kamau) is approved in the database. Read-only Supabase evidence:

- `users.role = dealer`, `users.status = approved`, `users.access_state = active`, `users.is_banned = false`, `users.deleted_at IS NULL`.
- `dealers.approved = true`, `dealers.is_suspended = false`, `dealers.onboarding_complete = true`.
- `dealer_verifications.verification_status = approved`.

The dashboard source already contains the complete 15-section approved-dealer navigation and a deliberate pending-dealer allowlist (`overview`, `inventory`, `settings`). Therefore the feature definitions were not deleted. The failure was in the authentication projection path: it could silently turn any dealer approval lookup failure into `pending / unknown / cannot publish`, which makes the UI hide the approved dealer's business navigation. The UI restriction was functioning as coded; the server projection did not reliably expose the canonical database state.

## Source corrections

### 1. Canonical authentication projection

`backend/controllers/authController.js` now reads the exact canonical Supabase columns for dealer approval:

- `dealers.approved`, `dealers.is_suspended` by `dealers.user`.
- `dealer_verifications.verification_status` by `dealer_verifications.user`, selecting the latest updated verification row.

The existing `getDealerApprovalProjection` remains the single projection policy. `/auth/me` and login/refresh responses continue to use `serializeAuthUser`; no second auth response format was introduced. Lookup errors remain fail-closed and are now logged with the user id and reason instead of silently disappearing.

### 2. Approval consistency

`backend/services/dealerApprovalGate.service.js` now requires all persisted approval decisions to agree when a verification record exists:

- account status approved;
- account access state active;
- dealer profile approved and not suspended;
- latest verification approved.

A stale `users.status=approved` or an approved verification row paired with `dealers.approved=false` cannot unlock dealer operations. Legacy records without a verification row retain the existing compatibility rule: an explicitly approved dealer profile is required.

### 3. Existing navigation preserved

No dealer feature was removed or recreated. The approved dealer workspace retains all 15 existing destinations:

Dashboard, Inventory, Leads, Pipeline, Customers, Auctions, Payouts, Inspections, Escrow, Finance, Team & Permissions, Reports & Analytics, Reputation, Marketing and Settings.

Pending dealers remain limited to Dashboard, Inventory and Settings. Direct URL navigation to restricted sections still returns to Dashboard. Backend route guards remain authoritative; hiding a menu item is not treated as authorization.

### 4. Non-dealer role isolation

The projection and dealer-specific approval gate do not apply to `broker`, `user` or legacy `individual_seller` identities. Their existing account and workspace flows are left unchanged. `individual_seller` remains a legacy role handled by existing compatibility logic; no new registration role or parallel dashboard has been added.

## Existing operations and API wiring inspected

The existing `src/services/dealerPlatformApi.js` continues to call the existing `/api/dealer-platform/*` endpoints for leads, customers, auctions, finance, inspections, team, reputation, marketing and analytics. The dashboard's section renderers remain in `src/pages/dealer/dashboard/DealerDashboard.tsx`. The canonical route module remains `backend/routes/dealerPlatformRoutes.js`, mounted under `/api/dealer-platform` in `backend/server.js`.

Existing route-level permission and approval middleware remains in place. The audit did not add duplicate endpoints or bypass guards. The existing dealer regression suites cover access gates, dealer isolation, team least privilege, onboarding, inventory lifecycle, dashboard sections and navigation contracts.

## Validation performed

| Validation | Result |
|---|---:|
| Existing dealer approval/business-access contract validator | 18/18 PASS |
| New auth/navigation/role convergence validator | 5/5 PASS |
| Existing media delivery and gallery count contract validator | 12/12 PASS |
| `node --check` on modified backend and validation files | PASS |
| Live Supabase account status inspection | Approved state consistent across all 3 records |

The new convergence validator is `scripts/validate-dealer-auth-navigation-convergence.mjs`. A backend package script was added: `npm run validate:dealer-auth-navigation`.

## Not run / release limitations

- Full Jest/Vitest suites, TypeScript check and production build were not run because dependencies (`node_modules`) are not installed in this extracted workspace.
- No authenticated live HTTP request to the deployed `/api/v1/auth/me` was made; this workspace has no dealer session cookie/token.
- No production database rows, permissions, migrations or deployment settings were modified.
- No Render or Vercel deployment was performed.

## Deployment and acceptance sequence

1. Merge the source corrections into the existing local KAYARD repository without force-pushing or discarding the user's current work.
2. Install dependencies and run the targeted backend tests plus the frontend `DealerWorkspaceNavigation` and dealer dashboard suites, then the full typecheck/build.
3. Deploy the backend to Render first. Confirm `/api/v1/auth/me` returns `dealerApprovalStatus=approved`, `dealerVerificationStatus=approved`, `dealerCanPublish=true` for the approved dealer account.
4. Deploy the frontend to Vercel. Sign out and sign in again or refresh the session so the UI consumes the new server projection.
5. Confirm all 15 approved-dealer navigation destinations appear and load. Confirm pending dealer still sees only Dashboard, Inventory and Settings; rejected/suspended accounts remain blocked. Confirm broker and personal-account flows are unchanged.
6. Run the existing browser journey tests against staging before declaring production release complete.

**Release classification:** Source corrections prepared; not deployed or production-certified.
