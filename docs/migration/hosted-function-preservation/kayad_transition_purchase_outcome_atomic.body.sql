
DECLARE v purchase_outcomes%ROWTYPE; v_allowed BOOLEAN := false;
BEGIN
  SELECT * INTO v FROM purchase_outcomes WHERE id=p_outcome_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Purchase outcome not found'; END IF;
  v_allowed := CASE
    WHEN v.status='payment_received' AND p_next_status IN ('ready_for_collection','collected','disputed','failed') THEN true
    WHEN v.status='ready_for_collection' AND p_next_status IN ('collected','disputed','failed') THEN true
    WHEN v.status='collected' AND p_next_status IN ('transfer_pending','disputed','failed') THEN true
    WHEN v.status='transfer_pending' AND p_next_status IN ('completed','disputed','failed') THEN true
    WHEN v.status='completed' AND p_next_status='completed' THEN true
    WHEN v.status='refund_pending' AND p_next_status IN ('refunded','failed') THEN true
    WHEN v.status='refunded' AND p_next_status='refunded' THEN true
    WHEN v.status='disputed' AND p_next_status IN ('ready_for_collection','collected','refunded','failed') THEN true
    ELSE false END;
  IF NOT v_allowed THEN RAISE EXCEPTION 'Invalid purchase outcome transition % -> %', v.status, p_next_status; END IF;

  UPDATE purchase_outcomes SET
    status=p_next_status,
    collection_status=COALESCE(p_collection_status,collection_status),
    transfer_status=COALESCE(p_transfer_status,transfer_status),
    collection_reference=CASE WHEN p_collection_status='collected' THEN COALESCE(p_reference,collection_reference) ELSE collection_reference END,
    transfer_reference=CASE WHEN p_transfer_status='completed' OR p_next_status='completed' THEN COALESCE(p_reference,transfer_reference) ELSE transfer_reference END,
    ownership_vehicle_id=COALESCE(p_ownership_vehicle_id,ownership_vehicle_id),
    failure_reason=COALESCE(p_reason,failure_reason),
    collected_at=CASE WHEN p_collection_status='collected' AND collected_at IS NULL THEN now() ELSE collected_at END,
    transferred_at=CASE WHEN p_transfer_status='completed' AND transferred_at IS NULL THEN now() ELSE transferred_at END,
    completed_at=CASE WHEN p_next_status='completed' AND completed_at IS NULL THEN now() ELSE completed_at END,
    updated_at=now()
  WHERE id=v.id;
  RETURN to_jsonb((SELECT x FROM purchase_outcomes x WHERE x.id=v.id));
END;
