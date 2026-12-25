-- Run against a disposable, migrated journey database with an approved dealer fixture.
-- All test data is rolled back.
BEGIN;
DO $$
DECLARE
  v_dealer uuid;
  v_car uuid;
  v_scheduled uuid;
  v_start timestamptz := now() - interval '5 seconds';
  v_end timestamptz := v_start + interval '15 minutes';
  v_result jsonb;
BEGIN
  SELECT id INTO STRICT v_dealer FROM users WHERE role = 'dealer' AND status = 'approved' LIMIT 1;
  INSERT INTO cars (title,brand,model,year,price,dealer_id,status,auction_status,slug)
  VALUES ('Test short auction','Toyota','Test',2020,1000000,v_dealer,'available','draft','test-short-'||gen_random_uuid())
  RETURNING id INTO v_car;

  BEGIN
    PERFORM kayard_start_auction_atomic(v_car,899999,100000,NULL,'none');
    RAISE EXCEPTION 'Too-short direct auction incorrectly accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%Minimum dealer auction duration is 15 minutes%' THEN RAISE; END IF;
  END;
  v_result := kayard_start_auction_atomic(v_car,900000,100000,NULL,'none');
  IF (SELECT auction_end - auction_start_time FROM cars WHERE id=v_car) IS DISTINCT FROM interval '15 minutes' THEN
    RAISE EXCEPTION 'Exact direct 15-minute duration was not persisted';
  END IF;
  RAISE NOTICE 'PASS: direct start rejects 15 minutes minus 1ms; accepts exactly 15 minutes';

  INSERT INTO cars (title,brand,model,year,price,dealer_id,status,auction_status,slug)
  VALUES ('Test scheduled auction','Toyota','Test',2020,1000000,v_dealer,'available','draft','test-scheduled-'||gen_random_uuid())
  RETURNING id INTO v_scheduled;
  INSERT INTO auction_setups (car_id,organizer_id,publication_status,config)
  VALUES(v_scheduled,v_dealer,'published',jsonb_build_object('startsAt',v_start,'endsAt',v_end));
  BEGIN
    PERFORM kayard_start_scheduled_auction_atomic(v_scheduled,v_end+interval '1 second',100000,NULL,'none');
    RAISE EXCEPTION 'Tampered end incorrectly accepted';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%Invalid published auction duration or end time%' THEN RAISE; END IF;
  END;
  v_result := kayard_start_scheduled_auction_atomic(v_scheduled,v_end,100000,NULL,'none');
  IF (SELECT auction_end FROM cars WHERE id=v_scheduled) IS DISTINCT FROM v_end
     OR (SELECT auction_status FROM cars WHERE id=v_scheduled) IS DISTINCT FROM 'live' THEN
    RAISE EXCEPTION 'Scheduled auction did not go live with the published end';
  END IF;
  RAISE NOTICE 'PASS: tampered end rejected; scheduled auction starts 5 seconds late and preserves end';
  IF has_function_privilege('anon','kayard_start_auction_atomic(uuid,bigint,numeric,numeric,text)','EXECUTE')
     OR has_function_privilege('authenticated','kayard_start_auction_atomic(uuid,bigint,numeric,numeric,text)','EXECUTE')
     OR has_function_privilege('anon','kayard_start_scheduled_auction_atomic(uuid,timestamptz,numeric,numeric,text)','EXECUTE')
     OR has_function_privilege('authenticated','kayard_start_scheduled_auction_atomic(uuid,timestamptz,numeric,numeric,text)','EXECUTE')
     OR NOT has_function_privilege('service_role','kayard_start_scheduled_auction_atomic(uuid,timestamptz,numeric,numeric,text)','EXECUTE')
     OR NOT has_function_privilege('service_role','kayard_start_auction_atomic(uuid,bigint,numeric,numeric,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Auction start RPC grants incorrect';
  END IF;
  RAISE NOTICE 'PASS: auction start RPCs limited to service role';
END;
$$;
ROLLBACK;
