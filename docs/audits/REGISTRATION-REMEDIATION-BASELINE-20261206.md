# Registration remediation — baseline (2026-12-06)

## Project state (inspected before any change)
- Directory `C:\Users\hp\Desktop\KAYARD-KE`, branch `r18-mobile-nav-closure-v2`, HEAD `ec490256a` ("consolidate KAYARD email, domain and reliability updates").
- `git status`: **no tracked modifications**. Untracked (left untouched): `FIX-KAYARD-EMAIL-CORRECTIONS.ps1`, `FIX-KAYARD-EMAIL-FINAL.ps1`, `FIX-KAYARD-REGISTRATION-COMBINED-EMAIL.ps1`, `backups/`, `email-registration-search.txt`, `email-sending-search.txt`.
- Work was done in a scratch copy (no `node_modules`, `.git`, `dist`, `backups`) because the project's Windows `node_modules` cannot run in the Linux workspace; only the files listed in the implementation report were copied back. No git command that changes state was run.

## Implementation facts established (source-verified)
| Topic | Finding |
|---|---|
| Entry | `backend/server.js` mounts `app.use("/api/auth", authLimiter, authRoutes)` (line ~843); `app.set("trust proxy", 1)`. |
| Register route | `POST /register` → `registrationLimiter` (key `ip:email`, 8/15 min) → `validateAuth` (zod) → `validateResponse` → `register()`. A test (`registrationContract.test.js`) deliberately forbids per-route `authLimiter` on `/register` and `/login` (it is applied at the mount). |
| Rate-limit store | `express-rate-limit` default in-memory store; `REDIS_URL` is required in production but the limiters do not use it. Deployment is one Render free-plan instance (`render.yaml`). |
| Verification policy | Three inline copies of `REQUIRE_EMAIL_VERIFICATION` / `BREVO_API_KEY` logic (`authController.js` ×2, `middleware/auth.js`). `refresh` had no verification gate. |
| Production env | `utils/env.js::validateEnv` already required `BREVO_API_KEY`, `BREVO_FROM_EMAIL`, `REDIS_URL`, and ≥32-char `JWT_SECRET`/`REFRESH_TOKEN_SECRET`/`SESSION_SECRET`, HTTPS URLs. No placeholder/entropy check. `render.yaml` did not set `REQUIRE_EMAIL_VERIFICATION`. |
| Referral | `register()` creates a `credited` Referral and `$inc`s credits (500 KES default) in a detached async block right after the 201. Table `referrals` has only non-unique indexes on `referrer`/`referee` (check-then-insert race). Statuses: `pending|credited|expired`. Admin routes list and credit referrals (`adminRoutes.js` `/referrals/:id/credit`). |
| Phone | zod `z.string().trim().max(40).optional()`; controller `formatPhone(x) \|\| x` stored garbage as given. UI requires phone for non-personal roles; backend did not. |
| Names | `name: z.string().min(2).max(100)` without trim. |
| RPC | Hosted and local `kayard_register_identity_atomic` accepted `individual_seller`. |
| Tests present | `tests/registrationFlow.e2e`, `registrationSafety.e2e`, `regression/dealerRegistrationPending.e2e`, `registrationRepair.e2e`, `validation/{auth.schema,registrationContract,registrationPrivilegedRoles}`, `regression/stage4IdentityLifecycle`, frontend `src/__tests__/onboarding/*`. |

## Baseline test results (scratch copy, before changes)
- `validation/{auth.schema,registrationContract,registrationPrivilegedRoles}`: 3 suites, 54 tests PASS.
- Registration e2e (4 suites): 34 tests PASS (after completing dependency install).

## Hosted database (read-only, project `ubvgixwhfybbyjuvxboj`, verified it is "KAYARD KE")
- `list_migrations`: ends at `20260922060457`; no October–December migrations recorded.
- `kayard_register_identity_atomic(p_name, p_email, p_role, p_phone, p_business_name, p_location, p_referred_by uuid, p_password_hash, p_email_verify_token, p_email_verify_expire)` **exists**, SECURITY DEFINER, `search_path=public`, `anon`/`authenticated` cannot execute, `service_role` can. Definition text equals the body of `20261122200000_restore_register_identity_atomic.sql` (inserts `users` + `user_auth`, `RETURN to_jsonb(v_user)`); not a placeholder.
- Trigger `trg_sync_dealer_profile_from_user` present; tables `users`, `user_auth`, `dealers`, `inspector_applications`, `referrals` present.
- Unique `users_email_key` on `email` present; **`uq_users_email_normalized` (lower(btrim(email))) is NOT present**.
- `users_role_check` still admits `individual_seller` (needed for legacy rows).
