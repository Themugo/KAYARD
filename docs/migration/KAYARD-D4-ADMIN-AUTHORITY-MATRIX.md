# KAYARD D4 — Administrative Authority Hierarchy
## Reproduced defects (disposable stub of hosted admin tables; hosted bodies from D3 preservation)
- A1/A2 REPRODUCED: an `admin` can SUSPEND or BAN a `superadmin` via `users.manage` through `kayad_admin_execute_identity_action`; `users.manage` requires no approval in the registry.
- A3 admin can ban peer admins; A4 self-ban blocked.
- A5 superadmin can ban another superadmin; no last-active-superadmin guard in the source.
- A6 (admin bans ALL superadmins): test reported 1 active superadmin remained → **inconclusive/failed to reproduce; likely fixture artifact. Not claimed.**
- A8 source: identity executor never touches token_version or refresh_tokens → a suspended/banned superadmin's existing sessions and tokens are not revoked by this function (source-confirmed on preserved body; backend middleware may re-check status per request — not tested).
- A9 executions are audited (6 audit rows). A10-A12 PASS: roles.manage superadmin-only, needs approval, no self-approval.
Intentional? No evidence of intent; no superadmin target protection in source.
## Proposed matrix (proposal only)
| Actor \ Target | user | dealer/provider | admin | superadmin |
|---|---|---|---|---|
| admin | suspend/ban | suspend/ban | no (superadmin request + approval) | **never** |
| superadmin | yes | yes | yes (audited) | two-person approval; never last active superadmin |
| owner | via superadmin workflow | | | emergency recovery only |
Required server-side: reject target role=superadmin unless actor superadmin with approval; last-active-superadmin guard; bump token_version and delete refresh tokens on suspend/ban; audit every denial.
The admin control plane has no local migration source (hosted-only) — a baseline capture is needed before fixing.
