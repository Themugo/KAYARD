
DECLARE
  v_sub dealer_subscriptions%ROWTYPE;
BEGIN
  IF p_dealer IS NULL THEN RAISE EXCEPTION 'Dealer identity is required'; END IF;

  PERFORM pg_advisory_xact_lock(hashtext('dealer_subscription:' || p_dealer::text));

  SELECT * INTO v_sub
  FROM dealer_subscriptions
  WHERE dealer = p_dealer
    AND status = 'active'
    AND (expires_at IS NULL OR expires_at > now())
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No active subscription to cancel';
  END IF;

  UPDATE dealer_subscriptions
  SET status = 'cancelled', updated_at = now()
  WHERE id = v_sub.id
  RETURNING * INTO v_sub;

  UPDATE users
  SET package_auto_renew = false,
      subscription_status = 'cancelled',
      updated_at = now()
  WHERE id = p_dealer;

  RETURN jsonb_build_object(
    'id', v_sub.id,
    'dealer', v_sub.dealer,
    'planId', v_sub.plan_id,
    'status', v_sub.status,
    'expiresAt', v_sub.expires_at
  );
END; 