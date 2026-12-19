-- Rollback: restore the previous funding-days expression, then drop the helper and column (data in release_terms is lost).
DO $m$
DECLARE v_src TEXT;
BEGIN
  SELECT pg_get_functiondef('public.kayad_verify_escrow_funding_atomic(uuid,uuid,text)'::regprocedure) INTO v_src;
  v_src := replace(v_src, 'v_days:=public.kayad_escrow_release_days(v_escrow.release_terms, v_rules);', 'v_days:=GREATEST(0,COALESCE((v_rules->>''releaseDays'')::INTEGER,3));');
  EXECUTE v_src;
END $m$;
-- NOTE: the purchase-settlement function rewrite is not auto-reverted; re-apply 20261009130000 to restore its original body.
DROP FUNCTION IF EXISTS public.kayad_escrow_release_days(JSONB, JSONB);
ALTER TABLE public.escrows DROP COLUMN IF EXISTS release_terms;
