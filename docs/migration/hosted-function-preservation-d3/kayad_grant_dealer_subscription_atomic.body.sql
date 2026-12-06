
DECLARE
  v_plan jsonb;
  v_sub dealer_subscriptions%ROWTYPE;
  v_expires timestamptz;
  v_price numeric;
  v_listing_max integer;
  v_name text;
  v_features jsonb;
BEGIN
  IF p_dealer IS NULL OR p_plan_id IS NULL THEN RAISE EXCEPTION 'Dealer and plan are required'; END IF;
  IF p_duration_days < 1 OR p_duration_days > 3660 THEN RAISE EXCEPTION 'Invalid subscription duration'; END IF;

  PERFORM pg_advisory_xact_lock(hashtext('dealer_subscription:' || p_dealer::text));

  IF NOT EXISTS (SELECT 1 FROM users WHERE id = p_dealer AND role = 'dealer') THEN
    RAISE EXCEPTION 'Dealer not found';
  END IF;

  SELECT value INTO v_plan
  FROM platform_config pc, jsonb_array_elements(COALESCE(pc.packages, '[]'::jsonb)) value
  WHERE value->>'id' = p_plan_id
  LIMIT 1;
  IF v_plan IS NULL THEN RAISE EXCEPTION 'Plan not found'; END IF;

  v_name := COALESCE(v_plan->>'name', p_plan_id);
  v_price := COALESCE((v_plan->>'price')::numeric, (v_plan->>'priceMonthly')::numeric, 0);
  v_listing_max := COALESCE((v_plan->>'listingMax')::integer, 0);
  v_features := COALESCE(v_plan->'features', '[]'::jsonb);
  v_expires := now() + make_interval(days => p_duration_days);

  UPDATE dealer_subscriptions
  SET status = 'cancelled', updated_at = now(),
      metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
        'supersededAt', now(), 'supersededReason', p_reason
      )
  WHERE dealer = p_dealer AND status = 'active';

  INSERT INTO dealer_subscriptions(
    dealer, plan_id, plan_name, amount, currency, listing_max, features,
    starts_at, expires_at, status, metadata
  ) VALUES (
    p_dealer, p_plan_id, v_name, v_price, 'KES', v_listing_max, v_features,
    now(), v_expires, 'active', jsonb_build_object('source', p_reason)
  ) RETURNING * INTO v_sub;

  UPDATE users SET
    dealer_package = p_plan_id, package_listing_max = v_listing_max,
    package_expires_at = v_expires, package_auto_renew = false,
    subscription_status = 'active', package_features = v_features,
    listings_locked = false, updated_at = now()
  WHERE id = p_dealer;

  RETURN jsonb_build_object(
    'id', v_sub.id, 'dealer', v_sub.dealer, 'planId', v_sub.plan_id,
    'status', v_sub.status, 'expiresAt', v_sub.expires_at
  );
END; 