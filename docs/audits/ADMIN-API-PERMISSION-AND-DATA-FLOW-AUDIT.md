# Admin API, Permission and Data-Flow Audit (Stage A/G summary)
Evidence: SRC unless stated. Details of governance E1 coverage are in `docs/testing/ADMIN-GOVERNANCE-E1-RESULTS.md`.
- `adminRoutes.js` (3157 lines) is guarded at router level by `protect, adminOnly`; fine-grained permissions come from `granted_permissions`/`revoked_permissions`. E1 registry (`config/adminPermissions.js`, `requireAdminPermission`) is built but NOT yet wired to routes: write-coverage script finds 47 write routes, 0 using the registry, 2 with no explicit guard.
- Dealer team routes: `protect → dealerOrgAccess("canManageTeam") → createLimiter`. Tenant key = `req.dealerId` (owner id or active membership). Cross-tenant attempts return 404 (LOCAL-LIVE). Ambiguous multi-dealer membership fails closed (SRC).
- Bids: `GET /api/bids/admin/suspicious` returns 503 `FEATURE_NOT_PROVISIONED` when `bids.is_suspicious` is missing; no code writes it and it is in no migration (SRC). The UI warning is therefore accurate, not a bug: the capability is unbuilt. Do not suppress; either build the flagging pipeline (needs a reviewed migration) or hide the tab with an explicit "not provisioned" state.
- Audit vs mutation: dealer team writes call `logAuditEvent` after the mutation, outside a DB transaction (SRC) → mutation can succeed with a missed audit row (or the reverse). Plan: single SQL function per transition or outbox (slice E2/E5).
- Auth/lockout: in-memory `accountLockout.js` is per-instance and resets on restart; DB columns exist but unused (SRC).
- Hard-delete exists with retention check; `kayard_identity_set_status` is unused (SRC).
- NOT VERIFIED: per-endpoint rate limits, RLS on hosted, response-shape assumptions for every admin page.
