
DECLARE
  v_sub dealer_subscriptions%ROWTYPE;
BEGIN
  IF p_dealer IS NULL THEN RAISE EXCEPTION 'Dealer identity is required'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('dealer_subscription:' || p_dealer::text));

  UPDATE dealer_subscriptions
  SET status = 'cancelled', updated_at = now(),
      metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
        'revokedAt', now(), 'reason', p_reason
      )
  WHERE dealer = p_dealer AND status = 'active'
  RETURNING * INTO v_sub;

  IF NOT FOUND THEN RAISE EXCEPTION 'No active dealer subscription to revoke'; END IF;

  UPDATE users SET
    dealer_package = NULL, package_listing_max = 0, package_expires_at = NULL,
    package_auto_renew = false, subscription_status = 'none',
    package_features = '[]'::jsonb, updated_at = now()
  WHERE id = p_dealer AND role = 'dealer';

  RETURN jsonb_build_object(
    'id', v_sub.id, 'dealer', p_dealer, 'planId', v_sub.plan_id, 'status', 'none'
  );
END; 