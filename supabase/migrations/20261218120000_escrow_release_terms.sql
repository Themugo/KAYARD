-- Owner decision 1 (2026-12-18): escrow release terms are recorded on each escrow.
-- Additive only. No existing row is modified. The funding function now prefers the escrow's own recorded terms,
-- then the persisted platform_config.escrow_rules.releaseDays (valid 1..90), then 3 (the value already persisted/shown).
ALTER TABLE public.escrows ADD COLUMN IF NOT EXISTS release_terms JSONB;

CREATE OR REPLACE FUNCTION public.kayad_escrow_release_days(p_terms JSONB, p_rules JSONB)
 RETURNS INTEGER LANGUAGE plpgsql IMMUTABLE SET search_path TO 'public', 'pg_temp' AS $f$
DECLARE v INTEGER;
BEGIN
  BEGIN v := (p_terms->>'releaseDays')::INTEGER; EXCEPTION WHEN others THEN v := NULL; END;
  IF v IS NULL OR v < 1 OR v > 90 THEN
    BEGIN v := (p_rules->>'releaseDays')::INTEGER; EXCEPTION WHEN others THEN v := NULL; END;
  END IF;
  IF v IS NULL OR v < 1 OR v > 90 THEN v := 1; END IF;
  RETURN v;
END $f$;

DO $m$
DECLARE v_src TEXT;
BEGIN
  SELECT pg_get_functiondef('public.kayad_verify_escrow_funding_atomic(uuid,uuid,text)'::regprocedure) INTO v_src;
  IF v_src LIKE '%v_days:=GREATEST(0,COALESCE((v_rules->>''releaseDays'')::INTEGER,3));%' THEN
    v_src := replace(v_src, 'v_days:=GREATEST(0,COALESCE((v_rules->>''releaseDays'')::INTEGER,3));', 'v_days:=public.kayad_escrow_release_days(v_escrow.release_terms, v_rules);');
    EXECUTE v_src;
  ELSE
    RAISE EXCEPTION 'kayad_verify_escrow_funding_atomic does not have the expected release-days statement; refusing to rewrite it blindly';
  END IF;
END $m$;

-- The marketplace purchase path inserts an already-funded escrow and hard-coded 3 days. Record real terms instead.
DO $m$
DECLARE v_src TEXT;
        v_old_cols CONSTANT TEXT := '"autoReleaseEligibleAt",timeline,history)';
        v_old_val  CONSTANT TEXT := 'now()+interval ''3 days'',';
BEGIN
  SELECT pg_get_functiondef('public.kayad_settle_purchase_payment_atomic(uuid,text)'::regprocedure) INTO v_src;
  IF position(v_old_cols IN v_src) > 0 AND position(v_old_val IN v_src) > 0 THEN
    v_src := replace(v_src, v_old_cols, '"autoReleaseEligibleAt",release_terms,timeline,history)');
    v_src := replace(v_src, v_old_val,
      'now()+make_interval(days=>public.kayad_escrow_release_days(NULL,(SELECT escrow_rules FROM public.platform_config LIMIT 1))), '
      || 'jsonb_build_object(''releaseDays'',public.kayad_escrow_release_days(NULL,(SELECT escrow_rules FROM public.platform_config LIMIT 1)),''releaseOnBuyerConfirmation'',COALESCE(((SELECT escrow_rules FROM public.platform_config LIMIT 1)->>''releaseOnBuyerConfirmation'')::boolean,false),''policyVersion'',''escrow-release/v1/sql'',''source'',''persisted-or-default'',''recordedAt'',now()),');
    EXECUTE v_src;
  ELSE
    RAISE EXCEPTION 'kayad_settle_purchase_payment_atomic does not have the expected statements; refusing to rewrite it blindly';
  END IF;
END $m$;
