# KAYARD Dealer Onboarding Loop Repair — 10 December 2026

## Confirmed root causes

1. `src/utils/authRoutes.ts` sent every dealer whose `user.status !== 'approved'` to `/dealer/onboarding` after login. This conflated verification approval with onboarding completion. A dealer with a successfully submitted application and pending admin review was therefore sent back to the setup form on every login.
2. `src/pages/dealer/DealerOnboarding.jsx` used only the transient `?complete=1` query string to render the submitted/under-review state. After refresh or a new login, the query string was absent and the component rendered the business setup form again, even if the dealer row had `onboardingComplete: true`.
3. The dealer sidebar called the link `Onboarding`, even for an already-submitted application, which reinforced the impression that setup was incomplete.

## Source corrections

- Dealer post-authentication now lands on `/dealer` for both approved and pending dealer accounts. Pending dealers have access to their dealer workspace; approval-sensitive operations remain governed by the existing server-side authorization and entitlement checks. An explicit validated `next` destination is still respected.
- The onboarding page now loads the dealer profile and owner application history from the server. It derives submitted/approved/rejected state from persisted dealer/application/verification data, not from a URL flag.
- The page waits for the authoritative status read before rendering the editable onboarding form, preventing the setup form from flashing while status is still being checked.
- The transient `?complete=1` route remains supported as a post-submit convenience, but it is no longer the source of truth.
- The pending dealer sidebar link is now labelled **Application status**.

## Files changed

- `src/utils/authRoutes.ts`
- `src/pages/dealer/DealerOnboarding.jsx`
- `src/components/layout/DealerSidebar.tsx`
- `src/__tests__/utils/authIntent.test.ts`
- `src/__tests__/pages/dealerOnboardingTruth.test.jsx`

## Verification performed

Passed:
- `scripts/validate-explicit-auth-flows.mjs` — 19/19
- `scripts/validate-registration-onboarding-e2e-contract.mjs` — 14/14
- `scripts/validate-dealer-onboarding-readonly-draft.mjs` — 3/3
- `scripts/validate-dealer-verification-onboarding.mjs` — script exited successfully; it printed 12/11, so its count output is anomalous and is not treated as a clean test count.

Not run:
- Full Vitest suite, TypeScript/lint, and Vite production build. The ZIP has no installed `node_modules`, and the available Node runtime is v22.16.0. The repository's documented minimum runtime should be checked before full build/test.
- Live login/browser/database acceptance. No production credentials or live runtime access were supplied.

## Expected corrected journey

`Dealer completes business onboarding → server persists onboardingComplete + verification/application submission → logout → login → /dealer workspace (not setup form) → Application status shows submitted / awaiting admin review → admin decision remains separate → approved-only features remain protected by backend authorization.`

No dealer approval was performed and no security/permission checks were bypassed.
