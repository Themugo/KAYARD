# Slice 1 — Backfill correction and dealer identity foundation
Date 2026-12-07. Local only. Evidence: LOCAL-DB (Postgres 16 `core_e` and a scratch copy). Nothing applied to hosted.

## Scope
Never-submitted dealers must remain drafts; genuine submissions and history preserved.

## Files
- `supabase/migrations/20261211100000_gov_backfill_never_submitted_draft.sql` (new, does not edit the earlier migration)
- `supabase/rollbacks/20261211100000_gov_backfill_never_submitted_draft.down.sql`
- `supabase/tests/gov_slice1_backfill_draft.test.sql`
- `docs/testing/evidence/SLICE1-backfill-draft-output.txt`

## Database changes
Helpers `gov__dealer_has_submission`, `gov__backfill_reg_state`, `gov__backfill_submitted_at`; replaced `gov_backfill_dry_run` / `gov_backfill_apply` (a new backfill now produces `draft` for pending dealers with no submitted `dealer_verifications` row, and `submitted_at` = the real submission time, not account creation); new `gov_backfill_repair_drafts_dry_run()` / `_apply()`. Precondition check, idempotent, postcondition query included. The repair only changes dealer attempt-1 rows that are `pending_review`, still carry the old backfill marker, have no submission evidence and no registration history; it writes one append-only evidence event per row (`backfill_correction`). `users.status` is untouched (draft still projects to legacy `pending`).

## Tests executed (exact results)
| Test | Result |
|---|---|
| New `gov_slice1_backfill_draft.test.sql` on scratch copy and on `core_e` | 11/11 pass both |
| Existing `gov_e1_lifecycle.test.sql` after the migration (scratch and `core_e`) | 58/58 pass |
| Repair on scratch copy of local data: dealer rows approved 81 / pending_review 38 / rejected 10 -> approved 81 / **draft 27** / pending_review 11 / rejected 10; postcondition query 0; second apply corrects 0; total rows 427 = 427 | pass |
| Rollback then re-apply, two full cycles: rollback restores 38 pending_review exactly; re-apply gives 27 drafts again | pass |
| Same repair applied to `core_e` | 27 corrected, postcondition 0 |
A bug found and fixed during testing: the first repair version skipped rows after a rollback/re-apply because its own evidence events counted as history. Fixed (events with action `backfill_correction` are ignored) and the cycle re-run.

## Security implications
Functions are SECURITY DEFINER with search_path pinned; EXECUTE revoked from PUBLIC/anon/authenticated. No new data exposure. Evidence rows are append-only.

## Known limitations
- Only dealer rows are corrected. Non-dealer pending rows (kind `other`) keep the old mapping; no evidence source exists to classify them (NOT-VERIFIED which, if any, are truly unsubmitted).
- Hosted not touched: hosted has no `registration_applications`; its two pending dealers have no submission, so they would become drafts when governance migrations are eventually applied.
- Pre-existing, not caused by this slice: `gov_consistency_report()` shows 6 users whose legacy status is `suspended` while `access_state` is `active` (same count before and after). Needs a decision on which side is right; not changed.
- The F1 queue logic (`applicationStage`) derives stage from verification evidence, not from `registration_applications`; they agree on local data but are two sources. Slice 2 will make the revisioned application record the single source.
- Slice 1 "dealer identity foundation" beyond the backfill (business key, duplicate-review table) is deferred to Slice 2 where it is needed by revisions.

## Rollback
`psql -f supabase/rollbacks/20261211100000_gov_backfill_never_submitted_draft.down.sql` (restores the earlier function bodies and returns corrected rows to `pending_review` as originally written; evidence events are retained by design).

## Remaining work
Slices 2–8 as approved. Next: application revisions, supersession, one actionable application per business, owner withdraw/resubmit.
