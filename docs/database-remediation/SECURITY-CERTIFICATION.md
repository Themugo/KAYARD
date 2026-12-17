# SECURITY-CERTIFICATION (2026-12-14) — status: NOT CERTIFIED
## VERIFIED (executed)
* No real secrets in tracked files: pattern scan (JWT, sk_live, private keys, DB URLs with passwords) hits only regex definitions in gitleaks/validators and a `postgres:***@db.[PROJECT-REF]` placeholder in a runbook.
* Hosted advisors: 143 INFO rls_enabled_no_policy (RLS on, deny-all for anon/authenticated by design); 12 WARN function_search_path_mutable — all 12 identified (SECURITY INVOKER, non-extension) and a fix migration prepared (SEC-01); 1 WARN btree_gist in public. Nothing changed on hosted.
* Role model on hosted: users/profiles role CHECK admits only user, dealer and staff roles.
* Backend security suites (tests/security 135, escrow 369, auth, validation, regression 3,266): 0 failed (local, mocked persistence).
## NOT DONE / UNVERIFIED (each needs staging or credentials)
Cross-account/cross-dealer isolation on a real DB; dealer-team escalation on real DB; CSRF/rate-limit against a running stack; upload security with real Cloudinary; dependency audit result (needs registry audit endpoint: run `npm audit` in CI — now enforced in deploy.yml); backup restoration rehearsal; SQL privileged-function grant review beyond the 12 + the migration-level revoke migrations (verified only by local replay `not callable by anon/authenticated`).
