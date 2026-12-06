# Registration — remaining risks and owner actions (2026-12-06)

| # | Item | Status | Detail / action |
|---|---|---|---|
| 1 | **H2 referral credit at registration** | OWNER APPROVAL REQUIRED | No code changed. See impact assessment in the implementation report (section "H2"). |
| 2 | Migration `20261206090000_register_identity_retire_individual_seller.sql` | NOT APPLIED / SQL NOT EXECUTED | No Postgres in the workspace; `ci/db-journeys` not run. Covered by static contract tests and the fake PostgREST only. Review, then apply via your normal controlled process; run the read-only verification block at the file's end. |
| 3 | Hosted lacks `uq_users_email_normalized` | OWNER ACTION | Hosted only has `UNIQUE(email)`. The RPC lower/btrims the email so new rows are normalised, but pre-existing mixed-case duplicates are not prevented. Review `20260930112000_identity_email_normalization.sql` (check for existing case-duplicates first with a read-only query), then apply. |
| 4 | Hosted migration history stops at 20260922 | OWNER ACTION | The registration function was applied outside tracked history. Reconcile history deliberately; do not `db push` blindly. |
| 5 | Rate-limit store is process-local | ACCEPTED (single instance) | Correct on the current single Render instance. If the API is scaled to >1 instance, limits become per-instance; add a Redis store (`rate-limit-redis`) first. |
| 6 | Bot challenge not active | OWNER ACTION | Gate is coded and OFF. To activate: choose provider (Cloudflare Turnstile adapter included), set `BOT_CHALLENGE_MODE=enforce`, `BOT_CHALLENGE_PROVIDER=turnstile`, `BOT_CHALLENGE_SECRET`; and add the widget to `OnboardingFlow.tsx` sending `botChallengeToken`. Frontend widget NOT implemented (no site key/provider decision). Startup refuses `enforce` without provider+secret. |
| 7 | Duplicate-email 409 retained (M2) | DECISION RECORDED | The frontend, the Idempotency-Key replay contract (409 for a different payload on an existing email) and support flows depend on it. Removing it would be an API-contract change. Mitigated by the new per-IP sign-up cap and the existing per-account limiter. Revisit if enumeration becomes a priority. |
| 8 | Verification email is still fire-and-forget (M5) | ACCEPTED | By design (covered by test "does not block or roll back registration when email delivery fails"; resend exists and is rate-limited; delivery failures are logged with user id, no token). No outbox exists to reuse; adding one is a separate change. |
| 9 | Stale test `stage5e1BrevoAdapterRetry` | FAILED (pre-existing) | Expects `noreply@kayad.space`; code now defaults to `no-reply@kayard.co.ke` (your email/domain commit). Not caused by this work; update the test expectation when you confirm the sender. |
| 10 | Stray `backend/.wtest` (0 bytes) | OWNER ACTION | Created by me to test write access; this session cannot delete. Delete it. |
| 11 | Frontend full test suite / production build / ESLint / E2E | NOT TESTED | Only registration/onboarding/context tests and `tsc --noEmit` were run. |
| 12 | Other registration flows (L4) | PARTIALLY ASSESSED | See security review. Dealer/inspector/owner-invite/auction/OTP controllers were not changed. |
| 13 | Existing `individual_seller` accounts | UNCHANGED | Intentional. |
