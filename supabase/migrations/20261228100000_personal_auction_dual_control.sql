-- Independent, OFF-by-default global policy; existing individual grants are retained.
-- No new table, account type, payment change or backfill of permissions.
INSERT INTO public.system_settings (key, value, description)
VALUES ('personal_auction_selling_policy', '{"enabled":false,"history":[]}'::jsonb,
        'Global personal-account auction selling; independent of account grants')
ON CONFLICT (key) DO NOTHING;

-- Do not expose policy history or allow direct browser writes through the
-- existing broad settings policies. Other settings retain their current RLS.
DROP POLICY IF EXISTS personal_auction_policy_server_only ON public.system_settings;
CREATE POLICY personal_auction_policy_server_only ON public.system_settings AS RESTRICTIVE
  FOR ALL TO anon, authenticated
  USING (key <> 'personal_auction_selling_policy')
  WITH CHECK (key <> 'personal_auction_selling_policy');

CREATE OR REPLACE FUNCTION public.kayard_set_personal_auction_selling_policy(
  p_enabled boolean, p_actor uuid, p_reason text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_value jsonb; v_before boolean; v_now timestamptz := clock_timestamp();
BEGIN
  IF p_enabled IS NULL OR p_actor IS NULL OR length(trim(coalesce(p_reason,''))) NOT BETWEEN 5 AND 1000 THEN
    RAISE EXCEPTION 'INVALID_PERSONAL_AUCTION_POLICY' USING ERRCODE = '22023';
  END IF;
  -- Service role only; the API checks the distinct manage_settings permission.
  INSERT INTO public.system_settings(key,value) VALUES ('personal_auction_selling_policy','{"enabled":false,"history":[]}'::jsonb)
    ON CONFLICT (key) DO NOTHING;
  SELECT value INTO v_value FROM public.system_settings WHERE key='personal_auction_selling_policy' FOR UPDATE;
  v_before := coalesce(v_value->'enabled' = 'true'::jsonb,false);
  IF v_before = p_enabled AND jsonb_typeof(v_value->'enabled') = 'boolean' THEN
    RETURN jsonb_build_object('before',v_before,'after',p_enabled,'changed',false);
  END IF;
  UPDATE public.system_settings SET value = jsonb_build_object(
    'enabled',p_enabled,'updatedAt',v_now,'updatedBy',p_actor,
    'history', CASE WHEN jsonb_typeof(v_value->'history')='array' THEN v_value->'history' ELSE '[]'::jsonb END
      || jsonb_build_array(jsonb_build_object('before',v_before,'after',p_enabled,'by',p_actor,'at',v_now,'reason',trim(p_reason)))),
    updated_at=v_now WHERE key='personal_auction_selling_policy';
  RETURN jsonb_build_object('before',v_before,'after',p_enabled,'changed',true);
END; $$;
REVOKE ALL ON FUNCTION public.kayard_set_personal_auction_selling_policy(boolean,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayard_set_personal_auction_selling_policy(boolean,uuid,text) TO service_role;

-- The row locks cover the consequential write, not just the earlier HTTP
-- check. Disable/revoke cannot interleave between authorization and commit.
CREATE OR REPLACE FUNCTION public.kayard_assert_new_auction_owner(p_owner uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_user public.users%ROWTYPE; v_enabled jsonb; v_grant text; v_commercial jsonb; v_subscription uuid;
BEGIN
  SELECT * INTO v_user FROM public.users WHERE id=p_owner FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'AUCTION_OWNER_UNAVAILABLE' USING ERRCODE='42501'; END IF;
  IF v_user.role = 'dealer' THEN
    -- Reuse the canonical one-time approval projection. This does not request
    -- another approval on each auction or change existing ongoing obligations.
    PERFORM 1 FROM public.dealers WHERE "user" = p_owner FOR SHARE;
    PERFORM 1 FROM public.dealer_verifications WHERE "user" = p_owner FOR SHARE;
    IF NOT public.gov__dealer_may_publish(p_owner) OR coalesce(v_user.listings_locked,false) THEN
      RAISE EXCEPTION 'DEALER_AUCTION_NOT_ELIGIBLE' USING ERRCODE='42501';
    END IF;
    SELECT value INTO v_commercial FROM public.system_settings WHERE key='dealer_listing_policy' FOR SHARE;
    IF FOUND AND jsonb_typeof(v_commercial->'subscriptionRequired') IS DISTINCT FROM 'boolean' THEN
      RAISE EXCEPTION 'DEALER_LISTING_POLICY_UNAVAILABLE' USING ERRCODE='42501';
    END IF;
    IF v_commercial->'subscriptionRequired' = 'true'::jsonb THEN
      SELECT id INTO v_subscription FROM public.dealer_subscriptions WHERE dealer=p_owner
        AND status IN ('active','cancelled') AND (expires_at IS NULL OR expires_at>clock_timestamp())
        ORDER BY CASE WHEN status='active' THEN 0 ELSE 1 END,created_at DESC LIMIT 1 FOR SHARE;
      IF v_subscription IS NULL THEN RAISE EXCEPTION 'SUBSCRIPTION_REQUIRED' USING ERRCODE='42501'; END IF;
    END IF;
    RETURN;
  END IF;
  IF v_user.role NOT IN ('user','individual_seller') THEN RETURN; END IF;
  SELECT value->'enabled' INTO v_enabled FROM public.system_settings WHERE key='personal_auction_selling_policy' FOR SHARE;
  IF v_enabled IS DISTINCT FROM 'true'::jsonb THEN
    RAISE EXCEPTION 'PERSONAL_AUCTION_SELLING_DISABLED' USING ERRCODE='42501';
  END IF;
  SELECT status INTO v_grant FROM public.personal_auction_grants WHERE user_id=p_owner FOR SHARE;
  IF v_grant IS DISTINCT FROM 'granted' THEN RAISE EXCEPTION 'PERSONAL_AUCTION_NOT_GRANTED' USING ERRCODE='42501'; END IF;
  IF v_user.status IS DISTINCT FROM 'approved' OR v_user.access_state IS DISTINCT FROM 'active'
    OR coalesce(v_user.is_banned,false) OR v_user.deactivated_at IS NOT NULL
    OR (to_jsonb(v_user)->>'deleted_at') IS NOT NULL OR v_user.email_verified IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'ACCOUNT_NOT_ELIGIBLE' USING ERRCODE='42501';
  END IF;
END; $$;
REVOKE ALL ON FUNCTION public.kayard_assert_new_auction_owner(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.kayard_personal_auction_new_car_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  -- No check on ongoing live bids, extension, closing, payment or collection.
  IF NEW.auction_status IN ('draft','live') AND
      (TG_OP='INSERT' OR NEW.auction_status IS DISTINCT FROM OLD.auction_status OR NEW.dealer_id IS DISTINCT FROM OLD.dealer_id) THEN
    PERFORM public.kayard_assert_new_auction_owner(NEW.dealer_id);
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS trg_personal_auction_new_car_guard ON public.cars;
CREATE TRIGGER trg_personal_auction_new_car_guard BEFORE INSERT OR UPDATE ON public.cars
FOR EACH ROW EXECUTE FUNCTION public.kayard_personal_auction_new_car_guard();

CREATE OR REPLACE FUNCTION public.kayard_personal_auction_new_setup_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE v_owner uuid;
BEGIN
  IF NEW.publication_status IN ('draft','ready','published') AND
      (TG_OP='INSERT' OR (OLD.publication_status <> 'published' AND
      (NEW.publication_status IS DISTINCT FROM OLD.publication_status OR NEW.config IS DISTINCT FROM OLD.config
       OR NEW.organizer_id IS DISTINCT FROM OLD.organizer_id OR NEW.car_id IS DISTINCT FROM OLD.car_id))) THEN
    SELECT dealer_id INTO v_owner FROM public.cars WHERE id=NEW.car_id;
    IF v_owner IS DISTINCT FROM NEW.organizer_id THEN
      RAISE EXCEPTION 'AUCTION_ORGANIZER_MISMATCH' USING ERRCODE='42501';
    END IF;
    PERFORM public.kayard_assert_new_auction_owner(v_owner);
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS trg_personal_auction_new_setup_guard ON public.auction_setups;
CREATE TRIGGER trg_personal_auction_new_setup_guard BEFORE INSERT OR UPDATE ON public.auction_setups
FOR EACH ROW EXECUTE FUNCTION public.kayard_personal_auction_new_setup_guard();

CREATE OR REPLACE FUNCTION public.kayard_personal_auction_proposal_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF TG_OP='INSERT' OR NEW.evidence_version IS DISTINCT FROM OLD.evidence_version
    OR (NEW.proposal_status='submitted' AND NEW.proposal_status IS DISTINCT FROM OLD.proposal_status) THEN
    PERFORM public.kayard_assert_new_auction_owner(NEW.seller_user_id);
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS trg_personal_auction_proposal_guard ON public.private_seller_auction_proposals;
CREATE TRIGGER trg_personal_auction_proposal_guard BEFORE INSERT OR UPDATE ON public.private_seller_auction_proposals
FOR EACH ROW EXECUTE FUNCTION public.kayard_personal_auction_proposal_guard();

REVOKE ALL ON FUNCTION public.kayard_personal_auction_new_car_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayard_personal_auction_new_setup_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayard_personal_auction_proposal_guard() FROM PUBLIC, anon, authenticated;

-- Mirror normal publication in the same transaction, just as the existing
-- manual-collection trigger already does. No published-but-unscheduled state
-- can be left by revocation between separate HTTP writes.
CREATE OR REPLACE FUNCTION public.kayard_mirror_regular_auction_schedule()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NEW.publication_status='published' AND NEW.config#>>'{commitment,collectionMode}' IS DISTINCT FROM 'manual'
      AND (TG_OP='INSERT' OR OLD.publication_status IS DISTINCT FROM 'published') THEN
    UPDATE public.cars SET auction_status='draft', auction_start_time=(NEW.config->>'startsAt')::timestamptz,
      auction_end=(NEW.config->>'endsAt')::timestamptz, allow_bid=false WHERE id=NEW.car_id;
  END IF;
  RETURN NEW;
END; $$;
DROP TRIGGER IF EXISTS trg_mirror_regular_auction_schedule ON public.auction_setups;
CREATE TRIGGER trg_mirror_regular_auction_schedule AFTER INSERT OR UPDATE ON public.auction_setups
FOR EACH ROW EXECUTE FUNCTION public.kayard_mirror_regular_auction_schedule();
REVOKE ALL ON FUNCTION public.kayard_mirror_regular_auction_schedule() FROM PUBLIC, anon, authenticated;

-- Preserve all existing settlement/notification behaviour and manual-collection
-- restrictions; prohibit discretionary lower-bid selection on other auctions.
CREATE OR REPLACE FUNCTION kayard_close_auction_atomic(
  p_car_id UUID,
  p_winner_bid_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_car cars%ROWTYPE;
  v_winner bids%ROWTYPE;
  v_final_bid NUMERIC := 0;
  v_winner_json JSONB := NULL;
  v_total INTEGER := 0;
  v_reserve_met BOOLEAN := true;
  v_manual JSONB;
BEGIN
  SELECT * INTO v_car FROM cars WHERE id = p_car_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Car not found'; END IF;

  SELECT config INTO v_manual FROM auction_setups WHERE car_id=p_car_id AND publication_status='published' AND config#>>'{commitment,collectionMode}'='manual';
  IF v_manual IS NOT NULL AND v_car.auction_status IN ('draft','live') THEN
    IF v_car.auction_end IS NULL OR v_car.auction_end > clock_timestamp() THEN RAISE EXCEPTION 'Published auction bidding window has not ended'; END IF;
    IF p_winner_bid_id IS NOT NULL THEN RAISE EXCEPTION 'Scheduled live auction winner is determined by the highest valid bid'; END IF;
    IF v_car.auction_status='draft' THEN
      UPDATE cars SET auction_status='ended',allow_bid=false,allow_buy=COALESCE((v_manual#>>'{manualCollection,previousAllowBuy}')::boolean,false),winner=NULL,updated_at=now() WHERE id=p_car_id;
      RETURN jsonb_build_object('success',true,'already_closed',false,'winner',NULL,'final_bid',0,'total_bids',0,'reserve_met',false);
    END IF;
  END IF;
  IF v_car.auction_status <> 'live' THEN
    SELECT COUNT(*) INTO v_total FROM bids WHERE car_id = p_car_id AND status IN ('paid','won','lost');
    RETURN jsonb_build_object(
      'success', true, 'already_closed', true,
      'winner', v_car.winner, 'final_bid', COALESCE(v_car.current_bid, 0),
      'total_bids', v_total
    );
  END IF;

  -- An explicit bid is a confirmation of the deterministic outcome, not
  -- permission to choose a lower bid. The car row is already locked.
  SELECT * INTO v_winner FROM bids
   WHERE car_id = p_car_id AND status = 'paid'
   ORDER BY amount DESC, created_at ASC, id ASC
   LIMIT 1 FOR UPDATE;
  IF p_winner_bid_id IS NOT NULL AND v_winner.id IS DISTINCT FROM p_winner_bid_id THEN
    RAISE EXCEPTION 'AUCTION_WINNER_MISMATCH' USING ERRCODE='42501';
  END IF;

  IF v_winner.id IS NOT NULL THEN
    v_final_bid := v_winner.amount;
    v_reserve_met := v_car.reserve_mode IS DISTINCT FROM 'hard'
      OR v_car.reserve_price IS NULL
      OR v_winner.amount >= v_car.reserve_price;
  END IF;

  UPDATE cars
     SET auction_status = 'ended', allow_bid = false, updated_at = now()
   WHERE id = p_car_id;

  IF v_winner.id IS NOT NULL AND v_reserve_met THEN
    v_winner_json := jsonb_build_object('user', v_winner.user_id, 'amount', v_winner.amount, 'bidId', v_winner.id, 'bidderTag', v_winner.bidder_tag);
    UPDATE bids SET status = 'won' WHERE id = v_winner.id;
    UPDATE bids SET status = 'lost' WHERE car_id = p_car_id AND status = 'paid' AND id <> v_winner.id;
    UPDATE cars
       SET current_bid = v_winner.amount,
           highest_bidder_id = v_winner.user_id,
           winner = v_winner_json,
           sold = true,
           status = 'sold',
           updated_at = now()
     WHERE id = p_car_id;
  ELSE
    UPDATE bids SET status = 'lost' WHERE car_id = p_car_id AND status = 'paid';
    UPDATE cars SET winner = NULL, sold = false, allow_buy = CASE WHEN v_manual IS NOT NULL THEN COALESCE((v_manual#>>'{manualCollection,previousAllowBuy}')::boolean,false) ELSE allow_buy END, updated_at = now() WHERE id = p_car_id;
  END IF;

  SELECT COUNT(*) INTO v_total FROM bids WHERE car_id = p_car_id AND status IN ('paid','won','lost');

  RETURN jsonb_build_object(
    'success', true,
    'already_closed', false,
    'winner', v_winner_json,
    'winner_bid_id', CASE WHEN v_winner_json IS NULL THEN NULL ELSE v_winner.id END,
    'final_bid', v_final_bid,
    'total_bids', v_total,
    'reserve_met', v_reserve_met
  );
END;
$$;

REVOKE ALL ON FUNCTION kayard_close_auction_atomic(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION kayard_close_auction_atomic(uuid,uuid) TO service_role;
