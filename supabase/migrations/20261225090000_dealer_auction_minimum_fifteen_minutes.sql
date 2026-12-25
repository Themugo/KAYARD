-- Dealer auction schedule minimum: 15 minutes; personal-account minimum remains 24 hours.
-- Keep published start/end authoritative, including when the scheduler is a few seconds late.
BEGIN;
CREATE OR REPLACE FUNCTION kayard_start_auction_atomic(
  p_car_id UUID, p_duration_ms BIGINT, p_starting_bid NUMERIC, p_reserve_price NUMERIC DEFAULT NULL, p_reserve_mode TEXT DEFAULT 'none'
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_car cars%ROWTYPE;
  v_end TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_car FROM cars WHERE id = p_car_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Car not found'; END IF;

  -- Stage 5F.10: no start path (admin, dealer, canonical service) can bypass the private-seller gate.
  PERFORM kayard_private_seller_assert_eligible(p_car_id);

  IF v_car.auction_status = 'live' THEN RAISE EXCEPTION 'Auction already live'; END IF;
  IF v_car.auction_status = 'ended' THEN RAISE EXCEPTION 'Ended auctions cannot be restarted'; END IF;
  IF EXISTS (SELECT 1 FROM users WHERE id = v_car.dealer_id AND role = 'dealer') THEN
    IF p_duration_ms IS NULL OR p_duration_ms < 900000 THEN RAISE EXCEPTION 'Minimum dealer auction duration is 15 minutes'; END IF;
  ELSE
    IF p_duration_ms IS NULL OR p_duration_ms < 86400000 THEN RAISE EXCEPTION 'Minimum auction duration is 24 hours'; END IF;
  END IF;
  IF p_starting_bid IS NULL OR p_starting_bid < 1000 THEN RAISE EXCEPTION 'Starting bid must be at least KES 1,000'; END IF;
  IF p_reserve_price IS NOT NULL AND p_reserve_price < p_starting_bid THEN RAISE EXCEPTION 'Reserve price must be >= starting bid'; END IF;
  IF p_reserve_mode NOT IN ('none','soft','hard') THEN RAISE EXCEPTION 'Invalid reserve mode'; END IF;

  v_end := now() + (p_duration_ms::double precision * interval '1 millisecond');

  UPDATE cars
     SET auction_status = 'live', allow_bid = true, starting_bid = p_starting_bid, current_bid = p_starting_bid, highest_bidder_id = NULL,
         auction_start_time = now(), auction_end = v_end, reserve_price = p_reserve_price, reserve_mode = p_reserve_mode,
         extension_count = 0, winner = NULL, sold = false, updated_at = now()
   WHERE id = p_car_id;

  RETURN jsonb_build_object('car_id', p_car_id, 'starting_bid', p_starting_bid, 'reserve_price', p_reserve_price, 'reserve_mode', p_reserve_mode,
    'auction_start_time', (SELECT auction_start_time FROM cars WHERE id = p_car_id), 'auction_end', v_end, 'extension_count', 0);
END;
$$;
REVOKE ALL ON FUNCTION kayard_start_auction_atomic(UUID,BIGINT,NUMERIC,NUMERIC,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION kayard_start_auction_atomic(UUID,BIGINT,NUMERIC,NUMERIC,TEXT) TO service_role;

CREATE OR REPLACE FUNCTION kayard_start_scheduled_auction_atomic(
  p_car_id UUID, p_scheduled_end_at TIMESTAMPTZ, p_starting_bid NUMERIC, p_reserve_price NUMERIC DEFAULT NULL, p_reserve_mode TEXT DEFAULT 'none'
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_car cars%ROWTYPE;
  v_setup JSONB;
  v_start TIMESTAMPTZ;
  v_end TIMESTAMPTZ;
  v_minimum INTERVAL;
BEGIN
  SELECT * INTO v_car FROM cars WHERE id = p_car_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Car not found'; END IF;

  -- Stage 5F.10: eligibility is re-evaluated at activation time, not trusted from the moment the job was scheduled.
  PERFORM kayard_private_seller_assert_eligible(p_car_id);

  IF v_car.auction_status = 'live' THEN RAISE EXCEPTION 'Auction already live'; END IF;
  IF v_car.auction_status = 'ended' THEN RAISE EXCEPTION 'Ended auctions cannot be restarted'; END IF;
  SELECT config INTO v_setup FROM auction_setups WHERE car_id = p_car_id AND publication_status = 'published';
  IF NOT FOUND THEN RAISE EXCEPTION 'Auction setup must be published'; END IF;
  v_start := (v_setup->>'startsAt')::timestamptz;
  v_end := (v_setup->>'endsAt')::timestamptz;
  v_minimum := CASE WHEN EXISTS (SELECT 1 FROM users WHERE id = v_car.dealer_id AND role = 'dealer')
    THEN interval '15 minutes' ELSE interval '24 hours' END;
  IF v_start IS NULL OR v_end IS NULL OR p_scheduled_end_at IS DISTINCT FROM v_end
    OR v_end - v_start < v_minimum THEN RAISE EXCEPTION 'Invalid published auction duration or end time'; END IF;
  IF now() < v_start THEN RAISE EXCEPTION 'Published auction has not started'; END IF;
  IF p_scheduled_end_at <= now() THEN RAISE EXCEPTION 'Published auction schedule has expired'; END IF;
  IF p_starting_bid IS NULL OR p_starting_bid < 1000 THEN RAISE EXCEPTION 'Starting bid must be at least KES 1,000'; END IF;
  IF p_reserve_price IS NOT NULL AND p_reserve_price < p_starting_bid THEN RAISE EXCEPTION 'Reserve price must be >= starting bid'; END IF;
  IF p_reserve_mode NOT IN ('none','soft','hard') THEN RAISE EXCEPTION 'Invalid reserve mode'; END IF;

  UPDATE cars
     SET auction_status = 'live', allow_bid = true, starting_bid = p_starting_bid, current_bid = p_starting_bid, highest_bidder_id = NULL,
         auction_start_time = now(), auction_end = p_scheduled_end_at, reserve_price = p_reserve_price, reserve_mode = p_reserve_mode,
         extension_count = 0, winner = NULL, sold = false, updated_at = now()
   WHERE id = p_car_id;

  RETURN jsonb_build_object('car_id', p_car_id, 'starting_bid', p_starting_bid, 'reserve_price', p_reserve_price, 'reserve_mode', p_reserve_mode,
    'auction_start_time', (SELECT auction_start_time FROM cars WHERE id = p_car_id), 'auction_end', p_scheduled_end_at, 'extension_count', 0, 'scheduled_start', true);
END;
$$;
REVOKE ALL ON FUNCTION kayard_start_scheduled_auction_atomic(UUID,TIMESTAMPTZ,NUMERIC,NUMERIC,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION kayard_start_scheduled_auction_atomic(UUID,TIMESTAMPTZ,NUMERIC,NUMERIC,TEXT) TO service_role;

COMMIT;
