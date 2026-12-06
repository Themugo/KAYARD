# KAYARD D5 — Administrative Governance Authority Matrix
Evidence: D4 A1/A2/A3 [R] admin can suspend/ban a superadmin and peer admins through `users.manage` (`kayad_admin_execute_identity_action`, no approval, only self-disable and last-superadmin *demotion* guarded: DEF-D3-04 [S]). A4 self-ban blocked [R]. A5 superadmin can ban a superadmin [R]. A6 (all superadmins banned) inconclusive [U]. A10-A12 roles.manage is superadmin-only, needs approval, no self-approval [R-pass]. No migration source exists for the hosted admin control plane (`admin_control_registry`, `admin_control_state`, `admin_action_requests`, `kayad_admin_*`) [M].
## Roles
Superadmin; Admin (platform staff); Institutional administrator (inspection company / garage organisation, scoped to its `kayad_org_context`); Business organisation administrator (dealership owner/manager, scoped to own dealer team); Ordinary user; System service (service_role + named service identity). Owner (Stage 5B owner membership) is a governance role above superadmin for recovery only.
## Authority matrix (proposal; owner approval DEC-G1)
| Capability | Superadmin | Admin | Institutional admin | Business org admin | User | System service |
|---|---|---|---|---|---|---|
| Create administrator | Yes, dual approval | No | No | No | No | No |
| Suspend/ban admin | Yes, with approval request | No | No | No | No | No |
| Suspend/ban superadmin | Only via owner-governed two-person request; never the last active superadmin | **Never** | No | No | No | No |
| Suspend/ban ordinary user | Yes | Yes (audited, reason required) | Own org members only | Own team members only | No | Automated fraud rules with audit |
| Change financial controls | Yes (activate); deactivate needs second superadmin | No | No | No | No | No |
| Approve financial adjustments | Yes (not own request) | Up to limit L1 if finance-role | No | No | No | No |
| Access audit records | All | Operational subset | Own org | Own team | Own actions | Write only |
| Restore suspended account | Yes | Users only | Own org | Own team | No | No |
| Change roles | Superadmin, approval | No | Org roles only | Team roles only | No | No |
## Server-side rules (enforced in the executor functions, never from client fields)
1. Target-rank check: actor rank must exceed target rank (superadmin > admin > others); equal rank requires an approved request from a different actor.
2. Last-active-superadmin guard on suspend, ban, delete, demote and deactivate (count active excluding target ≥ 1).
3. Role and status come from `users` rows read inside the function; client-supplied role fields are ignored.
4. Superadmin target actions create an `admin_action_requests` row (risk critical) needing a different approver; owner break-glass can approve when no second superadmin exists.
5. Every allow and deny writes an audit event with request id.
6. Same transaction revokes sessions (see session doc).
## Break-glass and recovery
Owner membership (Stage 5B) is the recovery authority: it can restore a suspended superadmin or seed a new one through the owner recovery invitation path (`recovery` kind, refused while a usable owner exists unless used by owner). Break-glass use requires MFA and emits a critical audit event and operator alert. Privileged account recovery never bypasses email verification.
## Preserving the hosted control plane
Step 1 (read-only, done in D2-D4): preserved definitions of the `kayad_admin_*` functions. Step 2: capture tables/policies/ACLs from hosted `pg_catalog` into a baseline migration marked "already applied" (baseline-capture; needs owner approval DEC-M1). Step 3: corrected function versions are new migrations layered on the baseline; existing capabilities (registry, approvals, audit) are retained. Note DEF-D3-05: `kayad_admin_get_control_plane` raises 42803 on every call [S + construct reproduced] — fix in the same release.
Status: DESIGN. Tests NOT RUN against corrected functions.
