# Dealer Staff Creation — Root-Cause Audit (Stage B)
Date 2026-12-07. READ-ONLY audit; no product code changed. Evidence tiers: **SRC** source inspection · **LOCAL-LIVE** executed against the local stack (Postgres 16 `core_e`, API :5055, disposable test dealers, scripts `/tmp/repro_team*.mjs`) · **NOT TESTED** · **UNVERIFIED-ENV** needs hosted/prod access (not touched).

## 1. Trace (SRC)
`DealerTeamPanel.tsx` → `dealerApi.inviteTeamMember(body)` → `api.post('/dealer-platform/team/invite')` → `protect` → `dealerOrgAccess("canManageTeam")` → `createLimiter` → `inviteTeamMember` (`dealerPlatformController.js:846`) → `resolveRole` → manager/overreach/self checks → `findOne` duplicate → `create`/`update` `dealer_teams` → `recordEmploymentEvent` → `deliverInvite` → audit → 201 `{data,email:{sent,reason}}` → panel refresh. Legacy `DealerTeam.jsx` still calls the same route with a `permissions` body; legacy `dealerRoutes.js` team routes return 410.

## 2. What was reproduced (LOCAL-LIVE)
| Scenario | Result |
|---|---|
| Approved dealer owner invites (role given / omitted / manager / legacy `permissions` body) | 201, row `status=invited` persisted; omitted role → `basic_staff` |
| Duplicate email | 409 (clear message) |
| Invalid email / own email | 400 |
| Personal (non-dealer) account | 403 `DEALER_ORG_ACCESS_REQUIRED` |
| Missing CSRF header | 403 |
| Dealer B resend/update/remove dealer A's invite | 404 (isolation holds) |
| Dealer calling `/api/admin/users` | 403 |
| Resend, remove ("cancel"), re-invite same email | 200 / 200 / 201 (row reused) |
| **Three simultaneous invites, same email** | **one 201, two 500** — only 1 row persisted |
| Email provider not configured | 201 with `email.sent:false` ("Email sending is not configured") |
| **Dealer with `users.status='pending'` (unapproved)** | **201 — invitation created** |
| Suspended dealer | cannot log in (401), so not reachable |

## 3. Root causes / defects found
**RC-1 (CONFIRMED, LOCAL-LIVE + SRC) — unhandled duplicate race → HTTP 500.** The controller does `findOne` then `create`; unique index `dealer_teams_dealer_email_uq (dealer, invite_email)` exists, so concurrent submits (double-click, retry, two tabs) make the loser throw 23505, surfaced as a generic 500. The UI shows an error although the first request succeeded; a refresh then shows the invitation. This matches "staff creation errors that appear to fail but partly succeed". Fix: catch 23505 → 409 `INVITATION_ALREADY_EXISTS` (idempotent: return the existing pending row), disable the submit button while in flight, optionally an `Idempotency-Key`.
**RC-2 (CONFIRMED, SRC+LOCAL-LIVE) — email failure looks like success.** With no provider, API returns 201 and the panel says "Invitation saved for X." There is no status "delivery failed" on the row, only a dealer notification. The page must show *Pending — delivery failed, Resend available*; it must never say "sent". (Behaviour is honest in text but not in state.)
**RC-3 (CONFIRMED, LOCAL-LIVE) — unapproved dealers can create staff.** `dealerOrgAccess` checks `role==='dealer'` only, not `users.status`/registration approval. Governance gap: a pending dealer can onboard employees before KAYARD approval.
**RC-4 (CONFIRMED, SRC) — no true "cancel invitation", no suspend/restore for pending, no explicit state machine.** `DELETE /team/:id` marks `removed`; there is no `cancelled/expired/revoked` distinction, no last-owner/last-admin guard because owner is `users.role='dealer'` not a membership row, and no dealer-admin role (roles: manager, sales_agent, basic_staff, custom).
**RC-5 (UNVERIFIED-ENV) — hosted schema drift.** `employmentAvailable()` silently degrades if employment columns/`dealer_employment_events`/`dealer_team_roles` are absent (migrations `20261102120000`, `20261123200000`, `20261123220000`). `resolveRole` may fail on a missing roles table. I could not check hosted Supabase (not authorised). **Action requested:** run the read-only preflight (list_migrations / information_schema) on hosted to rule this in or out.
**RC-6 (NOT TESTED)** delegate staff with `canManageTeam` inviting (code path SRC-reviewed: `roleOverreach` blocks escalation); acceptance, expired/used token, email-mismatch flows; rate-limit (`createLimiter`) trips; RLS differences between local and hosted.

## 4. Ruled out (LOCAL-LIVE unless stated)
Route mismatch (canonical route matches the client), property-name mismatch, org-id derivation, role enum for owners, FK on `invited_by`, auth/permission middleware rejecting owners, cross-tenant leakage. Existing-user invitation handling and acceptance are SRC-only.

## 5. Not claimed
Hosted/production behaviour; the user's actual error text (not supplied — please send the exact message/HTTP status/requestId from the failing environment to confirm which RC applies).
