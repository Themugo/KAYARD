# Governance Slice 2 — application revisions, owner withdrawal/resubmission, one open application per business
Status: implemented and tested LOCALLY. Nothing applied to hosted. Not committed. Stops here for approval before Slice 3.

## What was found first (changes the design)
- The real dealer application is `dealer_verifications` (one row per dealer, rewritten in place on every resubmission, so earlier submissions were lost).
- `registration_applications` (governance E1) was a database-only layer: **no application code reads or writes it**. New dealers never got a row.
- `dealers.id` is the business identity (one per user, unique normalised business name). `registration_applications.business_id` was never filled.
So Slice 2 follows the real workflow with a one-way projection instead of asking the app to write two places.

## Files changed
- `supabase/migrations/20261212100000_gov_slice2_application_revisions.sql` and rollback `supabase/rollbacks/20261212100000_gov_slice2_application_revisions.down.sql`
- `supabase/tests/gov_slice2_application_revisions.test.sql` (26 checks)
- `backend/services/dealerApplicationOwner.service.js` (new), `backend/routes/dealerRoutes.js` (2 owner routes), `backend/services/dealerApproval.service.js` (maps APPLICATION_NOT_SUBMITTED to 409)
- `backend/tests/node/dealerApplicationOwner.test.js` (5), `backend/tests/journeys/dealerApplicationSlice2.live.mjs` (18 checks)
- `src/pages/dealer/DealerOnboarding.jsx`, `src/api/api.exports.ts`, `src/__tests__/pages/dealerOnboardingWithdraw.test.jsx` (4)
- Evidence: `docs/testing/evidence/SLICE2-sql-output.txt`, `SLICE2-live-output.txt`, `SLICE2-node-unit-output.txt`

## Database changes (LOCAL core_e only)
1. `registration_applications.state` gains `withdrawn`; columns `withdrawn_at`, `withdraw_reason`; legacy projection maps withdrawn like draft (users.status `pending`).
2. `business_id` back-filled from `dealers.id` for 129 dealer rows (users unchanged: status/ban md5 identical before and after); trigger fills it on insert; **unique index: one open (draft/pending_review/correction_required) application per business**.
3. `registration_application_revisions`: one immutable row per submission; later submission supersedes the previous current one (deferred FK, one current per application); edits rejected by trigger.
4. Projection trigger on `dealer_verifications` -> `registration_applications` (+ append-only evidence events). Submit, resubmit-while-pending, information request (= correction_required), owner resubmission, approve, reject. A closed attempt (rejected/withdrawn) is never reopened: re-applying creates attempt N+1 linked by `prior_attempt_id`. It never writes `users` and ignores `suspended` (so suspensions are not disturbed).
5. Decision guard on `dealer_verifications`: approving/rejecting a never-submitted or withdrawn application is refused by the database (`APPLICATION_NOT_SUBMITTED`), whatever code path asks.
6. `gov_owner_withdraw_application(owner)`: locks the same verification row the approval function locks; draft/pending/correction -> withdrawn; approved/decided cannot be withdrawn; idempotent; owner must be `active`. Verification returns to not-submitted; documents and profile are kept.

## Routes / UI
- `GET /api/dealer/application-history` and `POST /api/dealer/application/withdraw` (dealer role; owner id from the session only; no admin variant, an admin gets 403).
- Dealer "Business verification submitted" screen: "Withdraw this application" with explicit confirmation and optional reason; hidden for approved dealers.

## Tests actually executed (local)
| Suite | Result |
|---|---|
| gov_slice2_application_revisions.test.sql | 26 / 26 PASS (one failure found and fixed first: FK order for superseding; and one test-ordering artefact) |
| dealerApplicationSlice2.live.mjs (real stack :5055) | 18 / 18 PASS |
| node --test dealerApplicationOwner.test.js | 5 / 5 PASS |
| Vitest: dealerOnboardingWithdraw + Truth + Paperwork | 13 / 13 PASS |
| Regression: gov_e1_lifecycle.test.sql 58/58, gov_slice1 11/11, dealerQueueF1.live 7/7, Jest dealerApprovalWorkflow + ReleasesHeldListings 37/37 | PASS |
| `tsc --noEmit` (root) | exit 0 |
| Rollback cycle x2 (down then up), rollback refuses when revisions exist | verified |
NOT run: full backend Jest, full Vitest, lint, production build, browser/responsive tests.

## Security implications
- Owner-only withdrawal enforced by route (session id) and database (owner must be active, row locks); no admin path; another dealer's body ids are ignored (tested).
- Approve-vs-withdraw is closed in the database: a decision on a withdrawn/draft application is impossible even if a stale service check passes.
- Revisions and events are append-only evidence; revision snapshots hold business name, location, bio and documents as submitted (exclude payment details).
- The projection is SECURITY DEFINER with fixed search_path; new tables have RLS on and no grants to anon/authenticated.

## Limitations and deviations (honest)
- `superseded` is modelled at REVISION level, not as an application state (the design table listed it for applications).
- Admin `reset` in `gov_transition_registration` is untouched (owner-only reset is Slice 7). That function is still not called by any app code.
- Race test: 6 runs all ended "withdraw won, approve 409"; the approve path does extra reads first, so this does not prove both orders. The database-level guard (SQL tests S2-14/15/26) is the real proof.
- Local `kayard_apply_dealer_verification_atomic` is a simplified function; the hosted one may differ. The guard sits on the table, so it applies regardless, but this is untested on hosted.
- `users.status` is deliberately not synchronised by the projection; the legacy columns still drift as before (E1 consistency report).
- The admin queue still derives stage from blockers; a withdrawn application shows as `draft` (not actionable) rather than a distinct "withdrawn" label. Queue redesign is Slice 4.
- Existing local data: 27 draft apps remain draft; no data deleted or modified except `business_id` fill.
- **Hosted:** the hosted database has no governance tables at all (123 migrations behind). Slice 2 can only be applied there after the governance E1 and Slice 1 migrations are separately authorised and applied. Nothing hosted was touched.

## Rollback
`psql -f supabase/rollbacks/20261212100000_gov_slice2_application_revisions.down.sql` (refuses if revisions or withdrawn applications exist; export first). `business_id` values are left in place.

## Remaining work
Slice 3 private draft inventory; 4 admin review queue (one business per row, withdrawn label); 5 progressive verification; 6 policy centre; 7 owner rights (admin reset/delete removal); 8 certification. Open decisions unchanged (retention periods, hosted migration approach).
