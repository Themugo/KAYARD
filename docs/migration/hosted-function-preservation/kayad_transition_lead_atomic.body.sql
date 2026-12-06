
DECLARE
  v_lead leads%ROWTYPE;
  v_old_stage TEXT;
  v_now TIMESTAMPTZ := now();
  v_allowed BOOLEAN := false;
BEGIN
  IF p_new_stage NOT IN ('new','contacted','negotiating','test_drive','inspectionBooked','reserved','escrow_started','sold','lost') THEN
    RAISE EXCEPTION 'Invalid lead stage: %', p_new_stage;
  END IF;
  SELECT * INTO v_lead FROM leads WHERE id=p_lead_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lead not found'; END IF;

  v_allowed := CASE v_lead.stage
    WHEN 'new' THEN p_new_stage IN ('contacted','negotiating','lost')
    WHEN 'contacted' THEN p_new_stage IN ('negotiating','test_drive','inspectionBooked','lost')
    WHEN 'negotiating' THEN p_new_stage IN ('test_drive','inspectionBooked','reserved','lost')
    WHEN 'test_drive' THEN p_new_stage IN ('negotiating','inspectionBooked','reserved','lost')
    WHEN 'inspectionBooked' THEN p_new_stage IN ('negotiating','reserved','escrow_started','lost')
    WHEN 'reserved' THEN p_new_stage IN ('negotiating','escrow_started','sold','lost')
    WHEN 'escrow_started' THEN p_new_stage IN ('sold','lost')
    WHEN 'sold' THEN false
    WHEN 'lost' THEN p_new_stage IN ('new','contacted','negotiating')
    ELSE false
  END;
  IF v_lead.stage = p_new_stage THEN RETURN to_jsonb(v_lead); END IF;
  v_old_stage := v_lead.stage;
  IF NOT v_allowed THEN RAISE EXCEPTION 'Invalid lead stage transition: % -> %', v_lead.stage, p_new_stage; END IF;

  UPDATE leads SET
    stage=p_new_stage,
    converted_at=CASE WHEN p_new_stage='sold' THEN COALESCE(converted_at,v_now) ELSE converted_at END,
    lost_at=CASE WHEN p_new_stage='lost' THEN COALESCE(lost_at,v_now) ELSE lost_at END,
    last_activity_at=v_now,
    updated_at=v_now
  WHERE id=p_lead_id
  RETURNING * INTO v_lead;

  INSERT INTO lead_activities(lead,type,actor,actor_type,description,metadata)
  VALUES (p_lead_id,'stage_changed',p_actor_id,'dealer','Lead stage changed',jsonb_build_object('oldStage',v_old_stage,'newStage',p_new_stage));

  RETURN to_jsonb(v_lead);
END 