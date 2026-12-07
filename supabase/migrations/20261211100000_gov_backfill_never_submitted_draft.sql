-- Slice 1 (2026-12-11) — BACKFILL CORRECTION. Never-submitted dealers are DRAFTS, not pending-review applications.
-- Defect (LOCAL-DB evidence): 20261209110000 mapped every users.status='pending' dealer to 'pending_review' with submitted_at=created_at.
-- Locally 27 of 38 such rows had no submitted dealer_verifications record. Draft dealers must never be actionable in a review queue.
-- This migration (a) adds the submission-evidence helpers, (b) replaces the backfill functions so any NEW backfill is correct,
-- (c) adds a repair that corrects rows the old backfill already wrote. It RUNS NOTHING: call gov_backfill_repair_drafts_dry_run() first,
-- review, then gov_backfill_repair_drafts_apply(). Idempotent. Genuine submissions, decided rows, and any row with registration history are never touched.
-- Rollback: supabase/rollbacks/20261211100000_gov_backfill_never_submitted_draft.down.sql
-- PRECONDITION: 20261209100000/110000/120000 applied (registration_applications, account_status_events, backfill functions exist).
DO $$ BEGIN
  IF to_regclass('public.registration_applications') IS NULL OR to_regclass('public.account_status_events') IS NULL OR to_regprocedure('public.gov__legacy_reg_state(text)') IS NULL THEN
    RAISE EXCEPTION 'PRECONDITION_FAILED: governance E1 migrations 20261209100000..120000 must be applied first';
  END IF;
END $$;

-- Submission evidence: a dealer has submitted only if a dealer_verifications row carries a non-null submitted_at.
CREATE OR REPLACE FUNCTION public.gov__dealer_has_submission(p_user uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS
$$ SELECT EXISTS (SELECT 1 FROM dealer_verifications v WHERE v."user" = p_user AND v.submitted_at IS NOT NULL) $$;

CREATE OR REPLACE FUNCTION public.gov__backfill_reg_state(p_user uuid, p_role text, p_status text) RETURNS text LANGUAGE sql STABLE SET search_path = public, pg_temp AS
$$ SELECT CASE WHEN p_role = 'dealer' AND p_status = 'pending' AND NOT gov__dealer_has_submission(p_user) THEN 'draft' ELSE gov__legacy_reg_state(p_status) END $$;

CREATE OR REPLACE FUNCTION public.gov__backfill_submitted_at(p_user uuid, p_role text, p_status text, p_created timestamptz) RETURNS timestamptz LANGUAGE sql STABLE SET search_path = public, pg_temp AS
$$ SELECT CASE WHEN p_role = 'dealer' THEN COALESCE((SELECT max(v.submitted_at) FROM dealer_verifications v WHERE v."user" = p_user), CASE WHEN p_status <> 'pending' THEN COALESCE(p_created, now()) END)
               WHEN p_status <> 'pending' THEN COALESCE(p_created, now()) END $$;

CREATE OR REPLACE FUNCTION public.gov_backfill_dry_run() RETURNS jsonb LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'users_total', (SELECT count(*) FROM users),
    'staff_skipped_for_registration', (SELECT count(*) FROM users WHERE role = ANY (gov__staff_roles())),
    'access_state_would_set', COALESCE((SELECT jsonb_object_agg(s, c) FROM (SELECT gov__legacy_access(status, is_banned, deactivated_at) s, count(*) c FROM users u WHERE NOT EXISTS (SELECT 1 FROM account_status_events e WHERE e.user_id = u.id) GROUP BY 1) q), '{}'::jsonb),
    'registration_rows_to_create', (SELECT count(*) FROM users u WHERE NOT (u.role = ANY (gov__staff_roles())) AND NOT EXISTS (SELECT 1 FROM registration_applications r WHERE r.user_id = u.id AND r.kind = gov__kind_for_role(u.role))),
    'registration_state_distribution', COALESCE((SELECT jsonb_object_agg(s, c) FROM (SELECT gov__backfill_reg_state(u.id, u.role, u.status) s, count(*) c FROM users u WHERE NOT (u.role = ANY (gov__staff_roles())) GROUP BY 1) q), '{}'::jsonb),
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
  SELECT u.id, gov__kind_for_role(u.role), 1, gov__backfill_reg_state(u.id, u.role, u.status),
         gov__backfill_submitted_at(u.id, u.role, u.status, u.created_at),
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

-- Repair of rows already written by the old backfill. Only rows that still carry the backfill marker, are dealer attempt 1 in
-- 'pending_review', have NO submission evidence and NO registration-lifecycle events are changed.
CREATE OR REPLACE FUNCTION public.gov_backfill_repair_drafts_dry_run() RETURNS jsonb LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'would_correct_to_draft', (SELECT count(*) FROM registration_applications r WHERE r.kind='dealer' AND r.attempt_no=1 AND r.state='pending_review'
        AND r.decision_reason = 'Initial governance backfill from legacy status' AND NOT gov__dealer_has_submission(r.user_id)
        AND NOT EXISTS (SELECT 1 FROM account_status_events e WHERE e.user_id=r.user_id AND e.lifecycle='registration' AND e.action <> 'backfill_correction')),
    'kept_as_pending_review_genuine_submission', (SELECT count(*) FROM registration_applications r WHERE r.kind='dealer' AND r.state='pending_review' AND gov__dealer_has_submission(r.user_id)),
    'untouched_other_states', (SELECT count(*) FROM registration_applications r WHERE r.kind='dealer' AND r.state <> 'pending_review')
  ) $$;

CREATE OR REPLACE FUNCTION public.gov_backfill_repair_drafts_apply() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_n int; v_corr uuid := gen_random_uuid();
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('kayad:backfill:draft-repair'));
  WITH fixed AS (
    UPDATE registration_applications r
       SET state = 'draft', submitted_at = NULL, updated_at = now(), correlation_id = v_corr,
           decision_reason = 'Initial governance backfill from legacy status [draft-corrected]'
     WHERE r.kind='dealer' AND r.attempt_no=1 AND r.state='pending_review'
       AND r.decision_reason = 'Initial governance backfill from legacy status'
       AND NOT gov__dealer_has_submission(r.user_id)
       AND NOT EXISTS (SELECT 1 FROM account_status_events e WHERE e.user_id=r.user_id AND e.lifecycle='registration' AND e.action <> 'backfill_correction')
    RETURNING r.user_id)
  INSERT INTO account_status_events(lifecycle, user_id, kind, from_state, to_state, action, actor_id, reason, correlation_id, outcome)
  SELECT 'registration', user_id, 'dealer', 'pending_review', 'draft', 'backfill_correction', NULL,
         'Backfill correction: dealer never submitted verification; application is a draft, not pending review', v_corr, 'success' FROM fixed;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN jsonb_build_object('corrected_to_draft', v_n, 'correlation_id', v_corr);
END $$;
REVOKE ALL ON FUNCTION public.gov_backfill_repair_drafts_dry_run(), public.gov_backfill_repair_drafts_apply(), public.gov__backfill_reg_state(uuid,text,text), public.gov__backfill_submitted_at(uuid,text,text,timestamptz) FROM PUBLIC, anon, authenticated;

-- POSTCONDITION (run after apply; expected 0):
--   SELECT count(*) FROM registration_applications r WHERE kind='dealer' AND state='pending_review' AND NOT gov__dealer_has_submission(user_id);
