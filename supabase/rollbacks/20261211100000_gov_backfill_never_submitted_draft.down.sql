-- Rollback of Slice 1: restores the ORIGINAL (defective) backfill function bodies from 20261209110000 and removes the helpers/repair.
-- Rows already corrected to 'draft' by gov_backfill_repair_drafts_apply() are returned to 'pending_review' with the original
-- submitted_at (= users.created_at), exactly as the old backfill wrote them. The append-only evidence events are intentionally retained.
UPDATE public.registration_applications r
   SET state = 'pending_review', submitted_at = COALESCE((SELECT u.created_at FROM public.users u WHERE u.id = r.user_id), now()),
       decision_reason = 'Initial governance backfill from legacy status', updated_at = now()
 WHERE r.kind='dealer' AND r.state='draft' AND r.decision_reason = 'Initial governance backfill from legacy status [draft-corrected]';
DROP FUNCTION IF EXISTS public.gov_backfill_repair_drafts_apply();
DROP FUNCTION IF EXISTS public.gov_backfill_repair_drafts_dry_run();
-- restore original definitions
CREATE OR REPLACE FUNCTION public.gov_backfill_dry_run() RETURNS jsonb LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'users_total', (SELECT count(*) FROM users),
    'staff_skipped_for_registration', (SELECT count(*) FROM users WHERE role = ANY (gov__staff_roles())),
    'access_state_would_set', COALESCE((SELECT jsonb_object_agg(s, c) FROM (SELECT gov__legacy_access(status, is_banned, deactivated_at) s, count(*) c FROM users u WHERE NOT EXISTS (SELECT 1 FROM account_status_events e WHERE e.user_id = u.id) GROUP BY 1) q), '{}'::jsonb),
    'registration_rows_to_create', (SELECT count(*) FROM users u WHERE NOT (u.role = ANY (gov__staff_roles())) AND NOT EXISTS (SELECT 1 FROM registration_applications r WHERE r.user_id = u.id AND r.kind = gov__kind_for_role(u.role))),
    'registration_state_distribution', COALESCE((SELECT jsonb_object_agg(s, c) FROM (SELECT gov__legacy_reg_state(status) s, count(*) c FROM users u WHERE NOT (u.role = ANY (gov__staff_roles())) GROUP BY 1) q), '{}'::jsonb),
    'unmapped_status_values', COALESCE((SELECT jsonb_agg(DISTINCT status) FROM users WHERE status IS NULL OR status NOT IN ('pending','approved','rejected','suspended')), '[]'::jsonb)
  )
$$;

CREATE OR REPLACE FUNCTION public.gov_backfill_apply() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_access int; v_reg int; v_events int; v_corr uuid := gen_random_uuid();
BEGIN
  -- access_state from legacy columns, only where no governance history exists yet
  UPDATE users u SET access_state = gov__legacy_access(u.status, u.is_banned, u.deactivated_at)
   WHERE NOT EXISTS (SELECT 1 FROM account_status_events e WHERE e.user_id = u.id)
     AND u.access_state IS DISTINCT FROM gov__legacy_access(u.status, u.is_banned, u.deactivated_at);
  GET DIAGNOSTICS v_access = ROW_COUNT;
  -- provenance event for every non-active account (active is the default and needs no evidence row)
  INSERT INTO account_status_events(lifecycle, user_id, from_state, to_state, action, actor_id, reason, correlation_id, outcome)
  SELECT 'access', u.id, 'legacy', u.access_state, 'backfill', NULL, 'Initial governance backfill from legacy status columns', v_corr, 'success'
    FROM users u WHERE u.access_state <> 'active'
     AND NOT EXISTS (SELECT 1 FROM account_status_events e WHERE e.user_id = u.id AND e.action = 'backfill');
  GET DIAGNOSTICS v_events = ROW_COUNT;
  -- one registration attempt (attempt_no 1) per non-staff identity and kind; never duplicates
  INSERT INTO registration_applications(user_id, kind, attempt_no, state, submitted_at, decided_at, decision_reason, correlation_id)
  SELECT u.id, gov__kind_for_role(u.role), 1, gov__legacy_reg_state(u.status),
         CASE WHEN u.status <> 'pending' OR u.role = 'dealer' THEN COALESCE(u.created_at, now()) END,
         CASE WHEN u.status IN ('approved','suspended','rejected') THEN COALESCE(u.updated_at, now()) END,
         'Initial governance backfill from legacy status', v_corr
    FROM users u
   WHERE NOT (u.role = ANY (gov__staff_roles()))
     AND NOT EXISTS (SELECT 1 FROM registration_applications r WHERE r.user_id = u.id AND r.kind = gov__kind_for_role(u.role))
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS v_reg = ROW_COUNT;
  PERFORM set_config('gov.sync', 'off', true);
  RETURN jsonb_build_object('access_state_updated', v_access, 'backfill_events', v_events, 'registration_rows_created', v_reg, 'correlation_id', v_corr);
END $$;
REVOKE ALL ON FUNCTION public.gov_backfill_dry_run(), public.gov_backfill_apply() FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.gov__backfill_submitted_at(uuid,text,text,timestamptz);
DROP FUNCTION IF EXISTS public.gov__backfill_reg_state(uuid,text,text);
DROP FUNCTION IF EXISTS public.gov__dealer_has_submission(uuid);
