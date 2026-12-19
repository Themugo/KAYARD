# Policy API and permissions (stage 2 inventory)
| Method | Path | Guard | Purpose |
|---|---|---|---|
| GET | /api/v1/admin/policies/enforcement-status | superadmin | registry + live values (stage 1) |
| GET | /api/admin/escrow/release-policy | view_escrow | effective release policy |
| PUT | /api/admin/escrow/release-policy | configure_escrow | change release days (reason required, audited) |
| GET | /api/verification/admin/all, /admin/:id | dealer_application_review | inspect applications |
| POST | /api/verification/admin/:id/request-info | dealer_application_review | request corrections |
| POST | /api/verification/admin/:id/approve, /reject | dealer_application_approve | decide (reason required) |
| POST | /api/admin/users/:id/approve-dealer, /verify-dealer | admin/superadmin + dealer_application_approve | legacy decision paths, same authority |
| PUT | /api/admin/staff/:id/permissions | verified owner | assign/revoke (existing; catalogue now includes both permissions) |
The generic `GET/PATCH /admin/policies/:key` + history API from the master prompt is **not built**; each policy keeps its own audited endpoint.
