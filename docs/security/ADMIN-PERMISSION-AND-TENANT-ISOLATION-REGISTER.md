# Admin permission & tenant-isolation register (E1: dealer team routes)
Static code inspection + Local API tests (docs/testing/evidence/E1-dealer-staff-live-output.txt).
| Route | Guards (in order) | Tenant key | Tested |
|---|---|---|---|
| GET /team, /team/roles, /team/:id, /team/employment-events, /team/staff-code | protect, dealerOrgAccess(canManageTeam) | `req.dealerId` | E1-12,16 |
| POST /team/invite, /:id/resend, /:id/cancel, /:id/employment; PUT /:id, /:id/business-email, /staff-code; DELETE /:id; roles & temporary-duties writes | protect, dealerOrgAccess(canManageTeam), **requireApprovedDealer**, createLimiter | `req.dealerId`, row lookup `{id, dealer}` | E1-10,11,13,15,19-22,33-47 |
| GET/PUT /team/me | protect, dealerOrgAccess() | caller's own membership | E1-42,44 |
| POST /team/invitation/preview | invitationLimiter (public, POST) | token hash | unchanged |
| POST /team/accept | protect, invitationLimiter | token hash + email match | E1-23,26,28-32 |
Rules enforced server-side: approved dealer only for writes; role overreach/manager owner-only; self-change blocked; cross-dealer = 404; CSRF on all POST/PUT/DELETE; reason required for suspend/end-employment.
Open (Stage E3+): platform-admin routes still use router-level `adminOnly`; E1 registry not yet wired (47 write routes, see `adminWriteCoverage.mjs`).
