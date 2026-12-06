# STAGE E — Admin Governance Implementation (E3)

Stage E, 2026-12-06. Scope: local implementation and disposable-database certification only. Hosted Supabase was not written to. Nothing staged, committed, pushed or deployed.

Migration `20261207150000_stage_e_identity_status_workflow.sql`: `kayad_identity_set_status(actor, target, new_status, reason, request_id)`.
- Self-action forbidden; actor must be active admin/superadmin. Admin or superadmin targets require a superadmin actor **and** an approved single-use `admin_action_requests` row (capability `roles.manage`, different active superadmin approver).
- Last-active-superadmin guard under advisory lock `kayad:identity:privileged`; concurrent mutual suspension of two superadmins: exactly one succeeds (tested).
- Revokes refresh tokens, bumps `token_version`, writes `audit_logs`.
- Defect found and fixed during testing: superadmin could suspend an admin without approval.
- **Not done:** hosted `kayad_admin_execute_identity_action` does not yet delegate (BLOCKED on baseline capture DEC-M1); `kayad_admin_get_control_plane` 42803 fix (BLOCKED).
