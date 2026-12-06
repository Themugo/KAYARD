# Registration remediation — implementation report (2026-12-06)
Nothing committed, pushed, deployed or applied. No production data touched. Referral behaviour unchanged (H2 awaits approval).

## Files changed / added
| File | Reason | Before → after |
|---|---|---|
| `backend/utils/emailVerificationPolicy.js` (new) | H3 single source of truth | Three inline copies keyed on `BREVO_API_KEY` → one function. Production: **always required** (only `REQUIRE_EMAIL_VERIFICATION=false` **plus** `ALLOW_UNVERIFIED_EMAIL_IN_PRODUCTION=true` relaxes it). Non-production: flag wins, else follows provider availability (unchanged). |
| `backend/controllers/authController.js` | H3 | `requiresEmailVerification()` and login use the policy; **refresh now refuses unverified accounts** (`403 AUTH_EMAIL_NOT_VERIFIED`), matching login/`protect()`. |
| `backend/middleware/auth.js` | H3 | `protect()` uses the policy. |
| `backend/utils/env.js` | H3/L3 | Production startup now also fails on placeholder/low-entropy JWT/refresh/session secrets, `REQUIRE_EMAIL_VERIFICATION=false` without the explicit override, and `BOT_CHALLENGE_MODE=enforce` without provider+secret. Existing checks (missing/short secrets, Brevo key, HTTPS) unchanged. |
| `render.yaml` | H3 | Adds `REQUIRE_EMAIL_VERIFICATION: "true"`. (Live Render settings not touched; the owner must confirm the dashboard value if it was set manually.) |
| `backend/middleware/rateLimiter.js` | H1, M7 | Adds `registrationIpLimiter` (key = client IP only, IPv6 bucketed /56; default 15 / 60 min; `REGISTRATION_IP_RATE_LIMIT_MAX`, `REGISTRATION_IP_RATE_LIMIT_WINDOW_MIN`; 429 with `Retry-After` and `retryAfterSeconds`) and `refreshLimiter` (counts **failed** refreshes only; default 30 / 15 min). |
| `backend/routes/authRoutes.js` | H1, M7 | `/register`: `registrationIpLimiter → botChallenge → registrationLimiter(per account) → validateAuth …`. `/refresh`: `refreshLimiter` first. `authLimiter` stays at the `/api/auth` mount. |
| `backend/middleware/botChallenge.js` (new) | H1 | Provider-neutral gate, **off by default**; Turnstile adapter; fails closed (503) when enforced but unconfigured/unreachable; test hook for a fake verifier. |
| `backend/utils/phoneNormalization.js` (new), `backend/validation/auth.schema.js` | M1, M3 | Name trimmed before length checks (whitespace-only rejected). Phone: Kenyan (07/01/254/+254, separators allowed) → `2547XXXXXXXX` (existing consumer format, unchanged); international must be `+` E.164 (8–15 digits); garbage and punctuation-only rejected; optional for personal accounts; **required for dealers** on the backend. |
| `supabase/migrations/20261206090000_register_identity_retire_individual_seller.sql` (new) | M6, M1 | Forward-only `CREATE OR REPLACE` of the RPC, same signature/grants: roles limited to `user|dealer` (SQLSTATE 22023 otherwise), name ≥2 chars after trim. No data modified. **Not applied.** Rollback: re-apply `20261122200000`. |
| `src/components/onboarding/validation.ts` | M4 | New `isValidRegistrationPhone` mirroring the backend, password max 128, clearer phone message. |
| Tests | see below | |

## Tests created / updated
- New `backend/tests/registrationRemediation/registrationRemediation.test.js` (≈70 tests): verification-policy matrix, production env validation, names, phones (shared fixture), IP limiter (many emails/one IP, 429 + Retry-After, other network unaffected, spoofed `X-Forwarded-For`, IPv6 /56), route wiring, refresh failure limiter, bot-challenge gate, migration static contract.
- New `backend/tests/fixtures/registrationPhoneCases.json` (shared by backend jest and frontend vitest) and `src/__tests__/components/onboarding/registrationValidationParity.test.ts` (25 tests on the submitted form payload).
- Updated (assertion intent preserved, fixtures aligned to new contract): dealer fixtures now include a phone (`registrationFlow.e2e`, `dealerRegistrationPending.e2e`, `auth.schema`, `registrationContract`, `registrationPrivilegedRoles`); `REGISTRATION_IP_RATE_LIMIT_MAX` raised inside the in-process e2e suites so the new aggregate limiter does not throttle them; `fakePostgrest.js` mirrors the new RPC rules; `stage4IdentityLifecycle` now asserts the **intentional policy change** (final RPC allowlist `user|dealer`, new migration listed).

## Per-finding outcome
| Finding | Outcome |
|---|---|
| H1 | Corrected and tested (limiter layering, headers, IPv6, spoof). Bot challenge: interface + adapter built, **not activated** (no provider/keys, no frontend widget). Storage: in-memory, valid for the single instance. Router-level `authLimiter` mount verified in source. |
| H2 | **OWNER APPROVAL REQUIRED** — assessment below, no change made. |
| H3 | Corrected and tested. Correction to the audit: production startup already refused to boot without `BREVO_API_KEY`; the real gap was an implicit policy and an ungated refresh. |
| H4 | Verified read-only (baseline report). Hosted RPC is the real function. Hosted lacks the normalised-email unique index. |
| M1, M3 | Corrected and tested. |
| M2 | Assessed; 409 retained deliberately (remaining-risks #7). |
| M4 | Corrected for phone/password-max/name; email regex differences remain (frontend regex is slightly looser than zod `.email()`; backend remains authoritative). |
| M5 | Assessed; no change (remaining-risks #8). Verified: tokens are SHA-256 hashed at rest, expire in 24 h, logs carry user id only. |
| M6 | Migration written, statically tested, **not applied/executed**. |
| M7 | Corrected and tested. |
| L1 | `backend/lockout.clearAllAttempts())` is a 0-byte accidental file (a shell paste of the code `lockout.clearAllAttempts()`); the only textual reference is the code line in `tests/stage5c/ipKeyingAndThrottling.test.js`, not the file. **Not deleted** (deletion not permitted in this session; owner can remove it). |
| L2 | Not modified. Not inspected for secrets (no scan of `backups/`, `logs/`, `.env*` run). `.gitignore` unchanged. |
| L3 | Corrected (placeholder/entropy/short/missing checks; production-only; tests do not need production secrets). |
| L4 | See security review. |

## H2 — Referral impact assessment (for approval; no code changed)
Current behaviour: in `register()`, after the 201 is built, a detached task creates a `Referral` with status `credited` (500 KES, `REFERRAL_BONUS_KES`) and `$inc`s `credits`, `referralEarnings`, `referralCount` on the referrer. Verification is not required. The `referrals` table has only non-unique indexes on `referee` → the "already credited?" check-then-insert is racy.

Proposed rule (recommended): create the referral as `pending` at registration (no credit); credit **once**, atomically, when the referee verifies email.
- **Existing users:** already-credited referrals and balances are untouched. Nothing is reversed.
- **Pending referrals:** none exist today by this path (all are written `credited`). After the change new ones start `pending`; unverified referees past a window (e.g. 30 days, owner to choose) become `expired` (statuses already exist).
- **Failed verification:** stays `pending` → `expired`; no credit.
- **Duplicates / concurrency:** add a DB unique constraint on `referrals(referee)` (forward-only migration; pre-check for existing duplicate referees with a read-only query first) and one SQL function that, in one transaction, locks the pending row, flips it to `credited`, inserts an auditable record and increments the referrer — idempotent on repeat verification calls.
- **Eligibility:** keep self-referral (normalised email) and banned/deactivated-referrer checks; re-check the referrer at credit time.
- **Reversals/admin:** the existing admin credit endpoint (`/referrals/:id/credit`) must call the same function so there is one money path; reversals stay an admin action with an audit entry.
- **Customer-facing text:** any copy promising an instant bonus must change to "after your friend verifies their email" (not located in this pass).
- **Data-integrity risk:** touches referrer balances → needs your approval before implementation, and a disposable-DB test for the concurrency case.

Decisions needed: (1) approve "credit after email verification"; (2) expiry window; (3) whether `credits` is spendable money (then reversal policy must be defined).
