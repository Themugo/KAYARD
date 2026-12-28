-- Run only on a disposable database migrated through 20261228100000.
-- Fixtures and switch changes rolled back.
BEGIN;
DO $$
DECLARE p uuid := gen_random_uuid(); d uuid := gen_random_uuid(); a uuid := gen_random_uuid();
  pc uuid; dc uuid; low_bid uuid; high_bid uuid; result jsonb; proposal uuid; t timestamptz := clock_timestamp();
BEGIN
  INSERT INTO users(id,name,email,role,status,email_verified) VALUES
    (p,'Test personal',p||'@example.test','user','approved',true),
    (d,'Test dealer',d||'@example.test','dealer','approved',true),
    (a,'Test admin',a||'@example.test','admin','approved',true);
  INSERT INTO dealers("user",business_name,approved) VALUES(d,'Test dealer',true) ON CONFLICT ("user") DO UPDATE SET approved=true,is_suspended=false;
  INSERT INTO cars(title,brand,model,year,price,dealer_id,status,auction_status,slug)
    VALUES('Test personal','Toyota','Test',2020,1000000,p,'available','none','test-p-'||p) RETURNING id INTO pc;
  INSERT INTO cars(title,brand,model,year,price,dealer_id,status,auction_status,slug)
    VALUES('Test dealer','Toyota','Test',2020,1000000,d,'available','none','test-d-'||d) RETURNING id INTO dc;
  INSERT INTO personal_auction_grants(user_id,status,reason) VALUES(p,'granted','Fixture only');
  PERFORM kayard_set_personal_auction_selling_policy(false,a,'Fixture disable');
  BEGIN
    INSERT INTO auction_setups(car_id,organizer_id,publication_status) VALUES(pc,p,'draft');
    RAISE EXCEPTION 'Unexpected personal draft allowed';
  EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM <> 'PERSONAL_AUCTION_SELLING_DISABLED' THEN RAISE; END IF; END;
  BEGIN
    PERFORM kayard_psap_create(pc,p,'fixture-off');
    RAISE EXCEPTION 'Unexpected personal proposal allowed';
  EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM <> 'PERSONAL_AUCTION_SELLING_DISABLED' THEN RAISE; END IF; END;
  -- Normal buying/selling and dealer operation do not depend on personal switch.
  UPDATE cars SET price=1050000 WHERE id=pc;
  INSERT INTO auction_setups(car_id,organizer_id,publication_status,config)
    VALUES(dc,d,'published',jsonb_build_object('startsAt',t-interval '5 seconds','endsAt',t+interval '15 minutes','startingBid',100000));
  IF (SELECT auction_status FROM cars WHERE id=dc) <> 'draft' THEN RAISE EXCEPTION 'Missing atomic schedule mirror'; END IF;
  result := kayard_start_scheduled_auction_atomic(dc,t+interval '15 minutes',100000,NULL,'none');
  IF (SELECT auction_status FROM cars WHERE id=dc) <> 'live' THEN RAISE EXCEPTION 'Dealer could not start'; END IF;
  RAISE NOTICE 'PASS: personal global off blocks direct writes; approved free dealer starts; ordinary listing edit survives';
  result := kayard_set_personal_auction_selling_policy(true,a,'Fixture enable');
  IF result->'after' <> 'true'::jsonb THEN RAISE EXCEPTION 'Global enable failed'; END IF;
  result := kayard_set_personal_auction_selling_policy(true,a,'Fixture repeat');
  IF result->'changed' <> 'false'::jsonb THEN RAISE EXCEPTION 'Repeated switch not idempotent'; END IF;
  UPDATE personal_auction_grants SET status='revoked' WHERE user_id=p;
  BEGIN
    INSERT INTO auction_setups(car_id,organizer_id,publication_status) VALUES(pc,p,'draft');
    RAISE EXCEPTION 'Revoked grant accepted';
  EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM <> 'PERSONAL_AUCTION_NOT_GRANTED' THEN RAISE; END IF; END;
  UPDATE personal_auction_grants SET status='granted' WHERE user_id=p;
  INSERT INTO auction_setups(car_id,organizer_id,publication_status) VALUES(pc,p,'draft');
  result := kayard_psap_create(pc,p,'fixture-on');
  proposal := (result->>'proposal_id')::uuid;
  IF proposal IS NULL THEN RAISE EXCEPTION 'Missing genuine proposal'; END IF;
  PERFORM kayard_set_personal_auction_selling_policy(false,a,'Fixture revoke');
  BEGIN
    PERFORM kayard_psap_apply_event(proposal,'evidence_submitted',p,'seller','{"documents":[{"type":"test"}]}'::jsonb,'fixture-evidence');
    RAISE EXCEPTION 'Unexpected evidence accepted';
  EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM <> 'PERSONAL_AUCTION_SELLING_DISABLED' THEN RAISE; END IF; END;
  PERFORM kayard_psap_apply_event(proposal,'proposal_withdrawn',p,'seller','{}'::jsonb,'fixture-withdraw');
  IF (SELECT proposal_status FROM private_seller_auction_proposals WHERE id=proposal) <> 'withdrawn' THEN RAISE EXCEPTION 'Withdrawal unavailable'; END IF;
  UPDATE cars SET views=views+1 WHERE id=dc;
  RAISE NOTICE 'PASS: dual lock, idempotent global writes, blocking new evidence, existing withdrawal and dealer live access';
  -- Paid-mode checks apply only to new dealer work; this fixture is rolled back.
  INSERT INTO system_settings(key,value) VALUES('dealer_listing_policy','{"subscriptionRequired":true}'::jsonb)
    ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value;
  BEGIN
    PERFORM kayard_assert_new_auction_owner(d);
    RAISE EXCEPTION 'Paid mode accepted missing entitlement';
  EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM <> 'SUBSCRIPTION_REQUIRED' THEN RAISE; END IF; END;
  INSERT INTO dealer_subscriptions(dealer,plan_id,plan_name,amount,status,expires_at)
    VALUES(d,'starter','Starter',2500,'cancelled',t-interval '1 day');
  BEGIN
    PERFORM kayard_assert_new_auction_owner(d);
    RAISE EXCEPTION 'Paid mode accepted expired cancelled entitlement';
  EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM <> 'SUBSCRIPTION_REQUIRED' THEN RAISE; END IF; END;
  UPDATE dealer_subscriptions SET status='active',expires_at=t+interval '30 days' WHERE dealer=d;
  PERFORM kayard_assert_new_auction_owner(d);
  UPDATE system_settings SET value='{"subscriptionRequired":false}'::jsonb WHERE key='dealer_listing_policy';
  RAISE NOTICE 'PASS: paid mode missing and expired entitlement denied, active entitlement allowed, free mode restored';
  -- A dealer losing approval cannot create new activity, but their live
  -- auction is not cancelled and can still close deterministically.
  UPDATE dealers SET approved=false WHERE "user"=d;
  BEGIN
    PERFORM kayard_assert_new_auction_owner(d);
    RAISE EXCEPTION 'Unapproved dealer accepted';
  EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM <> 'DEALER_AUCTION_NOT_ELIGIBLE' THEN RAISE; END IF; END;
  INSERT INTO bids(car_id,user_id,amount,status) VALUES(dc,p,150000,'paid') RETURNING id INTO low_bid;
  INSERT INTO bids(car_id,user_id,amount,status) VALUES(dc,a,170000,'paid') RETURNING id INTO high_bid;
  BEGIN
    PERFORM kayard_close_auction_atomic(dc,low_bid);
    RAISE EXCEPTION 'Lower bid incorrectly accepted';
  EXCEPTION WHEN insufficient_privilege THEN IF SQLERRM <> 'AUCTION_WINNER_MISMATCH' THEN RAISE; END IF; END;
  IF (SELECT auction_status FROM cars WHERE id=dc) <> 'live' THEN RAISE EXCEPTION 'Rejected selection closed auction'; END IF;
  result := kayard_close_auction_atomic(dc,NULL);
  IF (result->>'winner_bid_id')::uuid IS DISTINCT FROM high_bid THEN RAISE EXCEPTION 'Incorrect winner'; END IF;
  RAISE NOTICE 'PASS: dealer permission independent, existing live close and deterministic highest bid';
  IF has_function_privilege('authenticated','kayard_set_personal_auction_selling_policy(boolean,uuid,text)','EXECUTE')
      OR has_function_privilege('anon','kayard_set_personal_auction_selling_policy(boolean,uuid,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Global switch RPC exposed';
  END IF;
  RAISE NOTICE 'PASS: global switch RPC server-only';
END $$;
ROLLBACK;
