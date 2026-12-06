-- Stage E4 (subscriptions): corrected kayad_activate_dealer_subscription_atomic. Signature unchanged.
-- Fixes: ON CONFLICT (payment_id) could not infer the partial unique index (always failed on hosted);
--        replay cancelled the active subscription; no payment verification; no ledger posting; no pause enforcement.
-- Revenue recognised at charge (D5 recommendation DEC-B5; owner has not confirmed). Posts DR 1000 / CR 4100 in minor units.
-- ACL: CREATE OR REPLACE preserves the existing ACL. On hosted that is owner-only; granting service_role is Gate 1b and is NOT done here.
-- Depends on: 20261207100000, 20261207110000 (kayad_fin_post / guard), payments(type='package_upgrade', status='success').
-- Rollback: restore the preserved hosted body (docs/migration/hosted-function-preservation*/kayad_activate_dealer_subscription_atomic.*).
CREATE OR REPLACE FUNCTION public.kayad_activate_dealer_subscription_atomic(
  p_payment_id uuid, p_dealer uuid, p_plan_id text, p_plan_name text, p_amount numeric, p_currency text,
  p_listing_max integer, p_features jsonb, p_duration_days integer, p_snapshot_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_expires timestamptz;
  v_sub public.dealer_subscriptions%ROWTYPE;
  v_pay public.payments%ROWTYPE;
  v_minor numeric;
BEGIN
  IF p_payment_id IS NULL OR p_dealer IS NULL OR p_plan_id IS NULL THEN RAISE EXCEPTION 'Missing subscription activation identity'; END IF;
  IF p_amount < 0 OR p_listing_max < 0 OR p_duration_days < 1 THEN RAISE EXCEPTION 'Invalid subscription activation values'; END IF;
  IF COALESCE(NULLIF(p_currency,''),'KES') <> 'KES' THEN RAISE EXCEPTION 'FIN_CURRENCY_UNSUPPORTED' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('dealer_subscription:' || p_dealer::text));

  -- 1. Idempotency first: a replay returns the stored subscription untouched and never cancels anything.
  SELECT * INTO v_sub FROM public.dealer_subscriptions WHERE payment_id = p_payment_id;
  IF FOUND THEN
    IF v_sub.dealer <> p_dealer THEN RAISE EXCEPTION 'SUBSCRIPTION_PAYMENT_BELONGS_TO_OTHER_DEALER' USING ERRCODE = '23505'; END IF;
    RETURN jsonb_build_object('id',v_sub.id,'dealer',v_sub.dealer,'planId',v_sub.plan_id,'expiresAt',v_sub.expires_at,'status',v_sub.status,'idempotent',true);
  END IF;

  -- 2. Verified payment evidence (database-side, not caller-asserted)
  SELECT * INTO v_pay FROM public.payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SUBSCRIPTION_PAYMENT_NOT_FOUND' USING ERRCODE = '02000'; END IF;
  IF v_pay.status <> 'success' THEN RAISE EXCEPTION 'SUBSCRIPTION_PAYMENT_NOT_VERIFIED: status %', v_pay.status USING ERRCODE = '55000'; END IF;
  IF v_pay.user_id <> p_dealer THEN RAISE EXCEPTION 'SUBSCRIPTION_PAYMENT_DEALER_MISMATCH' USING ERRCODE = '42501'; END IF;
  IF v_pay.type <> 'package_upgrade' THEN RAISE EXCEPTION 'SUBSCRIPTION_PAYMENT_WRONG_PURPOSE: %', v_pay.type USING ERRCODE = '55000'; END IF;
  IF v_pay.amount::numeric <> p_amount THEN RAISE EXCEPTION 'SUBSCRIPTION_PAYMENT_AMOUNT_MISMATCH: paid %, plan %', v_pay.amount, p_amount USING ERRCODE = '22023'; END IF;

  v_minor := p_amount * 100;
  IF v_minor <> trunc(v_minor) THEN RAISE EXCEPTION 'FIN_INVALID_AMOUNT: sub-cent amount' USING ERRCODE = '22003'; END IF;

  -- 3. Ledger (also enforces the PAYMENT_IN pause inside this transaction). Free plans post nothing.
  IF v_minor > 0 THEN
    PERFORM public.kayad_fin_post('subscription_activation', 'SUB-' || p_payment_id::text, 'sub-activate:' || p_payment_id::text,
      jsonb_build_array(jsonb_build_object('account','1000','side','D','amount_minor',v_minor),
                        jsonb_build_object('account','4100','side','C','amount_minor',v_minor)),
      'PAYMENT_IN', p_dealer, 'service', 'payments', p_payment_id::text, NULL, NULL,
      jsonb_build_object('plan', p_plan_id, 'snapshot', p_snapshot_hash));
  END IF;

  -- 4. Business state: switching plan retires the previous active entitlement (never the same payment's row).
  v_expires := now() + make_interval(days => p_duration_days);
  UPDATE public.dealer_subscriptions SET status = 'cancelled', updated_at = now(),
      metadata = COALESCE(metadata,'{}'::jsonb) || jsonb_build_object('supersededByPaymentId', p_payment_id)
   WHERE dealer = p_dealer AND status = 'active';
  INSERT INTO public.dealer_subscriptions(dealer,payment_id,plan_id,plan_name,amount,currency,listing_max,features,starts_at,expires_at,status,metadata)
  VALUES (p_dealer,p_payment_id,p_plan_id,p_plan_name,p_amount,'KES',p_listing_max,COALESCE(p_features,'[]'::jsonb),now(),v_expires,'active',
          jsonb_build_object('planSnapshotHash',p_snapshot_hash))
  RETURNING * INTO v_sub;
  UPDATE public.users SET dealer_package=p_plan_id, package_listing_max=p_listing_max, package_expires_at=v_expires,
    package_auto_renew=false, subscription_status='active', package_features=COALESCE(p_features,'[]'::jsonb), updated_at=now()
  WHERE id=p_dealer;
  IF NOT FOUND THEN RAISE EXCEPTION 'Dealer not found'; END IF;
  RETURN jsonb_build_object('id',v_sub.id,'dealer',v_sub.dealer,'planId',v_sub.plan_id,'expiresAt',v_sub.expires_at,'status',v_sub.status,'idempotent',false);
END $$;
