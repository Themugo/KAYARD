# First dealer go-live checklist

Order matters. Steps 1 to 3 are read-only checks; step 2's apply scripts need owner authorisation.

1. **Database readiness (read-only).** Run `runbooks/FIRST_DEALER_READINESS_READONLY.sql` on the hosted project. Every row must say `ok = true`.
   - Signup rows false: apply the onboarding chain (`ONBOARDING_V3_2_APPLY_ORDER_NEEDS_AUTHORIZATION.sql`).
   - Featuring rows false: run `FEATURED_CAMPAIGNS_1..3` (preflight, apply, post-verify). Featuring is not needed for the first dealer to sign up and list.
   - "approved admin/superadmin account exists" false: create/approve the owner account first, otherwise nobody can approve the dealer.
2. **Optional hardening.** Run `ONBOARDING_V3_3_POSTVERIFY_READONLY.sql`. If only `no anon/authenticated DML on user_auth` is false, RLS still blocks all rows; apply `REVOKE ALL ON public.user_auth FROM anon, authenticated;` (the backend uses the service role).
3. **Backend environment (Render).** Set and confirm: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, `REDIS_URL`, `FRONTEND_URL`, and the email sender `BREVO_API_KEY`, `BREVO_FROM_EMAIL`, `BREVO_FROM_NAME`. Keep `REQUIRE_EMAIL_VERIFICATION` on; verification and invitation emails depend on Brevo. Then open `/health/deep` as admin.
4. **Policy (Admin Settings).** Defaults: dealer applications open (`self_onboarding`), dealer decisions and listing decisions are `owner_only`. Only the owner can approve the dealer and, until changed, their listings. Change to `admins` if regular admins should decide.
5. **Dry run with a real inbox.** Register a dealer account with an address you control, verify the email, complete onboarding, submit the application, approve it as the owner, then publish a test listing and confirm it appears. Delete or archive the test records afterwards.
