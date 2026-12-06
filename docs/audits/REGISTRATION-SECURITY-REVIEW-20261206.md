# Registration — independent security review (2026-12-06)
Second pass over the patched code (read as an attacker, separate from patching). Static review plus the tests listed in the certification report.

| Area | Result |
|---|---|
| Rate-limit bypass by varying email | Closed by `registrationIpLimiter` (tested). Residual: botnets with many IPs; mitigated only if the bot challenge is activated. |
| Proxy spoofing | `trust proxy = 1`; a client-supplied `X-Forwarded-For` prefix cannot select a bucket (tested). Residual: if Render/Cloudflare topology changes (extra hop), `req.ip` becomes the proxy → one shared bucket (safe-fail, may over-throttle). |
| Shared networks | 15/h per IP keeps campus/office NAT usable; tunable by env. |
| IPv6 | /56 bucketing via existing `clientIp` (tested). |
| Duplicate-account race | DB unique `users_email_key` exists on hosted; RPC lowercases/trims; normalised unique index missing on hosted (remaining-risks #3). |
| Idempotency replay | Unchanged (HMAC token bound to key+email+role+password); e2e suite passes. |
| Referral duplication | **Open** — H2 awaiting approval; no unique constraint on `referrals.referee`. |
| Unverified access | Login, `protect()` and now **refresh** all gate on the shared policy; production cannot silently disable it (tested). Owner accounts remain exempt from the general gate as before but have their own Gate A. |
| Token replay | Not changed; not re-reviewed beyond e2e suites. |
| Role escalation | App maps to `user|dealer`; DB function (once the migration is applied) rejects everything else; schema enum still *accepts* `individual_seller` input for backward-compatible mapping only. |
| Phone bypass | Server-side canonicalisation; dealers require phone; no uniqueness requirement added (not an existing rule). |
| Enumeration | Registration 409 retained (accepted, documented); login/forgot/resend already uniform. |
| New attack surface | Bot challenge: off by default; when on, fails closed; token not logged; provider errors log a short reason only. Refresh limiter counts only failures, so a victim's valid renewals cannot be throttled by an attacker (keyed per IP; a shared-NAT attacker could throttle other users' *failed* refreshes only). |
| Secrets in logs | None added. Reports contain no secrets. |
| Missing audit events | Registration success has no dedicated audit-log row (only logs); not added. |

## L4 — other registration-like workflows (route-level read only; no changes made)
| Workflow | Route / auth / limits observed | Status |
|---|---|---|
| Inspector application | `POST /api/inspector-applications/apply` — `optionalAuth`, `createLimiter`, zod body validation; review/approve/reject need `protect` + `reviewerOnly`. | Reviewed (route); controller not read |
| Owner invitation | `/api/owner-access` mounted behind `authLimiter`, token-gated preview/accept (limiter `invitationLimiter` exists) | Reviewed (mount only) |
| Auction bidder registration | `/…/:id/registration*` all `protect`ed; identity comes from the signed-in account | Reviewed (route only) |
| Phone OTP | `POST /api/auth/verify-phone` — `protect` + `otpLimiter` | Reviewed (route only) |
| Dealer / garage / inspection business applications | Not examined (dealerRoutes, professionals) | NOT TESTED |
No creation of a second identity system was found in the reviewed routes; the personal-account model is preserved.
