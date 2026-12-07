-- E1 / M3 — Transition functions (access + registration), legacy synchronisation and the legacy-write guard.
-- Every function: single transaction, row-locked, idempotent (same action on the same state returns changed=false, no event), mandatory reasons,
-- append-only event + pending notification row + audit_logs row written IN THE SAME TRANSACTION (no committed-but-unaudited state).
-- Permission checks (who may call which action) live in backend/config/adminPermissions.js; this layer enforces structural invariants.
-- Rollback: supabase/rollbacks/20261209120000_gov_transition_functions.down.sql

-- ───────── legacy projection (the ONLY writer of users.status / is_banned / deactivated_at once the guard is enforced) ─────────
CREATE OR REPLACE FUNCTION public.gov__derive_legacy_status(p_access text, p_reg text, p_current text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_access = 'suspended' THEN 'suspended'
    WHEN p_reg IN ('draft','pending_review','correction_required','reset_for_reapplication') THEN 'pending'
    WHEN p_reg = 'approved' THEN 'approved'
    WHEN p_reg = 'rejected' THEN 'rejected'
    WHEN p_current = 'suspended' THEN 'approved'   -- no application record (e.g. staff): leaving suspension returns to approved
    ELSE COALESCE(p_current, 'approved') END
$$;

CREATE OR REPLACE FUNCTION public.gov__latest_reg_state(p_user uuid) RETURNS text LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT state FROM registration_applications WHERE user_id = p_user ORDER BY (kind = 'dealer') DESC, updated_at DESC, attempt_no DESC LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.gov__sync_legacy(p_user uuid) RETURNS void LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE u users%ROWTYPE;
BEGIN
  SELECT * INTO u FROM users WHERE id = p_user;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM set_config('gov.sync', 'on', true);
  UPDATE users SET
    status = gov__derive_legacy_status(u.access_state, gov__latest_reg_state(u.id), u.status),
    is_banned = (u.access_state = 'banned'),
    deactivated_at = CASE WHEN u.access_state = 'deactivated' THEN COALESCE(u.deactivated_at, now()) ELSE NULL END,
    updated_at = now()
  WHERE id = u.id;
  PERFORM set_config('gov.sync', 'off', true);   -- the permission is scoped to this projection write only, never to the rest of the transaction
END $$;

-- drift between the authoritative lifecycle and the legacy projection (expected: 0 rows once synced)
CREATE OR REPLACE FUNCTION public.gov_consistency_report() RETURNS TABLE(user_id uuid, legacy_status text, derived_status text, legacy_banned boolean, derived_banned boolean, legacy_deactivated boolean, derived_deactivated boolean)
LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  SELECT u.id, u.status, gov__derive_legacy_status(u.access_state, gov__latest_reg_state(u.id), u.status),
         COALESCE(u.is_banned,false), u.access_state = 'banned', u.deactivated_at IS NOT NULL, u.access_state = 'deactivated'
    FROM users u
   WHERE u.status IS DISTINCT FROM gov__derive_legacy_status(u.access_state, gov__latest_reg_state(u.id), u.status)
      OR COALESCE(u.is_banned,false) <> (u.access_state = 'banned')
      OR (u.deactivated_at IS NOT NULL) <> (u.access_state = 'deactivated')
$$;

-- guard: no independent legacy writes once enforce mode is on
CREATE OR REPLACE FUNCTION public.gov__guard_legacy_columns() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF (NEW.status IS DISTINCT FROM OLD.status OR NEW.is_banned IS DISTINCT FROM OLD.is_banned OR NEW.deactivated_at IS DISTINCT FROM OLD.deactivated_at)
     AND COALESCE(current_setting('gov.sync', true), '') <> 'on'
     AND COALESCE((SELECT value FROM governance_settings WHERE key = 'legacy_lock_mode'), 'off') = 'enforce' THEN
    RAISE EXCEPTION 'GOV_LEGACY_STATUS_READONLY: users.status/is_banned/deactivated_at are written only by the governance transition functions' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_gov_guard_legacy_columns ON public.users;
CREATE TRIGGER trg_gov_guard_legacy_columns BEFORE UPDATE OF status, is_banned, deactivated_at ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.gov__guard_legacy_columns();

-- shared: write evidence (event + pending notification + audit_logs) in the caller's transaction
CREATE OR REPLACE FUNCTION public.gov__record(p_lifecycle text, p_user uuid, p_kind text, p_from text, p_to text, p_action text, p_actor uuid, p_reason text, p_evidence text, p_scope jsonb, p_corr uuid, p_notify boolean, p_extra jsonb DEFAULT '{}'::jsonb)
RETURNS uuid LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE v_id uuid; a users%ROWTYPE;
BEGIN
  INSERT INTO account_status_events(lifecycle, user_id, kind, from_state, to_state, action, actor_id, reason, evidence_ref, scope, correlation_id)
  VALUES (p_lifecycle, p_user, p_kind, p_from, p_to, p_action, p_actor, p_reason, p_evidence, p_scope, p_corr) RETURNING id INTO v_id;
  INSERT INTO account_event_notifications(event_id, state) VALUES (v_id, CASE WHEN p_notify THEN 'pending' ELSE 'not_required' END);
  SELECT * INTO a FROM users WHERE id = p_actor;
  INSERT INTO audit_logs(actor_id, action, entity_type, entity_id, details, actor_role, actor_name, created_at)
  VALUES (p_actor, 'gov_' || p_lifecycle || '_' || p_action, 'user', p_user,
          jsonb_build_object('from', p_from, 'to', p_to, 'reason', p_reason, 'correlationId', p_corr, 'eventId', v_id) || COALESCE(p_extra, '{}'::jsonb),
          a.role, a.name, now());
  RETURN v_id;
END $$;

-- ───────── ACCESS lifecycle ─────────
CREATE OR REPLACE FUNCTION public.gov_transition_access(
  p_actor uuid, p_target uuid, p_action text, p_reason text,
  p_scope jsonb DEFAULT NULL, p_evidence_ref text DEFAULT NULL, p_correlation uuid DEFAULT NULL,
  p_via_dealer_workflow boolean DEFAULT false, p_ends_at timestamptz DEFAULT NULL, p_review_at timestamptz DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  a users%ROWTYPE; t users%ROWTYPE; v_corr uuid := COALESCE(p_correlation, gen_random_uuid());
  v_to text; v_from text; v_scope jsonb; v_revoked int := 0; v_ev uuid; v_revoke boolean := false;
BEGIN
  IF p_action = 'lift_ban' THEN RAISE EXCEPTION 'GOV_APPROVAL_REQUIRED: lifting a ban needs independent second-person approval (not available in E1)' USING ERRCODE = '42501'; END IF;
  IF p_action NOT IN ('suspend','unsuspend','ban','deactivate','reactivate') THEN RAISE EXCEPTION 'GOV_INVALID_ACTION: %', p_action USING ERRCODE = '22023'; END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) < 10 THEN RAISE EXCEPTION 'GOV_REASON_REQUIRED: a reason of at least 10 characters is mandatory' USING ERRCODE = '22023'; END IF;
  IF p_action = 'ban' AND (p_evidence_ref IS NULL OR length(btrim(p_evidence_ref)) < 3) THEN RAISE EXCEPTION 'GOV_EVIDENCE_REQUIRED: a ban needs an evidence reference' USING ERRCODE = '22023'; END IF;
  IF p_actor IS NULL OR p_target IS NULL THEN RAISE EXCEPTION 'GOV_ACTOR_AND_TARGET_REQUIRED' USING ERRCODE = '22023'; END IF;
  IF p_actor = p_target THEN RAISE EXCEPTION 'GOV_SELF_ACTION_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('kayad:identity:privileged'));   -- same key as kayad_identity_set_status: serialises privileged identity changes
  SELECT * INTO a FROM users WHERE id = p_actor FOR UPDATE;
  IF NOT FOUND OR a.role NOT IN ('admin','superadmin') OR a.access_state <> 'active' OR a.status <> 'approved' THEN RAISE EXCEPTION 'GOV_ACTOR_NOT_ACTIVE_ADMIN' USING ERRCODE = '42501'; END IF;
  SELECT * INTO t FROM users WHERE id = p_target FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'GOV_TARGET_NOT_FOUND' USING ERRCODE = '02000'; END IF;
  IF t.role = 'superadmin' OR COALESCE(t.super_admin, false) THEN RAISE EXCEPTION 'GOV_PROTECTED_IDENTITY: Super Admin accounts are changed only through the privileged-access workflow' USING ERRCODE = '42501'; END IF;
  IF t.role = 'admin' AND a.role <> 'superadmin' THEN RAISE EXCEPTION 'GOV_RANK_FORBIDDEN: only a Super Admin may act on an admin account' USING ERRCODE = '42501'; END IF;
  IF t.role = 'dealer' AND p_action IN ('suspend','unsuspend','ban') AND NOT p_via_dealer_workflow THEN
    RAISE EXCEPTION 'GOV_USE_DEALER_WORKFLOW: dealer suspension, reinstatement and restriction go through the dealer suspension request and Super Admin approval' USING ERRCODE = '42501';
  END IF;
  IF p_action IN ('deactivate','reactivate') AND a.role <> 'superadmin' THEN RAISE EXCEPTION 'GOV_RANK_FORBIDDEN: only a Super Admin may deactivate or reactivate' USING ERRCODE = '42501'; END IF;

  v_from := t.access_state;
  v_to := CASE p_action WHEN 'suspend' THEN 'suspended' WHEN 'unsuspend' THEN 'active' WHEN 'ban' THEN 'banned' WHEN 'deactivate' THEN 'deactivated' ELSE 'active' END;
  IF v_from = v_to THEN   -- idempotent repeat: no event, no second state change
    RETURN jsonb_build_object('changed', false, 'from', v_from, 'to', v_to, 'correlationId', v_corr);
  END IF;
  IF NOT ( (p_action = 'suspend' AND v_from = 'active') OR (p_action = 'unsuspend' AND v_from = 'suspended')
        OR (p_action = 'ban' AND v_from IN ('active','suspended')) OR (p_action = 'deactivate' AND v_from IN ('active','suspended'))
        OR (p_action = 'reactivate' AND v_from = 'deactivated') ) THEN
    RAISE EXCEPTION 'GOV_INVALID_TRANSITION: % is not allowed from %', p_action, v_from USING ERRCODE = '55000';
  END IF;

  v_scope := '{"login":true,"publish":true,"sell":true,"bid":true,"financial":true}'::jsonb || COALESCE(p_scope, '{}'::jsonb);
  UPDATE users SET access_state = v_to WHERE id = t.id;   -- access_state is not a guarded legacy column

  IF p_action = 'suspend' THEN
    INSERT INTO account_restrictions(user_id, kind, scope, ends_at, review_at, reason, evidence_ref, created_by, correlation_id)
    VALUES (t.id, 'suspension', v_scope, p_ends_at, p_review_at, p_reason, p_evidence_ref, a.id, v_corr);
    v_revoke := COALESCE((v_scope->>'login')::boolean, true);
  ELSIF p_action = 'unsuspend' THEN
    UPDATE account_restrictions SET lifted_at = now(), lifted_by = a.id, lift_reason = p_reason WHERE user_id = t.id AND kind = 'suspension' AND lifted_at IS NULL;
  ELSIF p_action = 'ban' THEN
    INSERT INTO account_restrictions(user_id, kind, scope, reason, evidence_ref, created_by, correlation_id)
    VALUES (t.id, 'ban', '{"login":true,"publish":true,"sell":true,"bid":true,"financial":true}'::jsonb, p_reason, p_evidence_ref, a.id, v_corr);
    v_revoke := true;
  ELSIF p_action = 'deactivate' THEN v_revoke := true;
  END IF;

  IF v_revoke THEN
    UPDATE refresh_tokens SET is_revoked = true, revoked_at = now(), revoke_reason = 'account_' || v_to WHERE "user" = t.id AND COALESCE(is_revoked,false) = false;
    GET DIAGNOSTICS v_revoked = ROW_COUNT;
    UPDATE user_auth SET token_version = COALESCE(token_version,0) + 1, updated_at = now() WHERE user_id = t.id;
  END IF;

  PERFORM gov__sync_legacy(t.id);
  v_ev := gov__record('access', t.id, NULL, v_from, v_to, p_action, a.id, btrim(p_reason), p_evidence_ref, v_scope, v_corr, true,
                      jsonb_build_object('targetRole', t.role, 'sessionsRevoked', v_revoked));
  RETURN jsonb_build_object('changed', true, 'from', v_from, 'to', v_to, 'eventId', v_ev, 'correlationId', v_corr, 'sessionsRevoked', v_revoked);
END $$;

-- ───────── REGISTRATION lifecycle ─────────
CREATE OR REPLACE FUNCTION public.gov_transition_registration(
  p_actor uuid, p_target uuid, p_kind text, p_action text, p_reason text DEFAULT NULL,
  p_evidence_ref text DEFAULT NULL, p_notes text DEFAULT NULL, p_correlation uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  a users%ROWTYPE; t users%ROWTYPE; r registration_applications%ROWTYPE; n registration_applications%ROWTYPE;
  v_corr uuid := COALESCE(p_correlation, gen_random_uuid()); v_from text; v_to text; v_ev uuid; v_applicant_action boolean;
BEGIN
  IF p_action NOT IN ('start','submit','approve','request_correction','resubmit','reject','reset') THEN RAISE EXCEPTION 'GOV_INVALID_ACTION: %', p_action USING ERRCODE = '22023'; END IF;
  IF p_kind NOT IN ('personal','dealer','inspector','garage','other') THEN RAISE EXCEPTION 'GOV_INVALID_KIND: %', p_kind USING ERRCODE = '22023'; END IF;
  IF p_actor IS NULL OR p_target IS NULL THEN RAISE EXCEPTION 'GOV_ACTOR_AND_TARGET_REQUIRED' USING ERRCODE = '22023'; END IF;
  IF p_action IN ('request_correction','reject','reset') AND (p_reason IS NULL OR length(btrim(p_reason)) < 10) THEN RAISE EXCEPTION 'GOV_REASON_REQUIRED: a reason of at least 10 characters is mandatory' USING ERRCODE = '22023'; END IF;
  v_applicant_action := p_action IN ('start','submit','resubmit');
  PERFORM pg_advisory_xact_lock(hashtext('kayad:registration:' || p_target::text || ':' || p_kind));
  SELECT * INTO t FROM users WHERE id = p_target FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'GOV_TARGET_NOT_FOUND' USING ERRCODE = '02000'; END IF;
  IF t.role = ANY (gov__staff_roles()) THEN RAISE EXCEPTION 'GOV_STAFF_HAS_NO_APPLICATION: staff accounts do not use public registration' USING ERRCODE = '42501'; END IF;
  IF v_applicant_action THEN
    IF p_actor <> p_target THEN RAISE EXCEPTION 'GOV_ACTOR_MUST_BE_APPLICANT' USING ERRCODE = '42501'; END IF;
    SELECT * INTO a FROM users WHERE id = p_actor;
    IF t.access_state <> 'active' THEN RAISE EXCEPTION 'GOV_ACCOUNT_RESTRICTED: a % account cannot change its application', t.access_state USING ERRCODE = '42501'; END IF;
  ELSE
    IF p_actor = p_target THEN RAISE EXCEPTION 'GOV_SELF_ACTION_FORBIDDEN' USING ERRCODE = '42501'; END IF;
    SELECT * INTO a FROM users WHERE id = p_actor FOR UPDATE;
    IF NOT FOUND OR a.role NOT IN ('admin','superadmin') OR a.access_state <> 'active' OR a.status <> 'approved' THEN RAISE EXCEPTION 'GOV_ACTOR_NOT_ACTIVE_ADMIN' USING ERRCODE = '42501'; END IF;
  END IF;

  SELECT * INTO r FROM registration_applications WHERE user_id = p_target AND kind = p_kind ORDER BY attempt_no DESC LIMIT 1 FOR UPDATE;

  IF p_action = 'start' THEN
    IF FOUND THEN
      IF r.state IN ('draft','pending_review','correction_required','approved') THEN RETURN jsonb_build_object('changed', false, 'state', r.state, 'applicationId', r.id, 'correlationId', v_corr); END IF;
      RAISE EXCEPTION 'GOV_INVALID_TRANSITION: a % application must be reset by an administrator before applying again', r.state USING ERRCODE = '55000';
    END IF;
    INSERT INTO registration_applications(user_id, kind, attempt_no, state, correlation_id) VALUES (p_target, p_kind, 1, 'draft', v_corr) RETURNING * INTO n;
    PERFORM gov__sync_legacy(p_target);
    v_ev := gov__record('registration', p_target, p_kind, NULL, 'draft', 'start', p_actor, NULL, NULL, NULL, v_corr, false, jsonb_build_object('applicationId', n.id));
    RETURN jsonb_build_object('changed', true, 'from', NULL, 'to', 'draft', 'applicationId', n.id, 'eventId', v_ev, 'correlationId', v_corr);
  END IF;

  IF NOT FOUND THEN RAISE EXCEPTION 'GOV_NO_APPLICATION: no % application exists for this account', p_kind USING ERRCODE = '02000'; END IF;
  v_from := r.state;

  IF p_action = 'reset' THEN
    IF v_from = 'approved' THEN RAISE EXCEPTION 'GOV_RESET_NOT_ALLOWED: an approved application is corrected through the correction process, not reset' USING ERRCODE = '55000'; END IF;
    IF v_from = 'reset_for_reapplication' THEN RETURN jsonb_build_object('changed', false, 'state', v_from, 'correlationId', v_corr); END IF;
    -- a repeat (double click / second admin) finds the fresh, untouched reapplication draft and does nothing
    IF v_from = 'draft' AND r.prior_attempt_id IS NOT NULL THEN RETURN jsonb_build_object('changed', false, 'state', v_from, 'applicationId', r.id, 'correlationId', v_corr); END IF;
    UPDATE registration_applications SET state = 'reset_for_reapplication', reset_by = a.id, reset_reason = btrim(p_reason), decided_at = now(), updated_at = now(), correlation_id = v_corr WHERE id = r.id;
    INSERT INTO registration_applications(user_id, business_id, kind, attempt_no, prior_attempt_id, state, correlation_id)
    VALUES (r.user_id, r.business_id, r.kind, r.attempt_no + 1, r.id, 'draft', v_corr) RETURNING * INTO n;   -- same identity and business: no new user, no new business
    -- invalidate the open e-mail verification token only; password, reset token and ACCESS STATE are never touched
    UPDATE user_auth SET email_verify_token = NULL, email_verify_expire = NULL, updated_at = now() WHERE user_id = p_target;
    PERFORM gov__sync_legacy(p_target);
    v_ev := gov__record('registration', p_target, p_kind, v_from, 'reset_for_reapplication', 'reset', a.id, btrim(p_reason), p_evidence_ref, NULL, v_corr, true,
                        jsonb_build_object('priorApplicationId', r.id, 'newApplicationId', n.id, 'newAttemptNo', n.attempt_no, 'notes', left(COALESCE(p_notes,''), 1000)));
    RETURN jsonb_build_object('changed', true, 'from', v_from, 'to', 'reset_for_reapplication', 'newApplicationId', n.id, 'newAttemptNo', n.attempt_no, 'eventId', v_ev, 'correlationId', v_corr);
  END IF;

  v_to := CASE p_action WHEN 'submit' THEN 'pending_review' WHEN 'resubmit' THEN 'pending_review' WHEN 'approve' THEN 'approved' WHEN 'request_correction' THEN 'correction_required' WHEN 'reject' THEN 'rejected' END;
  IF v_from = v_to THEN RETURN jsonb_build_object('changed', false, 'state', v_from, 'applicationId', r.id, 'correlationId', v_corr); END IF;
  IF NOT ( (p_action = 'submit' AND v_from = 'draft') OR (p_action = 'resubmit' AND v_from = 'correction_required')
        OR (p_action IN ('approve','request_correction','reject') AND v_from = 'pending_review')
        OR (p_action = 'reject' AND v_from = 'correction_required') ) THEN
    RAISE EXCEPTION 'GOV_INVALID_TRANSITION: % is not allowed from %', p_action, v_from USING ERRCODE = '55000';
  END IF;
  IF p_action = 'approve' AND t.access_state <> 'active' THEN RAISE EXCEPTION 'GOV_ACCOUNT_RESTRICTED: approval does not lift a % restriction', t.access_state USING ERRCODE = '55000'; END IF;

  UPDATE registration_applications SET state = v_to, updated_at = now(), correlation_id = v_corr,
    submitted_at = CASE WHEN v_to = 'pending_review' THEN now() ELSE submitted_at END,
    decided_by = CASE WHEN v_applicant_action THEN decided_by ELSE a.id END,
    decided_at = CASE WHEN v_applicant_action THEN decided_at ELSE now() END,
    decision_reason = CASE WHEN v_applicant_action THEN decision_reason ELSE NULLIF(btrim(COALESCE(p_reason,'')), '') END
  WHERE id = r.id;
  PERFORM gov__sync_legacy(p_target);
  v_ev := gov__record('registration', p_target, p_kind, v_from, v_to, p_action, p_actor, NULLIF(btrim(COALESCE(p_reason,'')), ''), p_evidence_ref, NULL, v_corr,
                      p_action IN ('submit','approve','request_correction','reject'), jsonb_build_object('applicationId', r.id));
  RETURN jsonb_build_object('changed', true, 'from', v_from, 'to', v_to, 'applicationId', r.id, 'eventId', v_ev, 'correlationId', v_corr);
END $$;

REVOKE ALL ON FUNCTION public.gov_transition_access(uuid,uuid,text,text,jsonb,text,uuid,boolean,timestamptz,timestamptz),
  public.gov_transition_registration(uuid,uuid,text,text,text,text,text,uuid),
  public.gov__sync_legacy(uuid), public.gov__record(text,uuid,text,text,text,text,uuid,text,text,jsonb,uuid,boolean,jsonb),
  public.gov_consistency_report() FROM PUBLIC, anon, authenticated;
