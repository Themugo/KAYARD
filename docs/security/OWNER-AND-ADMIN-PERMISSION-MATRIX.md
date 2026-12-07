# Owner and Admin Permission Matrix (Phase B, PROPOSED)
Extends `OWNER-VS-ADMIN-PERMISSION-MATRIX.md` and the E1 registry `backend/config/adminPermissions.js`. "-" = not permitted. Roles: Owner (platform owner, verified email), Super Admin, Administrator, Specialist reviewer, Read-only staff, Account owner (the dealer themselves).

| Action | Account owner | Owner | Super Admin | Administrator | Specialist | Read-only |
|---|---|---|---|---|---|---|
| Create/edit own draft application | yes | - | - | - | - | - |
| Submit / resubmit | yes | - | - | - | - | - |
| Withdraw own application | yes | - | - | - | - | - |
| Reset own application for reapplication | yes | - | - | - | - | - |
| Request deletion of own account | yes (re-auth) | - | - | - | - | - |
| Delete / hard-delete a dealer account | - | - | - | - | - | - (no actor; retention process only, P-6) |
| Approve / reject dealer verification | - | yes | per grant | per grant | per grant | - |
| Request corrections | - | yes | yes | yes | yes | - |
| View applications, documents, history | own | yes | yes | yes | assigned | yes (no document content) |
| Publish a new policy version | - | yes (re-auth + reason) | - | - | - | - |
| Change decision-authority grants | - | yes | - | - | - | - |
| Suspend / ban account | - | yes | yes (reason) | request only | - | - |
| Ban-lift or reinstate | - | yes | yes (second reviewer, P-7) | - | - | - |
| Moderate listings | - | yes | yes | per grant | per grant | - |
| Approve dealer suspension request | - | yes | any Super Admin (existing OD-3) | - | - | - |
| Manage admin staff | - | yes | limited (never last Super Admin) | - | - | - |

Rules: backend-only enforcement through one `requireAdminPermission(permission)` check; every row maps to a named permission; a failure returns a structured error (code, status, human message, next action, request id). Last active Super Admin cannot be demoted, suspended, or deleted. High-risk actions (policy publish, grant change, ban-lift, staff elevation) need recent re-authentication and a reason. Current gap: the registry exists but is wired to none of the 47 write routes (SRC).
