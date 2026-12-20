-- ROLLBACK for 20261202100000_professional_assignment_gate.sql (R16B). NOT a migration: it lives in supabase/rollback and is never auto-applied.
-- Restores the four previous function definitions (verbatim from 20261020180000 / 20261201110000) and drops the two R16B helpers.
-- DATA IS KEPT: professional profiles, qualifications, events and every booking/job row are untouched.
-- Effect of rolling back: assignment and execution return to the earlier rule (legacy ghost_checker role for inspectors; no profile check for mechanics).
BEGIN;
CREATE OR REPLACE FUNCTION public.kayard_org_booking_assign(p_actor UUID, p_booking UUID, p_staff UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE bk inspection_bookings; acc JSONB; st inspection_staff; prov RECORD; urole TEXT; prev TEXT;
BEGIN
  SELECT * INTO bk FROM inspection_bookings WHERE id = p_booking FOR UPDATE;
  IF NOT FOUND THEN PERFORM kayard__org_fail('ORG_NOT_FOUND', 'booking not found'); END IF;
  acc := kayard_org_booking_access(p_booking, p_actor);
  IF acc IS NULL OR NOT (acc->>'can_manage')::boolean THEN PERFORM kayard__org_fail('ORG_NOT_FOUND', 'booking not found'); END IF;
  IF bk.status NOT IN ('booked', 'confirmed', 'inspector_assigned') THEN PERFORM kayard__org_fail('ORG_BOOKING_STATE', 'an inspector cannot be assigned at this stage'); END IF;
  SELECT * INTO st FROM inspection_staff WHERE id = p_staff FOR SHARE;
  IF NOT FOUND OR st.provider_id <> bk.provider_id THEN PERFORM kayard__org_fail('ORG_INVALID_INSPECTOR', 'that person is not a member of this organization'); END IF;
  SELECT lifecycle_stage, status, verification_status INTO prov FROM inspection_providers WHERE id = bk.provider_id FOR SHARE;
  IF prov.lifecycle_stage <> 'ACTIVE' OR prov.status <> 'active' OR prov.verification_status <> 'verified' THEN PERFORM kayard__org_fail('ORG_PROVIDER_NOT_ACTIVE', 'this business is not currently eligible to take jobs'); END IF;
  IF st.affiliation_status <> 'confirmed' OR NOT st.is_active THEN PERFORM kayard__org_fail('ORG_INVALID_INSPECTOR', 'inspector membership is not active'); END IF;
  IF st.access_role NOT IN ('inspector', 'technician') THEN PERFORM kayard__org_fail('ORG_INVALID_INSPECTOR', 'this member does not perform inspections'); END IF;
  IF NOT COALESCE(st.is_available, true) THEN PERFORM kayard__org_fail('ORG_INVALID_INSPECTOR', 'inspector is marked unavailable'); END IF;
  IF st.user_id IS NULL THEN PERFORM kayard__org_fail('ORG_INVALID_INSPECTOR', 'inspector has no linked user account'); END IF;
  SELECT role INTO urole FROM users WHERE id = st.user_id AND status = 'approved' AND COALESCE(is_banned, false) = false;
  IF urole IS NULL OR urole NOT IN ('ghost_checker', 'admin', 'superadmin') THEN PERFORM kayard__org_fail('ORG_INVALID_INSPECTOR', 'inspector account is not authorized to inspect'); END IF;
  IF st.branch_id IS NOT NULL AND (bk.branch_id IS DISTINCT FROM st.branch_id) THEN PERFORM kayard__org_fail('ORG_BRANCH_MISMATCH', 'this inspector belongs to a different branch than the booking'); END IF;
  IF st.branch_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM inspection_branches WHERE id = st.branch_id AND status = 'active') THEN PERFORM kayard__org_fail('ORG_BRANCH_NOT_FOUND', 'the inspector''s branch is not active'); END IF;
  prev := bk.status;
  UPDATE inspection_bookings SET assigned_staff_id = p_staff, status = 'inspector_assigned', status_changed_at = now(), updated_at = now() WHERE id = p_booking RETURNING * INTO bk;
  PERFORM kayard__org_audit('booking', p_booking, prev, 'inspector_assigned', p_actor, 'inspector assigned', p_booking, p_staff);
  RETURN to_jsonb(bk);
END $$;

CREATE OR REPLACE FUNCTION public.kayard_org_booking_access(p_booking UUID, p_user UUID) RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE b RECORD; c RECORD; in_scope BOOLEAN; v BOOLEAN := false; m BOOLEAN := false; x BOOLEAN := false; r BOOLEAN := false;
BEGIN
  SELECT id, provider_id, branch_id, assigned_staff_id INTO b FROM inspection_bookings WHERE id = p_booking;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO c FROM kayard_org_context(b.provider_id, p_user) LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  in_scope := c.branch_id IS NULL OR b.branch_id IS NOT DISTINCT FROM c.branch_id;
  IF c.is_owner OR c.access_role IN ('org_admin', 'operations_manager') THEN v := true; m := true; x := true; r := true;
  ELSIF c.access_role = 'branch_manager' THEN IF in_scope THEN v := true; m := true; x := true; r := true; END IF;
  ELSIF c.access_role = 'report_reviewer' THEN IF in_scope THEN v := true; r := true; END IF;
  ELSIF c.access_role IN ('inspector', 'technician') THEN
    IF b.assigned_staff_id IS NOT NULL AND b.assigned_staff_id = c.staff_id THEN v := true; x := true; END IF;
  END IF;   -- finance: no operational booking access
  IF NOT (v OR m OR x OR r) THEN RETURN NULL; END IF;
  RETURN jsonb_build_object('provider_id', b.provider_id, 'branch_id', b.branch_id, 'role', c.access_role,
                            'staff_id', c.staff_id, 'can_view', v, 'can_manage', m, 'can_execute', x, 'can_review', r);
END $$;

CREATE OR REPLACE FUNCTION public.kayard__garage_assignable(p_staff UUID, p_provider UUID, p_kind TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM inspection_staff s JOIN users u ON u.id = s.user_id
   WHERE s.id = p_staff AND s.provider_id = p_provider AND s.affiliation_status = 'confirmed' AND s.is_active
     AND u.status = 'approved' AND COALESCE(u.is_banned, false) = false
     AND ((p_kind = 'repair' AND s.access_role IN ('mechanic', 'technician')) OR (p_kind = 'recovery' AND s.access_role = 'recovery_operator')))
$$;

CREATE OR REPLACE FUNCTION public.kayard_garage_job_act(p_actor UUID, p_job UUID, p_action TEXT, p_payload JSONB DEFAULT '{}') RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE j service_jobs; prov inspection_providers; c RECORD; member BOOLEAN; cust BOOLEAN; mgr BOOLEAN; adv BOOLEAN; exec_ BOOLEAN;
        card garage_job_cards; est garage_estimates; note TEXT; msg TEXT; kind TEXT; assignee UUID; sched TIMESTAMPTZ; prev TEXT; x JSONB; bad INT; BEGIN
  SELECT * INTO j FROM service_jobs WHERE id = p_job FOR UPDATE;
  IF NOT FOUND THEN PERFORM kayard__garage_fail('GARAGE_NOT_FOUND', 'service request not found'); END IF;
  prev := j.status; cust := (j.requester_id = p_actor);
  SELECT * INTO prov FROM inspection_providers WHERE id = j.provider_id;
  SELECT * INTO c FROM kayard_org_context(j.provider_id, p_actor) LIMIT 1; member := FOUND;
  IF NOT cust AND NOT member THEN PERFORM kayard__garage_fail('GARAGE_NOT_FOUND', 'service request not found'); END IF;   -- identical to "no such job"
  mgr := member AND (c.is_owner OR c.access_role = 'garage_admin');
  adv := mgr OR (member AND c.access_role = 'service_adviser');
  note := nullif(btrim(coalesce(p_payload->>'note', '')), ''); msg := nullif(btrim(coalesce(p_payload->>'message', '')), '');
  IF note IS NOT NULL AND char_length(note) > 2000 THEN PERFORM kayard__garage_fail('GARAGE_INVALID', 'note is too long'); END IF;
  IF msg IS NOT NULL AND char_length(msg) > 2000 THEN PERFORM kayard__garage_fail('GARAGE_INVALID', 'message is too long'); END IF;

  -- ---------------- customer actions ----------------
  IF p_action IN ('cancel', 'clarify_reply', 'estimate_accept', 'estimate_reject') THEN
    IF NOT cust THEN PERFORM kayard__garage_fail('GARAGE_FORBIDDEN', 'only the customer can do this'); END IF;
    IF p_action = 'cancel' THEN
      IF j.status NOT IN ('requested', 'clarification_requested', 'garage_accepted', 'quoted') THEN PERFORM kayard__garage_fail('GARAGE_INVALID_STATE', 'this request can no longer be cancelled here'); END IF;
      UPDATE garage_estimates SET status = 'superseded', updated_at = now() WHERE job_id = p_job AND status IN ('draft', 'sent');
      UPDATE service_jobs SET status = 'cancelled', cancelled_at = now(), cancellation_reason = left(note, 500), updated_at = now() WHERE id = p_job RETURNING * INTO j;
      PERFORM kayard__garage_event(p_job, 'cancelled_by_customer', p_actor, 'customer', jsonb_build_object('note', note));
    ELSIF p_action = 'clarify_reply' THEN
      IF j.status <> 'clarification_requested' THEN PERFORM kayard__garage_fail('GARAGE_INVALID_STATE', 'no clarification was requested'); END IF;
      IF note IS NULL THEN PERFORM kayard__garage_fail('GARAGE_INVALID', 'write your reply'); END IF;
      UPDATE service_jobs SET status = 'requested', updated_at = now() WHERE id = p_job RETURNING * INTO j;
      PERFORM kayard__garage_event(p_job, 'clarification_provided', p_actor, 'customer', jsonb_build_object('note', note));
    ELSE
      IF j.status <> 'quoted' THEN PERFORM kayard__garage_fail('GARAGE_INVALID_STATE', 'there is no estimate awaiting your decision'); END IF;
      SELECT * INTO est FROM garage_estimates WHERE id = nullif(p_payload->>'estimateId', '')::uuid AND job_id = p_job AND status = 'sent' FOR UPDATE;
      IF NOT FOUND THEN PERFORM kayard__garage_fail('GARAGE_INVALID_STATE', 'that estimate is not open for a decision'); END IF;
      IF est.valid_until IS NOT NULL AND est.valid_until < now() THEN
        UPDATE garage_estimates SET status = 'expired', updated_at = now() WHERE id = est.id;
        UPDATE service_jobs SET status = 'garage_accepted', quoted_amount = NULL, updated_at = now() WHERE id = p_job;
        PERFORM kayard__garage_event(p_job, 'estimate_expired', p_actor, 'customer', jsonb_build_object('version', est.version));
        RETURN jsonb_build_object('ok', false, 'code', 'GARAGE_ESTIMATE_EXPIRED', 'message', 'This estimate has expired. Ask the garage for a new one.');
      END IF;
      IF p_action = 'estimate_accept' THEN
        UPDATE garage_estimates SET status = 'accepted', decided_at = now(), decision_note = left(note, 1000), updated_at = now() WHERE id = est.id;
        UPDATE service_jobs SET status = 'accepted', accepted_at = now(), accepted_estimate_id = est.id, quoted_amount = est.total, updated_at = now() WHERE id = p_job RETURNING * INTO j;
        PERFORM kayard__garage_event(p_job, 'estimate_accepted', p_actor, 'customer', jsonb_build_object('version', est.version, 'total', est.total));
      ELSE
        UPDATE garage_estimates SET status = 'rejected', decided_at = now(), decision_note = left(note, 1000), updated_at = now() WHERE id = est.id;
        UPDATE service_jobs SET status = 'garage_accepted', quoted_amount = NULL, updated_at = now() WHERE id = p_job RETURNING * INTO j;
        PERFORM kayard__garage_event(p_job, 'estimate_rejected', p_actor, 'customer', jsonb_build_object('version', est.version, 'note', note));
      END IF;
    END IF;
    RETURN jsonb_build_object('ok', true, 'job', to_jsonb(j), 'previousStatus', prev);
  END IF;

  -- ---------------- provider actions (the actor must be a CURRENT member; membership is recomputed above) ----------------
  IF NOT member THEN PERFORM kayard__garage_fail('GARAGE_NOT_FOUND', 'service request not found'); END IF;
  IF prov.business_type IS DISTINCT FROM 'garage_business' THEN PERFORM kayard__garage_fail('GARAGE_INVALID', 'not a garage'); END IF;
  IF prov.lifecycle_stage <> 'ACTIVE' OR prov.verification_status <> 'verified' THEN PERFORM kayard__garage_fail('GARAGE_FORBIDDEN', 'this business is not currently active'); END IF;
  SELECT * INTO card FROM garage_job_cards WHERE job_id = p_job FOR UPDATE;
  exec_ := mgr OR (member AND card.id IS NOT NULL AND card.assigned_staff_id IS NOT NULL AND card.assigned_staff_id = c.staff_id
                   AND ((card.kind = 'repair' AND c.access_role IN ('mechanic', 'technician')) OR (card.kind = 'recovery' AND c.access_role = 'recovery_operator')));

  -- a member who is neither an adviser/manager nor the assigned executor cannot see this job at all: uniform "not found"
  IF NOT (adv OR exec_) THEN PERFORM kayard__garage_fail('GARAGE_NOT_FOUND', 'service request not found'); END IF;

  IF p_action = 'review_accept' THEN
    IF NOT adv THEN PERFORM kayard__garage_fail('GARAGE_FORBIDDEN', 'your role cannot review customer requests'); END IF;
    IF j.status <> 'requested' THEN PERFORM kayard__garage_fail('GARAGE_INVALID_STATE', 'only a new request can be accepted'); END IF;
    UPDATE service_jobs SET status = 'garage_accepted', reviewed_by = p_actor, reviewed_at = now(), decision_note = note, updated_at = now() WHERE id = p_job RETURNING * INTO j;
    PERFORM kayard__garage_event(p_job, 'request_accepted', p_actor, 'customer', jsonb_build_object('note', note));
  ELSIF p_action = 'review_decline' THEN
    IF NOT adv THEN PERFORM kayard__garage_fail('GARAGE_FORBIDDEN', 'your role cannot review customer requests'); END IF;
    IF j.status NOT IN ('requested', 'clarification_requested') THEN PERFORM kayard__garage_fail('GARAGE_INVALID_STATE', 'this request can no longer be declined'); END IF;
    IF note IS NULL THEN PERFORM kayard__garage_fail('GARAGE_REASON_REQUIRED', 'give the customer a reason'); END IF;
    UPDATE service_jobs SET status = 'declined', reviewed_by = p_actor, reviewed_at = now(), decision_note = note, updated_at = now() WHERE id = p_job RETURNING * INTO j;
    PERFORM kayard__garage_event(p_job, 'request_declined', p_actor, 'customer', jsonb_build_object('note', note));
  ELSIF p_action = 'review_clarify' THEN
    IF NOT adv THEN PERFORM kayard__garage_fail('GARAGE_FORBIDDEN', 'your role cannot review customer requests'); END IF;
    IF j.status <> 'requested' THEN PERFORM kayard__garage_fail('GARAGE_INVALID_STATE', 'only a new request can need clarification'); END IF;
    IF note IS NULL THEN PERFORM kayard__garage_fail('GARAGE_REASON_REQUIRED', 'say what you need to know'); END IF;
    UPDATE service_jobs SET status = 'clarification_requested', reviewed_by = p_actor, reviewed_at = now(), decision_note = note, updated_at = now() WHERE id = p_job RETURNING * INTO j;
    PERFORM kayard__garage_event(p_job, 'clarification_requested', p_actor, 'customer', jsonb_build_object('note', note));
  ELSIF p_action = 'estimate_send' THEN
    IF NOT adv THEN PERFORM kayard__garage_fail('GARAGE_FORBIDDEN', 'your role cannot send estimates'); END IF;
    IF j.status <> 'garage_accepted' THEN PERFORM kayard__garage_fail('GARAGE_INVALID_STATE', 'accept the request before sending an estimate'); END IF;
    SELECT * INTO est FROM garage_estimates WHERE job_id = p_job AND status = 'draft' FOR UPDATE;
    IF NOT FOUND THEN PERFORM kayard__garage_fail('GARAGE_INVALID_STATE', 'prepare an estimate first'); END IF;
    IF est.total <= 0 THEN PERFORM kayard__garage_fail('GARAGE_INVALID', 'an estimate must have a total above zero'); END IF;
    UPDATE garage_estimates SET status = 'sent', sent_at = now(), updated_at = now() WHERE id = est.id;
    UPDATE service_jobs SET status = 'quoted', quoted_amount = est.total, updated_at = now() WHERE id = p_job RETURNING * INTO j;
    PERFORM kayard__garage_event(p_job, 'estimate_sent', p_actor, 'customer', jsonb_build_object('version', est.version, 'total', est.total));
  ELSIF p_action = 'jobcard_create' THEN
    IF NOT adv THEN PERFORM kayard__garage_fail('GARAGE_FORBIDDEN', 'your role cannot open job cards'); END IF;
    IF j.status <> 'accepted' OR j.accepted_estimate_id IS NULL THEN PERFORM kayard__garage_fail('GARAGE_INVALID_STATE', 'a job card can be opened only after the customer accepts an estimate'); END IF;
    IF card.id IS NOT NULL THEN PERFORM kayard__garage_fail('GARAGE_CONFLICT', 'this request already has a job card'); END IF;
    kind := CASE WHEN j.category_code = 'roadside_recovery' THEN 'recovery' ELSE 'repair' END;
    assignee := nullif(p_payload->>'assignedStaffId', '')::uuid;
    IF assignee IS NOT NULL AND NOT kayard__garage_assignable(assignee, j.provider_id, kind) THEN PERFORM kayard__garage_fail('GARAGE_INVALID_ASSIGNEE', 'that person cannot be assigned to this kind of job'); END IF;
    sched := nullif(p_payload->>'scheduledAt', '')::timestamptz;
    INSERT INTO garage_job_cards (job_id, provider_id, kind, assigned_staff_id, symptoms, created_by) VALUES (p_job, j.provider_id, kind, assignee, j.symptoms, p_actor) RETURNING * INTO card;
    IF sched IS NOT NULL THEN UPDATE service_jobs SET status = 'scheduled', scheduled_at = sched, updated_at = now() WHERE id = p_job RETURNING * INTO j; END IF;
    PERFORM kayard__garage_event(p_job, 'jobcard_opened', p_actor, 'customer', jsonb_build_object('kind', kind, 'scheduledAt', sched));
  ELSIF p_action = 'jobcard_assign' THEN
    IF NOT adv THEN PERFORM kayard__garage_fail('GARAGE_FORBIDDEN', 'your role cannot assign work'); END IF;
    IF card.id IS NULL OR card.status IN ('completed', 'cancelled') THEN PERFORM kayard__garage_fail('GARAGE_INVALID_STATE', 'there is no open job card to assign'); END IF;
    assignee := nullif(p_payload->>'assignedStaffId', '')::uuid;
    IF assignee IS NULL OR NOT kayard__garage_assignable(assignee, j.provider_id, card.kind) THEN PERFORM kayard__garage_fail('GARAGE_INVALID_ASSIGNEE', 'that person cannot be assigned to this kind of job'); END IF;
    UPDATE garage_job_cards SET assigned_staff_id = assignee, updated_at = now() WHERE id = card.id RETURNING * INTO card;
    PERFORM kayard__garage_event(p_job, 'jobcard_assigned', p_actor, 'internal', jsonb_build_object('staffId', assignee));
  ELSIF p_action = 'jobcard_start' THEN
    IF NOT exec_ THEN PERFORM kayard__garage_fail('GARAGE_FORBIDDEN', 'only the assigned person or a manager can start this job'); END IF;
    IF card.id IS NULL OR card.status <> 'open' OR j.status NOT IN ('accepted', 'scheduled') THEN PERFORM kayard__garage_fail('GARAGE_INVALID_STATE', 'this job cannot be started'); END IF;
    IF card.assigned_staff_id IS NULL THEN PERFORM kayard__garage_fail('GARAGE_INVALID_STATE', 'assign the job to a person first'); END IF;
    UPDATE garage_job_cards SET status = 'in_progress', started_at = now(), updated_at = now() WHERE id = card.id RETURNING * INTO card;
    UPDATE service_jobs SET status = 'in_progress', started_at = now(), updated_at = now() WHERE id = p_job RETURNING * INTO j;
    PERFORM kayard__garage_event(p_job, 'work_started', p_actor, 'customer', '{}'::jsonb);
  ELSIF p_action = 'jobcard_update' THEN
    IF NOT exec_ THEN PERFORM kayard__garage_fail('GARAGE_FORBIDDEN', 'only the assigned person or a manager can update this job'); END IF;
    IF card.id IS NULL OR card.status NOT IN ('in_progress', 'awaiting_parts', 'quality_check') THEN PERFORM kayard__garage_fail('GARAGE_INVALID_STATE', 'this job is not in progress'); END IF;
    FOREACH x IN ARRAY ARRAY[p_payload->'workItems', p_payload->'partsUsed', p_payload->'checklist'] LOOP
      IF x IS NOT NULL AND (jsonb_typeof(x) <> 'array' OR jsonb_array_length(x) > 100) THEN PERFORM kayard__garage_fail('GARAGE_INVALID', 'work items, parts and checklist must be lists of at most 100 entries'); END IF;
    END LOOP;
    IF p_payload ? 'status' AND (p_payload->>'status') NOT IN ('in_progress', 'awaiting_parts', 'quality_check') THEN PERFORM kayard__garage_fail('GARAGE_INVALID', 'invalid job status'); END IF;
    IF p_payload ? 'internalNotes' AND char_length(coalesce(p_payload->>'internalNotes', '')) > 4000 THEN PERFORM kayard__garage_fail('GARAGE_INVALID', 'internal notes are too long'); END IF;
    UPDATE garage_job_cards SET
      work_items = coalesce(p_payload->'workItems', work_items), parts_used = coalesce(p_payload->'partsUsed', parts_used), checklist = coalesce(p_payload->'checklist', checklist),
      internal_notes = CASE WHEN p_payload ? 'internalNotes' THEN nullif(btrim(p_payload->>'internalNotes'), '') ELSE internal_notes END,
      status = coalesce(p_payload->>'status', status), updated_at = now() WHERE id = card.id RETURNING * INTO card;
    PERFORM kayard__garage_event(p_job, 'jobcard_updated', p_actor, 'internal', jsonb_build_object('status', card.status));
    IF msg IS NOT NULL THEN PERFORM kayard__garage_event(p_job, 'progress_update', p_actor, 'customer', jsonb_build_object('message', msg)); END IF;
  ELSIF p_action = 'jobcard_complete' THEN
    IF NOT exec_ THEN PERFORM kayard__garage_fail('GARAGE_FORBIDDEN', 'only the assigned person or a manager can complete this job'); END IF;
    IF card.id IS NULL OR card.status NOT IN ('in_progress', 'quality_check') THEN PERFORM kayard__garage_fail('GARAGE_INVALID_STATE', 'this job is not in progress'); END IF;
    SELECT count(*) INTO bad FROM jsonb_array_elements(card.checklist) e WHERE coalesce((e->>'done')::boolean, false) = false;
    IF bad > 0 THEN PERFORM kayard__garage_fail('GARAGE_CHECKLIST_INCOMPLETE', bad || ' checklist item(s) are not done'); END IF;
    UPDATE garage_job_cards SET status = 'completed', completed_at = now(), completed_by = p_actor, completion_note = left(note, 2000), updated_at = now() WHERE id = card.id RETURNING * INTO card;
    UPDATE service_jobs SET status = 'completed', completed_at = now(), final_amount = quoted_amount, updated_at = now() WHERE id = p_job RETURNING * INTO j;
    PERFORM kayard__garage_event(p_job, 'work_completed', p_actor, 'customer', jsonb_build_object('note', note));
  ELSIF p_action = 'post_update' THEN
    IF NOT (adv OR exec_) THEN PERFORM kayard__garage_fail('GARAGE_FORBIDDEN', 'your role cannot message the customer about this job'); END IF;
    IF msg IS NULL THEN PERFORM kayard__garage_fail('GARAGE_INVALID', 'write the update'); END IF;
    IF j.status IN ('cancelled', 'declined', 'completed') THEN PERFORM kayard__garage_fail('GARAGE_INVALID_STATE', 'this request is closed'); END IF;
    PERFORM kayard__garage_event(p_job, 'progress_update', p_actor, 'customer', jsonb_build_object('message', msg));
  ELSIF p_action = 'cancel_by_garage' THEN
    IF NOT mgr THEN PERFORM kayard__garage_fail('GARAGE_FORBIDDEN', 'only the owner or an administrator can cancel accepted work'); END IF;
    IF j.status NOT IN ('garage_accepted', 'quoted', 'accepted', 'scheduled') THEN PERFORM kayard__garage_fail('GARAGE_INVALID_STATE', 'this request can no longer be cancelled'); END IF;
    IF note IS NULL THEN PERFORM kayard__garage_fail('GARAGE_REASON_REQUIRED', 'give the customer a reason'); END IF;
    UPDATE garage_estimates SET status = 'superseded', updated_at = now() WHERE job_id = p_job AND status IN ('draft', 'sent');
    UPDATE garage_job_cards SET status = 'cancelled', updated_at = now() WHERE job_id = p_job AND status NOT IN ('completed', 'cancelled');
    UPDATE service_jobs SET status = 'cancelled', cancelled_at = now(), cancellation_reason = left(note, 500), updated_at = now() WHERE id = p_job RETURNING * INTO j;
    PERFORM kayard__garage_event(p_job, 'cancelled_by_garage', p_actor, 'customer', jsonb_build_object('note', note));
  ELSE
    PERFORM kayard__garage_fail('GARAGE_INVALID', 'unknown action');
  END IF;
  RETURN jsonb_build_object('ok', true, 'job', to_jsonb(j), 'previousStatus', prev, 'cardId', card.id);
END $$;

DROP FUNCTION IF EXISTS public.kayard_professional_grant_from_application(UUID, UUID, UUID);
DROP FUNCTION IF EXISTS public.kayard_professional_valid(UUID, TEXT);
NOTIFY pgrst, 'reload schema';
COMMIT;
