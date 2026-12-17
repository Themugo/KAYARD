# KAYARD Personal Account Identity Consolidation — Implementation Record

Date: 2026-12-12
Supabase project: `ubvgixwhfybbyjuvxboj`

## Canonical identity model

- `user`: one Personal Account with both buying and private-selling capabilities.
- `dealer`: separate business identity, subject to its existing dealer application and approval workflow.
- Existing platform staff roles remain separate and retain their existing permission mappings.
- `buyer_id`, `seller_id`, `buyer_user_id`, buyer/seller transaction actor labels and historical audit data remain transaction semantics, not account types.

## Live database changes applied

Migration: `20261212120000_personal_account_identity_consolidation`

- Normalized the one existing `individual_seller` account in `public.users` to `user`, preserving its UUID and all foreign-key references.
- Reconciled `public.profiles.role` to the authoritative `public.users.role` for existing profiles. This also corrected the observed Super Admin profile mismatch without changing the `users.role` or staff grants.
- Removed `individual_seller` and `broker` from `users_role_check` and `profiles_role_check`.
- Rewrote deployed SQL function role predicates where the recognized exact role checks could be safely converted to the `user` personal identity or dealer-only business identity.
- Confirmed the live RLS policy catalogue had no policies containing `individual_seller` or `broker` role predicates; the migration contains an assertion to stop if such policies exist.

Post-migration live role counts:

| Table | Role | Count |
|---|---|---:|
| users | user | 4 |
| users | dealer | 3 |
| users | superadmin | 1 |
| profiles | user | 4 |
| profiles | dealer | 3 |
| profiles | superadmin | 1 |

The previous Purity account UUID `63213702-fc37-426f-b6d5-b59a4d5de284` remains unchanged, is now `user` in both tables, and still owns one vehicle listing. No user, profile, listing, offer, escrow or audit row was deleted.

## Source changes prepared

- Removed retired personal seller and broker roles from canonical backend role hierarchy and permission maps.
- Personal `user` is the only personal identity; seller access is evaluated through the existing personal selling capability service.
- Dealer-only middleware no longer treats a personal account as a dealer or general seller role.
- Personal dashboard and navigation now use the one `user` identity and keep buying and selling sections together.
- Public registration validation and controller accept only `user` or `dealer`.
- Personal listing, lead, escrow eligibility, seller capability, announcement audience, admin listing filters and account capability projections were updated to the unified role model.
- Dealer approval remains a dealer-only decision; personal selling is not an account approval decision.
- Buyer/seller transaction columns and transaction actor values were not renamed.

## Validation completed

- `node --check` passed on the changed backend JavaScript modules.
- `node scripts/validate-personal-account-identity-consolidation.mjs`: 8/8 source contract checks passed.
- Live database post-migration role counts and both role constraints were read back and verified.
- Live profile/user role parity was verified.
- Existing normalized personal account's UUID and owned listing count were verified.

## Validation not completed

This workspace has no `node_modules`; therefore the full Vitest suite, TypeScript check and production Vite build were not run. No browser login/session test was run against production, and no real purchase or sale was created. The same-UUID buying-and-selling scenario in the validation script is a contract-level identity invariant, not a completed end-to-end marketplace transaction.

## Important remaining source/deployment work

This archive is a prepared source snapshot, not a production deployment. Render and Vercel have not been deployed from this archive. A small number of historical comments, tests and dead compatibility text still mention retired names; they are not canonical roles, but should be reconciled in the next test maintenance pass. Two live SQL function definitions still contain the legacy string in non-role/compatibility text; their active role predicates were inspected and now use the canonical personal role. A complete test-suite run and browser acceptance test must precede production deployment.

## Deployment order

1. Install dependencies using the lockfile (`npm ci`).
2. Run `npm run validate:personal-account-identity-consolidation`, `npm run lint`, `npm test`, and `npm run build`.
3. Review failures in older role-matrix tests; update expectations to canonical `user` without weakening dealer/staff negative tests.
4. Deploy backend to Render and verify `/api/v1/auth/me`, personal listing creation, personal buying endpoints, dealer restrictions and staff authorization.
5. Deploy frontend to Vercel only after backend verification.
6. Browser-test one personal account buying and selling using the same user UUID; test dealer pending/approved states and each staff role's existing permissions.
