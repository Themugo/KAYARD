-- Rollback for M2: removes the functions and ONLY the rows the backfill created (identified by action='backfill' / correlation of the backfill decision text).
DELETE FROM public.registration_applications WHERE decision_reason = 'Initial governance backfill from legacy status' AND attempt_no = 1 AND state IN ('approved','rejected','pending_review');
UPDATE public.users u SET access_state = 'active' WHERE EXISTS (SELECT 1 FROM public.account_status_events e WHERE e.user_id = u.id AND e.action = 'backfill')
  AND NOT EXISTS (SELECT 1 FROM public.account_status_events e WHERE e.user_id = u.id AND e.action <> 'backfill');
-- account_status_events is append-only: backfill evidence rows are intentionally retained (dropped only with M1's table).
DROP FUNCTION IF EXISTS public.gov_backfill_apply();
DROP FUNCTION IF EXISTS public.gov_backfill_dry_run();
DROP FUNCTION IF EXISTS public.gov__kind_for_role(text);
DROP FUNCTION IF EXISTS public.gov__legacy_reg_state(text);
DROP FUNCTION IF EXISTS public.gov__legacy_access(text, boolean, timestamptz);
DROP FUNCTION IF EXISTS public.gov__staff_roles();
