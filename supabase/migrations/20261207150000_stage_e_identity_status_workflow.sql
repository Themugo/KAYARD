-- Stage E3: single authoritative account status workflow (suspend / ban / deactivate / restore) with role rank, superadmin protection,
-- last-active-superadmin guard, approval for privileged targets, session revocation and audit, all in ONE transaction.
-- New function only: the hosted kayad_admin_execute_identity_action is NOT replaced here (it is hosted-only; baseline capture DEC-M1 must precede changing it).
-- Until that executor delegates to this function, the defect D4 A1/A2 remains on hosted. NOT APPLIED TO HOSTED.
-- Depends on: users(role,status,is_banned,deactivated_at,name), refresh_tokens(user,is_revoked,revoked_at,revoke_reason), user_auth(user_id,token_version), audit_logs.
-- Privileged-target approval uses admin_action_requests (hosted-only) with capability 'roles.manage' (superadmin-only, approval required in the hosted registry);
-- if that table is absent the privileged paths fail closed.
-- Rollback: DROP FUNCTION public.kayad_identity_set_status(uuid,uuid,text,text,uuid) (no data created).
CREATE OR REPLACE FUNCTION public.kayad_identity_set_status(p_actor uuid, p_target uuid, p_new_status text, p_reason text, p_request_id uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  a public.users%ROWTYPE; t public.users%ROWTYPE;
  v_ar int; v_tr int; v_priv boolean; v_ok boolean := false; v_req record; v_others int; v_revoked int := 0;
BEGIN
  IF p_new_status NOT IN ('suspended','banned','deactivated','active') THEN RAISE EXCEPTION 'IDENTITY_INVALID_STATUS: %', p_new_status USING ERRCODE = '22023'; END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) < 5 THEN RAISE EXCEPTION 'IDENTITY_REASON_REQUIRED' USING ERRCODE = '22023'; END IF;
  IF p_actor IS NULL OR p_target IS NULL THEN RAISE EXCEPTION 'IDENTITY_ACTOR_AND_TARGET_REQUIRED' USING ERRCODE = '22023'; END IF;
  IF p_actor = p_target THEN RAISE EXCEPTION 'IDENTITY_SELF_ACTION_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  -- serialise all privileged identity changes: prevents two superadmins removing each other concurrently
  PERFORM pg_advisory_xact_lock(hashtext('kayad:identity:privileged'));
  SELECT * INTO a FROM public.users WHERE id = p_actor FOR UPDATE;
  IF NOT FOUND OR a.status <> 'approved' OR COALESCE(a.is_banned,false) OR a.deactivated_at IS NOT NULL OR a.role NOT IN ('admin','superadmin') THEN
    RAISE EXCEPTION 'IDENTITY_ACTOR_NOT_ACTIVE_ADMIN' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO t FROM public.users WHERE id = p_target FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'IDENTITY_TARGET_NOT_FOUND' USING ERRCODE = '02000'; END IF;
  v_ar := CASE a.role WHEN 'superadmin' THEN 3 WHEN 'admin' THEN 2 ELSE 1 END;
  v_tr := CASE t.role WHEN 'superadmin' THEN 3 WHEN 'admin' THEN 2 ELSE 1 END;
  IF v_tr >= 2 THEN
    -- admin or superadmin target: only a superadmin may act, and only with an approved request from a DIFFERENT active superadmin (D5 authority matrix)
    IF a.role <> 'superadmin' THEN RAISE EXCEPTION 'IDENTITY_RANK_FORBIDDEN: % cannot act on %', a.role, t.role USING ERRCODE = '42501'; END IF;
    IF p_request_id IS NULL OR to_regclass('public.admin_action_requests') IS NULL THEN RAISE EXCEPTION 'IDENTITY_APPROVAL_REQUIRED' USING ERRCODE = '42501'; END IF;
    EXECUTE 'SELECT id, status, actor_id, approved_by, capability, target_id FROM public.admin_action_requests WHERE id = $1 FOR UPDATE' INTO v_req USING p_request_id;
    IF v_req.id IS NULL OR v_req.status <> 'approved' OR v_req.capability <> 'roles.manage' OR v_req.actor_id <> p_actor OR v_req.target_id IS DISTINCT FROM p_target
       OR v_req.approved_by IS NULL OR v_req.approved_by = p_actor
       OR NOT EXISTS (SELECT 1 FROM public.users u WHERE u.id = v_req.approved_by AND u.role = 'superadmin' AND u.status = 'approved' AND NOT COALESCE(u.is_banned,false) AND u.deactivated_at IS NULL) THEN
      RAISE EXCEPTION 'IDENTITY_APPROVAL_INVALID' USING ERRCODE = '42501';
    END IF;
    EXECUTE 'UPDATE public.admin_action_requests SET status = ''executed'', executed_at = now(), updated_at = now() WHERE id = $1' USING p_request_id;
  END IF;
  -- last active superadmin protection
  IF t.role = 'superadmin' AND p_new_status <> 'active' THEN
    SELECT count(*) INTO v_others FROM public.users u WHERE u.role = 'superadmin' AND u.id <> t.id AND u.status = 'approved' AND NOT COALESCE(u.is_banned,false) AND u.deactivated_at IS NULL;
    IF v_others < 1 THEN RAISE EXCEPTION 'IDENTITY_LAST_ACTIVE_SUPERADMIN' USING ERRCODE = '42501'; END IF;
  END IF;
  IF p_new_status = 'active' THEN
    UPDATE public.users SET status = 'approved', is_banned = false, deactivated_at = NULL, updated_at = now() WHERE id = t.id;
  ELSE
    UPDATE public.users SET
      status = CASE WHEN p_new_status = 'suspended' THEN 'suspended' ELSE status END,
      is_banned = CASE WHEN p_new_status = 'banned' THEN true ELSE is_banned END,
      deactivated_at = CASE WHEN p_new_status = 'deactivated' THEN now() ELSE deactivated_at END, updated_at = now()
    WHERE id = t.id;
    -- session revocation in the same transaction
    UPDATE public.refresh_tokens SET is_revoked = true, revoked_at = now(), revoke_reason = 'account_' || p_new_status WHERE "user" = t.id AND COALESCE(is_revoked,false) = false;
    GET DIAGNOSTICS v_revoked = ROW_COUNT;
    UPDATE public.user_auth SET token_version = COALESCE(token_version,0) + 1, updated_at = now() WHERE user_id = t.id;
  END IF;
  INSERT INTO public.audit_logs(actor_id, action, entity_type, entity_id, details, actor_role, actor_name, created_at)
  VALUES (a.id, 'identity_status_' || p_new_status, 'user', t.id,
          jsonb_build_object('reason', p_reason, 'requestId', p_request_id, 'targetRole', t.role, 'previous', jsonb_build_object('status', t.status, 'is_banned', t.is_banned, 'deactivated', t.deactivated_at IS NOT NULL), 'sessionsRevoked', v_revoked),
          a.role, a.name, now());
  RETURN jsonb_build_object('target', t.id, 'status', p_new_status, 'sessionsRevoked', v_revoked);
END $$;
REVOKE ALL ON FUNCTION public.kayad_identity_set_status(uuid,uuid,text,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayad_identity_set_status(uuid,uuid,text,text,uuid) TO service_role;
