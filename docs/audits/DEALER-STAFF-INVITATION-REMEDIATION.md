# Dealer Staff Invitation Remediation — Slice E1
Evidence labels: **Local API test** (live API :5055 + local Postgres, disposable users) · **Local database test** · **Static code inspection** · **Unit/regression (Jest, Vitest)**. Nothing here is hosted or production evidence.

| ID | Sev | Finding | Root cause | Fix | Evidence |
|---|---|---|---|---|---|
| E1-F1 | P1 | 3 simultaneous invites → 1×201 + 2×500 | `findOne`→`create` race against unique index `(dealer, invite_email)`; 23505 unhandled | `create`/re-issue wrapped; 23505 and lost compare-and-set → controlled 409 `INVITATION_ALREADY_EXISTS` with the existing row; re-issue of a cancelled/expired row is a CAS on id+status(+hash) so only one request wins and only one e-mail is sent | Local API: 5 parallel → `201,409,409,409,409`; two dealers same email → both 201; re-invite after expiry parallel → `201,409,409` |
| E1-F2 | P1 | UI said "Invitation saved" for `sent:false` | delivery outcome not persisted; green notice regardless | migration `20261210100000` adds `invite_delivery_state` (pending/sent/failed), reason, last-sent, cancelled-at/reason; API returns derived `invitationState` (`pending_delivery|sent|resend_required|expired|accepted|cancelled`) and `email.state`; UI shows warning (not green) and badge "E-mail not delivered — resend required" | Local API E1-02/03; Vitest (3 new) |
| E1-F3 | P1 | Pending dealer could create staff | `dealerOrgAccess` checked role only | new `requireApprovedDealer` (reads `users.status` from DB each call) on all 14 team write routes; reads stay available | Local API E1-10/11a-e/13; Jest route-policy matrix |
| E1-F4 | P2 | No explicit cancel | cancel was DELETE (employee removal) on a pending row | `POST /team/:id/cancel` (CAS, only `invited`), event + audit; DELETE kept as back-compat | Local API E1-19..22 |
| E1-F5 | P2 | Expired invitations blocked re-invite | duplicate check treated any non-removed row as live | expired pending rows re-issued (same row, new token) | E1-24..27 |
| E1-F6 | P2 | Suspend/remove had no mandatory reason | optional | reason (≥3 chars) required for suspend and for ending employment (API + UI "Suspend access…" dialog); cancel reason optional but recorded | E1-40/45/46 |
| E1-F7 | P3 | `createLimiter` hard-coded at 10/min masks concurrency tests | — | `CREATE_RATE_LIMIT_MAX` env (default unchanged 10) | Local API |

## Verified unchanged / already correct (Local API)
Cross-dealer resend/update/cancel/delete → 404 (E1-15); personal account → 403 (E1-14); admin routes 403 (E1-17); CSRF enforced (E1-18); wrong-account acceptance refused and invitation not consumed (E1-28); two simultaneous accepts → one 200 + one 409, no extra user, one active membership (E1-29/30); token reuse 409 (E1-31); unknown token 404 (E1-32); staff cannot change own permissions or promote self (E1-34/37); delegate cannot invite managers (E1-36); owner not addressable via team API (E1-38); suspended/removed member loses access on the very next request (E1-42/47) — membership is resolved from the DB per request, so no session revocation is needed for the *dealer scope*; removal ≠ account deletion (E1-48); employment events + audit without token material (E1-49/50).
## Roles decision (no dealer-admin added)
Existing model suffices: owner (unrestricted), `manager` (owner-only grant), built-in/custom roles, `canManageTeam` delegation with no-escalation checks. No new role introduced.
## Not done / limitations
- Provider-confirmed delivery: `sent` = provider accepted; real provider integration NOT TESTED (no provider configured locally).
- Last-owner protection is structural (owner is the dealer user, never a membership row, not addressable) — covered by E1-38/39, not a separate guard.
- Legacy `src/pages/dealer/DealerTeam.jsx` is not routed anywhere; left untouched (would need a reason if ever revived).
- Hosted schema not observed; migration not applied to hosted.
## Rollback
`supabase/rollbacks/20261210100000_dealer_invitation_delivery_state.down.sql` (tested: rollback → re-apply, row count preserved 45=45; CHECK rejects invalid state). Code degrades safely if columns absent (probe). Revert code files listed in `CHANGED-FILES-ADMIN-E1-20261210.txt`.
