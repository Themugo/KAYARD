# Dealer onboarding governance — implementation plan (Stage D approval gate)
Status: **audit complete; no implementation started.** Depends on the earlier governance E1 (local) and dealer-staff E1 being merged.
| Slice | Scope | Key tests |
|---|---|---|
| E0 | fix my governance-E1 backfill (never-submitted dealers → `draft`), re-run drift report | SQL tests, drift 0 |
| E1 | identity guards: phone `409`, name flags, conflicts view, reconciliation report/actions, partial unique index | duplicate-registration matrix; two owners claiming one business; similar names |
| E2 | lifecycle states, supersession, snapshots/history, `dealer_submit_application` | 2×/5× concurrent submit; DB failure mid-supersede rolls back; old attempt cannot overwrite |
| E3 | owner withdraw / correct / resubmit / reset (owner-only); admin reset removed | withdraw-vs-request-corrections race; resubmit vs in-flight review |
| E4 | owner-only deletion (re-auth, retention, anonymise, revoke); remove admin dealer delete | session revocation verified; retention refusal; admin gets 403/404 |
| E5 | admin workspace: one row per dealer, structured approval blockers, correction request UI | two reviewers approve same application; superseded/withdrawn cannot be approved |
| E6 | notifications (outbox, no real sends in tests), audit-write failure behaviour, session consistency | provider failure; audit failure |
| E7 | responsive UX (320–wide), browser journeys, full suites, certification | Playwright, Vitest, Jest, SQL |
## Decisions needed from you (all "awaiting authorisation")
- **D-1** Same phone on a second dealer registration: hard block (recommended) or flag only?
- **D-2** Resubmission as revision counter on `pending_review` (recommended) or a separate RESUBMITTED state?
- **D-3** `correction_required` counts as an open application (recommended: yes).
- **D-4** Hosted: authorise a read-only reconciliation of the 123 pending migrations into a reviewed runbook (no changes yet)?
- **D-5** Owner re-authentication = password re-entry via existing step-up (recommended).
- **D-6** Remove admin "reset for reapplication" for dealers (owner-only) as the prompt requires — confirm; admins would only request corrections or reject.
- **D-7** Remove `DELETE /api/admin/users/:id` for dealer accounts (recommended), or for all roles?
- **D-8** Please send the screenshot (not received) so I can match the exact rows.
- **D-9** Authorise E0–E1 to start (local only).
## Risks
Constraints on existing data (preflight aborts on duplicates); hosted drift; UI/API compatibility during migration (kept: `dealer_verifications`, existing verification endpoints); Playwright/browser coverage still to build.
## Hosted verification checklist (later, separate authorisation)
Applied-migration list vs repo; presence of `uq_dealers_user_canonical`, `dealers_business_name_unique`; duplicate phones/names among dealers; orphan `dealers` rows; RLS on new tables; Edge/API env (email provider) for notifications.
