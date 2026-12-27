-- Support assignment integrity: close the read/write TOCTOU window across the service and existing RPCs.
-- Runs after 20261220120000_kayard_identifier_rename, preserving all signatures, transitions, row version,
-- customer ownership, internal-note privacy and service-role privileges. No new tables or public access.
-- CREATE OR REPLACE preserves existing grants; explicitly reassert those bounds below.
BEGIN;
CREATE OR REPLACE FUNCTION kayard_support_append_message(
  p_ticket_id uuid, p_actor_id uuid, p_actor_kind text, p_content text,
  p_is_internal boolean DEFAULT false, p_reopen_window_days integer DEFAULT 14
) RETURNS jsonb
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_t support_tickets%ROWTYPE; v_msg jsonb; v_now timestamptz := now();
  v_status text; v_reopened boolean := false; v_first boolean := false;
BEGIN
  IF p_actor_kind NOT IN ('customer','staff') THEN RAISE EXCEPTION 'SUPPORT_ACTOR_INVALID' USING ERRCODE='P0001'; END IF;
  IF NULLIF(btrim(p_content),'') IS NULL THEN RAISE EXCEPTION 'SUPPORT_MESSAGE_EMPTY' USING ERRCODE='P0001'; END IF;
  IF char_length(p_content) > 5000 THEN RAISE EXCEPTION 'SUPPORT_MESSAGE_TOO_LONG' USING ERRCODE='P0001'; END IF;
  SELECT * INTO v_t FROM support_tickets WHERE id = p_ticket_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SUPPORT_TICKET_NOT_FOUND' USING ERRCODE='P0001'; END IF;
  IF p_actor_kind = 'customer' THEN
    IF v_t.user_id IS DISTINCT FROM p_actor_id THEN RAISE EXCEPTION 'SUPPORT_TICKET_NOT_FOUND' USING ERRCODE='P0001'; END IF;
    IF p_is_internal THEN RAISE EXCEPTION 'SUPPORT_INTERNAL_FORBIDDEN' USING ERRCODE='P0001'; END IF;
  END IF;
  -- Keep the case-level assignment guard under the same row lock as the append.
  IF p_actor_kind = 'staff' AND v_t.assigned_to IS NOT NULL AND v_t.assigned_to IS DISTINCT FROM p_actor_id THEN
    RAISE EXCEPTION 'SUPPORT_ASSIGNED_TO_OTHER' USING ERRCODE='P0001';
  END IF;
  IF v_t.status = 'closed' THEN RAISE EXCEPTION 'SUPPORT_TICKET_CLOSED' USING ERRCODE='P0001'; END IF;

  v_status := v_t.status;
  IF p_actor_kind = 'customer' THEN
    IF v_t.status = 'resolved' THEN
      IF v_t.resolved_at IS NOT NULL AND v_t.resolved_at < v_now - make_interval(days => GREATEST(p_reopen_window_days,0)) THEN
        RAISE EXCEPTION 'SUPPORT_REOPEN_WINDOW_EXPIRED' USING ERRCODE='P0001';
      END IF;
      v_status := 'open'; v_reopened := true;
    ELSIF v_t.status = 'waiting_on_user' THEN v_status := 'in_progress';
    END IF;
  ELSIF NOT p_is_internal THEN
    IF v_t.status = 'open' THEN v_status := 'in_progress'; END IF;
    v_first := v_t.first_response_at IS NULL;
  END IF;

  v_msg := jsonb_build_object('id', gen_random_uuid(), 'sender', p_actor_id, 'senderKind', p_actor_kind,
    'senderRole', CASE WHEN p_actor_kind='staff' THEN 'support' ELSE 'customer' END,
    'content', btrim(p_content), 'isInternal', COALESCE(p_is_internal,false), 'attachments','[]'::jsonb, 'createdAt', v_now);

  UPDATE support_tickets SET
    messages = COALESCE(messages,'[]'::jsonb) || jsonb_build_array(v_msg),
    message_count = COALESCE(message_count,0) + 1,
    first_response_at = CASE WHEN v_first THEN v_now ELSE first_response_at END,
    status = v_status,
    resolved_at = CASE WHEN v_reopened THEN NULL ELSE resolved_at END,
    closed_at = CASE WHEN v_reopened THEN NULL ELSE closed_at END,
    reopened_at = CASE WHEN v_reopened THEN v_now ELSE reopened_at END,
    reopen_count = reopen_count + CASE WHEN v_reopened THEN 1 ELSE 0 END,
    last_customer_message_at = CASE WHEN p_actor_kind='customer' THEN v_now ELSE last_customer_message_at END,
    last_staff_message_at = CASE WHEN p_actor_kind='staff' AND NOT p_is_internal THEN v_now ELSE last_staff_message_at END,
    row_version = row_version + 1, updated_at = v_now
  WHERE id = p_ticket_id;

  RETURN jsonb_build_object('message', v_msg, 'status', v_status, 'reopened', v_reopened,
                            'firstResponse', v_first, 'previousStatus', v_t.status);
END $$;

-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION kayard_support_update_case(
  p_ticket_id uuid, p_actor_id uuid, p_expected_version integer,
  p_status text DEFAULT NULL, p_priority text DEFAULT NULL,
  p_assigned_to uuid DEFAULT NULL, p_escalated_to uuid DEFAULT NULL,
  p_resolution_note text DEFAULT NULL, p_clear_assignee boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE v_t support_tickets%ROWTYPE; v_now timestamptz := now(); v_new text; v_changes jsonb := '{}'::jsonb;
BEGIN
  SELECT * INTO v_t FROM support_tickets WHERE id = p_ticket_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SUPPORT_TICKET_NOT_FOUND' USING ERRCODE='P0001'; END IF;
  IF p_expected_version IS NOT NULL AND p_expected_version <> v_t.row_version THEN
    RAISE EXCEPTION 'SUPPORT_VERSION_CONFLICT' USING ERRCODE='P0001';
  END IF;
  -- A pure assignment/reassignment stays allowed; work on someone else's case does not.
  IF v_t.assigned_to IS NOT NULL AND v_t.assigned_to IS DISTINCT FROM p_actor_id
     AND (p_status IS NOT NULL OR p_priority IS NOT NULL OR p_escalated_to IS NOT NULL
       OR NULLIF(btrim(COALESCE(p_resolution_note,'')), '') IS NOT NULL) THEN
    RAISE EXCEPTION 'SUPPORT_ASSIGNED_TO_OTHER' USING ERRCODE='P0001';
  END IF;
  IF p_priority IS NOT NULL AND p_priority NOT IN ('low','medium','high','urgent') THEN RAISE EXCEPTION 'SUPPORT_PRIORITY_INVALID' USING ERRCODE='P0001'; END IF;
  IF p_assigned_to IS NOT NULL AND NOT kayard_support_is_staff_user(p_assigned_to) THEN RAISE EXCEPTION 'SUPPORT_ASSIGNEE_INVALID' USING ERRCODE='P0001'; END IF;
  IF p_escalated_to IS NOT NULL AND NOT kayard_support_is_staff_user(p_escalated_to) THEN RAISE EXCEPTION 'SUPPORT_ASSIGNEE_INVALID' USING ERRCODE='P0001'; END IF;
  IF v_t.status = 'closed' THEN RAISE EXCEPTION 'SUPPORT_TICKET_CLOSED' USING ERRCODE='P0001'; END IF;

  v_new := v_t.status;
  IF p_escalated_to IS NOT NULL AND p_status IS NULL THEN p_status := 'escalated'; END IF;
  IF p_status IS NOT NULL AND p_status <> v_t.status THEN
    IF p_status NOT IN ('open','in_progress','waiting_on_user','waiting_on_internal','escalated','resolved','closed') THEN
      RAISE EXCEPTION 'SUPPORT_STATUS_INVALID' USING ERRCODE='P0001'; END IF;
    IF NOT kayard_support_transition_allowed(v_t.status, p_status) THEN
      RAISE EXCEPTION 'SUPPORT_TRANSITION_INVALID' USING ERRCODE='P0001'; END IF;
    IF p_status = 'resolved' AND NULLIF(btrim(COALESCE(p_resolution_note,'')),'') IS NULL THEN
      RAISE EXCEPTION 'SUPPORT_RESOLUTION_NOTE_REQUIRED' USING ERRCODE='P0001'; END IF;
    v_new := p_status;
  END IF;

  UPDATE support_tickets SET
    status = v_new,
    priority = COALESCE(p_priority, priority),
    assigned_to = CASE WHEN p_clear_assignee THEN NULL ELSE COALESCE(p_assigned_to, assigned_to) END,
    escalated_to = COALESCE(p_escalated_to, escalated_to),
    escalated = escalated OR v_new = 'escalated',
    resolution_notes = CASE WHEN v_new = 'resolved' AND v_t.status <> 'resolved' THEN btrim(p_resolution_note) ELSE resolution_notes END,
    resolved_at = CASE WHEN v_new = 'resolved' AND v_t.status <> 'resolved' THEN v_now
                       WHEN v_new = 'in_progress' AND v_t.status = 'resolved' THEN NULL ELSE resolved_at END,
    closed_at = CASE WHEN v_new = 'closed' THEN v_now ELSE closed_at END,
    closed_by = CASE WHEN v_new = 'closed' THEN p_actor_id ELSE closed_by END,
    row_version = row_version + 1, updated_at = v_now
  WHERE id = p_ticket_id;

  v_changes := jsonb_build_object('from', v_t.status, 'to', v_new, 'priority', p_priority,
                                  'assignedTo', p_assigned_to, 'escalatedTo', p_escalated_to, 'cleared', p_clear_assignee);
  INSERT INTO audit_logs(actor_id, action, entity_type, entity_id, details, actor_role)
  VALUES (p_actor_id, 'support.case_updated', 'support_ticket', p_ticket_id, v_changes, 'support_staff');

  RETURN jsonb_build_object('id', p_ticket_id, 'status', v_new, 'previousStatus', v_t.status, 'rowVersion', v_t.row_version + 1,
                            'userId', v_t.user_id, 'assignedTo', COALESCE(p_assigned_to, v_t.assigned_to));
END $$;

-- ---------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.kayard_support_append_message(uuid,uuid,text,text,boolean,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_support_append_message(uuid,uuid,text,text,boolean,integer) TO service_role;
REVOKE ALL ON FUNCTION public.kayard_support_update_case(uuid,uuid,integer,text,text,uuid,uuid,text,boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_support_update_case(uuid,uuid,integer,text,text,uuid,uuid,text,boolean) TO service_role;
COMMIT;
