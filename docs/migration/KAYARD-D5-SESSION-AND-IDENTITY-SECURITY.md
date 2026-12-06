# KAYARD D5 — Session and Identity Security
## What current HEAD does (source, backend/middleware/auth.js, authController.js)
- Access tokens carry `tokenVersion` and `sessionId`. Each protected request re-reads security state fresh (`isBanned`, `deactivatedAt`, `deletedAt`, role, permissions) and compares `decoded.tokenVersion` with `UserAuth.tokenVersion`; a mismatch or revoked refresh-token session returns 401 [S].
- Refresh checks `tokenVersion` and rotates tokens (`authController.js` ~lines 699-717) [S].
- Bans block per request (403 "Account suspended"), but the block exempts owner identities (`isOwnerUser`) [S].
- Whether `users.status = 'suspended'` (the state set by the admin executor) is enforced by the same middleware: **not confirmed** — only `isBanned`, `deactivatedAt`, `deletedAt` were seen [U].
## Correction to D4 wording
D4 noted that the hosted identity executor does not touch `token_version` or refresh tokens [S, confirmed on preserved body] and said middleware behaviour was untested. D5 source reading shows per-request security re-reads for banned/deactivated/deleted accounts, so a banned account loses API access immediately even without token revocation. That is source-only; no end-to-end test was run. Contradiction preserved: the database-level executor itself provides no revocation.
## Requirements
| Surface | Requirement | Bound |
|---|---|---|
| Access tokens | Rejected when user is suspended/banned/deactivated/deleted or tokenVersion differs | immediate (per request), no cache for security fields |
| Refresh tokens / sessions | Delete or revoke all sessions for the user in the same transaction as the status change; bump tokenVersion | immediate |
| Remembered devices | Revoke device records at the same time | immediate |
| Password reset / account recovery | Refuse for banned accounts; allow suspended accounts only to self-reactivate if policy permits (DEC-G2); reset invalidates all sessions | immediate |
| API authentication (service-to-service) | Service identities are separate from users; suspension of a user never disables a service key; service keys rotated on staff exit | n/a |
| Privileged sessions (admin/superadmin) | Shorter TTL (recommend 30 min idle, 8 h absolute), re-auth for financial control changes, MFA required | bounded 30 min |
| Owner exemption | Owner identity exemption from the ban check is a lockout-prevention measure; keep it but require verified owner (`isUnverifiedOwner` gate already exists) and log every owner request after a ban of that identity | n/a |
## Implementation shape
`kayad_identity_set_status(target, new_status, actor, request_id)` SECURITY DEFINER: authority check (admin matrix), then UPDATE users, bump `token_version`, delete `refresh_tokens`/sessions, delete remembered devices, insert audit event, all in one transaction. The admin executor calls it; no other path writes `users.status/is_banned`. A trigger on `users` for status/ban changes also bumps `token_version` as a safety net.
## Registration remediation compatibility
Registration remediation work (the 17 modified files and `kayad_register_identity_atomic`, present on hosted with service_role ACL [M]) is not touched. New functions only add revocation; no change to user ids, roles, identities or auth history. No new identity model is introduced. Compatibility tests: NOT RUN.
