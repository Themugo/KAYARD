
DECLARE
  v_lead leads%ROWTYPE;
  v_created BOOLEAN := false;
  v_key TEXT := concat_ws('|', COALESCE(p_buyer::text,''), COALESCE(p_dealer::text,''), COALESCE(p_vehicle::text,''), COALESCE(p_source,''), COALESCE(p_source_reference,''));
BEGIN
  -- Serialize identical business-key creates without requiring a destructive
  -- cleanup of historical duplicate leads during migration.
  PERFORM pg_advisory_xact_lock(hashtextextended(v_key, 0));
  INSERT INTO leads (buyer,dealer,vehicle,source,source_reference,estimated_value,last_activity_at)
  VALUES (p_buyer,p_dealer,p_vehicle,p_source,p_source_reference,GREATEST(COALESCE(p_estimated_value,0),0),now())
  ON CONFLICT DO NOTHING
  RETURNING * INTO v_lead;
  IF FOUND THEN v_created := true; END IF;

  IF NOT v_created THEN
    SELECT * INTO v_lead FROM leads
    WHERE COALESCE(buyer,'00000000-0000-0000-0000-000000000000'::uuid)=COALESCE(p_buyer,'00000000-0000-0000-0000-000000000000'::uuid)
      AND COALESCE(dealer,'00000000-0000-0000-0000-000000000000'::uuid)=COALESCE(p_dealer,'00000000-0000-0000-0000-000000000000'::uuid)
      AND COALESCE(vehicle,'00000000-0000-0000-0000-000000000000'::uuid)=COALESCE(p_vehicle,'00000000-0000-0000-0000-000000000000'::uuid)
      AND COALESCE(source,'')=COALESCE(p_source,'')
      AND COALESCE(source_reference,'')=COALESCE(p_source_reference,'')
    ORDER BY created_at ASC LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Unable to create or locate lead'; END IF;
  END IF;
  RETURN jsonb_build_object('lead', to_jsonb(v_lead), 'created', v_created);
END 