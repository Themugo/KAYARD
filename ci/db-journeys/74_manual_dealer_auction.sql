-- Disposable journey DB with migrated schema and dealer/personal fixtures.
BEGIN;
DO $$
DECLARE d uuid; otherd uuid; b uuid; b2 uuid; b3 uuid; c uuid; c2 uuid; sid uuid; r uuid; r2 uuid; r3 uuid; h uuid; h2 uuid; h3 uuid; oid uuid; ref text; result jsonb; config jsonb; deadline timestamptz; start_at timestamptz;
BEGIN
  SELECT u.id INTO STRICT d FROM users u JOIN profiles p ON p.id=u.id WHERE u.role='dealer' AND u.status='approved' LIMIT 1;
  SELECT id INTO STRICT otherd FROM users WHERE role='dealer' AND status='approved' AND id<>d LIMIT 1;
  SELECT u.id INTO STRICT b FROM users u JOIN profiles p ON p.id=u.id WHERE u.role='user' AND u.status='approved' LIMIT 1;
  SELECT u.id INTO STRICT b2 FROM users u JOIN profiles p ON p.id=u.id WHERE u.role='user' AND u.status='approved' AND u.id<>b LIMIT 1;
  SELECT u.id INTO STRICT b3 FROM users u JOIN profiles p ON p.id=u.id WHERE u.role='user' AND u.status='approved' AND u.id NOT IN (b,b2) LIMIT 1;
  UPDATE users SET phone='254700000001',phone_verified=true,email_verified=true,is_banned=false WHERE id IN (b,b2,b3);
  UPDATE auction_platform_policies SET config=auction_platform_policies.config||'{"allowCommitmentOnlyDealerAuctions":true,"commitmentCreditTowardWinningPayment":true,"nonWinnerCommitmentRefundRequired":true}'::jsonb WHERE id=1;
  INSERT INTO dealer_payment_accounts(user_id,kind,shortcode,account_label,credentials_enc,status,collection_mode)
    VALUES(d,'paybill','123456','Synthetic dealership',NULL,'verified','manual')
    ON CONFLICT(user_id) DO UPDATE SET kind='paybill',shortcode='123456',account_label='Synthetic dealership',credentials_enc=NULL,status='verified',collection_mode='manual',till_number=NULL;
  INSERT INTO cars(title,brand,model,year,price,dealer_id,status,auction_status,slug)
    VALUES('Manual test A','Toyota','Test A',2020,1000000,d,'available','draft','manual-a-'||gen_random_uuid()) RETURNING id,payment_reference INTO c,ref;
  INSERT INTO cars(title,brand,model,year,price,dealer_id,status,auction_status,slug)
    VALUES('Manual test B','Toyota','Test B',2020,1000000,otherd,'available','draft','manual-b-'||gen_random_uuid()) RETURNING id INTO c2;
  IF ref !~ '^KY[0-9]{10}$' OR ref=(SELECT payment_reference FROM cars WHERE id=c2) THEN RAISE EXCEPTION 'Nonunique vehicle reference'; END IF;
  BEGIN UPDATE cars SET payment_reference=ref WHERE id=c2; RAISE EXCEPTION 'Overwrite accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%immutable%' THEN RAISE; END IF; END;
  RAISE NOTICE 'PASS global reference across dealers and immutability';
  start_at:=clock_timestamp()+interval '3 seconds'; deadline:=start_at;
  config:=jsonb_build_object('biddingMode','commitment_only','startsAt',start_at,'endsAt',start_at+interval '15 minutes','registrationDeadline',deadline,
    'startingBid',100000,'bidIncrement',1000,'reserveMode','none','antiSnipe',false,'termsVersion','manual-test','settlement',jsonb_build_object('mode','direct'),
    'bidderRequirements',jsonb_build_object('phoneVerified',true,'emailVerified',true),'commitment',jsonb_build_object('collectionMode','manual','recipient','organizer','required',true,'type','fixed','amount',5000,'refundable',true),
    'manualCollection',jsonb_build_object('shortcode','malicious-client'));
  INSERT INTO auction_setups(car_id,organizer_id,publication_status,config) VALUES(c,d,'published',config) RETURNING id INTO sid;
  IF kayard_manual_collection_current(c)->>'shortcode'<>'123456' OR kayard_manual_collection_current(c)->>'paymentReference'<>ref THEN RAISE EXCEPTION 'Canonical snapshot not used'; END IF;
  INSERT INTO auction_registrations(auction_id,bidder_id,status,eligibility_status,terms_version,terms_accepted_at,commitment_required,commitment_amount,commitment_status,bidder_number)
  VALUES(c,b,'pending_commitment','eligible','manual-test',now(),true,5000,'pending','TEST-1') RETURNING id INTO r;
  INSERT INTO auction_registrations(auction_id,bidder_id,status,eligibility_status,terms_version,terms_accepted_at,commitment_required,commitment_amount,commitment_status,bidder_number)
  VALUES(c,b2,'pending_commitment','eligible','manual-test',now(),true,5000,'pending','TEST-2') RETURNING id INTO r2;
  INSERT INTO auction_registrations(auction_id,bidder_id,status,eligibility_status,terms_version,terms_accepted_at,commitment_required,commitment_amount,commitment_status,bidder_number)
  VALUES(c,b3,'pending_commitment','eligible','manual-test',now(),true,5000,'pending','TEST-3') RETURNING id INTO r3;
  h:=(kayard_submit_manual_auction_security(c,b,'commitment','TESTMAN001',5000,'254700000001')->>'holdId')::uuid;
  h2:=(kayard_submit_manual_auction_security(c,b2,'commitment','TESTMAN002',5000,'254700000002')->>'holdId')::uuid;
  h3:=(kayard_submit_manual_auction_security(c,b3,'commitment','TESTMAN003',5000,'254700000003')->>'holdId')::uuid;
  IF (SELECT status FROM auction_registrations WHERE id=r)<>'pending_commitment' OR EXISTS(SELECT 1 FROM payments WHERE car_id=c) THEN RAISE EXCEPTION 'Unverified claim activated or recorded payment'; END IF;
  BEGIN PERFORM kayard_review_manual_auction_security(h,otherd,'confirm','TESTMAN001',5000,'',true); RAISE EXCEPTION 'Cross-dealer accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%Not authorised%' THEN RAISE; END IF; END;
  BEGIN PERFORM kayard_review_manual_auction_security(h,d,'confirm','TESTMAN001',4999,'',true); RAISE EXCEPTION 'Wrong amount accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%exact amount%' THEN RAISE; END IF; END;
  result:=kayard_review_manual_auction_security(h,d,'confirm','TESTMAN001',5000,'',true);
  IF result->>'status'<>'held' OR (SELECT status FROM auction_registrations WHERE id=r)<>'active' THEN RAISE EXCEPTION 'Pass not activated'; END IF;
  IF kayard_review_manual_auction_security(h,d,'confirm','TESTMAN001',5000,'',true)->>'idempotent'<>'true' THEN RAISE EXCEPTION 'Replay not idempotent'; END IF;
  result:=kayard_review_manual_auction_security(h2,d,'confirm','TESTMAN002',5000,'',true);
  IF result->>'status'<>'held' THEN RAISE EXCEPTION 'Second verified bidder not held'; END IF;
  RAISE NOTICE 'PASS submission not payment, amount/owner checks, verified pass, idempotent confirmation';
  PERFORM pg_sleep(3.2);
  result:=kayard_review_manual_auction_security(h3,d,'confirm','TESTMAN003',5000,'',true);
  IF result->>'status'<>'refund_pending' OR (SELECT status FROM auction_registrations WHERE id=r3)<>'expired' THEN RAISE EXCEPTION 'Late confirmation activated bidder'; END IF;
  RAISE NOTICE 'PASS late confirmed deposit is refundable, not a late bidder';
  -- Simulate scheduler state for the market transaction in this single rolled-back fixture.
  UPDATE cars SET auction_status='live',auction_start_time=start_at,auction_end=start_at+interval '15 minutes',allow_bid=true,starting_bid=100000,current_bid=100000 WHERE id=c;
  BEGIN PERFORM kayard_place_bid_atomic(c,b3,101000,'UNAUTH',NULL,NULL,'paid',NULL); RAISE EXCEPTION 'Unverified spectator bid accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%Verified pre-start bidder%' THEN RAISE; END IF; END;
  result:=kayard_place_bid_atomic(c,b,101000,'REAL NAME',NULL,NULL,'paid',NULL);
  IF (SELECT bidder_tag FROM bids WHERE id=(result->>'bid_id')::uuid)<>'TEST-1' THEN RAISE EXCEPTION 'Anonymous identity not enforced'; END IF;
  result:=kayard_place_bid_atomic(c,b2,102000,'REAL NAME 2',NULL,NULL,'paid',NULL);
  BEGIN PERFORM kayard_close_auction_atomic(c,NULL); RAISE EXCEPTION 'Early close accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%has not ended%' THEN RAISE; END IF; END;
  UPDATE cars SET auction_end=clock_timestamp()-interval '1 second' WHERE id=c;
  result:=kayard_close_auction_atomic(c,NULL);
  IF result->>'final_bid'<>'102000' AND (result->>'final_bid')::numeric<>102000 THEN RAISE EXCEPTION 'Wrong highest bid'; END IF;
  INSERT INTO auction_outcomes(car_id,auction_setup_id,organizer_id,status,winner_user_id,winning_amount,reserve_met,settlement_mode,escrow_required,payment_status,payment_due_at,payment_due_amount,security_reconciliation_status)
  VALUES(c,sid,d,'payment_due',b2,102000,true,'direct',false,'pending',clock_timestamp()+interval '24 hours',102000,'pending') RETURNING id INTO oid;
  PERFORM kayard_reconcile_auction_security_holds_atomic(c,oid,b2);
  IF (SELECT status FROM auction_security_holds WHERE id=h)<>'refund_pending' OR (SELECT status FROM auction_security_holds WHERE id=h2)<>'applied' THEN RAISE EXCEPTION 'Winner credit/loser refund wrong'; END IF;
  UPDATE auction_outcomes SET security_reconciliation_status='reconciled',commitment_applied_amount=5000,payment_due_amount=97000 WHERE id=oid;
  RAISE NOTICE 'PASS spectators blocked, anonymous competitive bids, highest bid, winner credit and loser refund';
  PERFORM kayard_submit_manual_auction_balance(c,b2,'TESTMAN002',97000,'254700000002');
  BEGIN PERFORM kayard_review_manual_auction_balance(oid,d,'confirm','TESTMAN002',97000,''); RAISE EXCEPTION 'Receipt reuse accepted'; EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE '%already recorded%' THEN RAISE; END IF; END;
  PERFORM kayard_review_manual_auction_balance(oid,d,'reject','',0,'Receipt already used');
  PERFORM kayard_submit_manual_auction_balance(c,b2,'TESTMAN004',97000,'254700000002');
  PERFORM kayard_review_manual_auction_balance(oid,d,'confirm','TESTMAN004',97000,'');
  IF (SELECT payment_status FROM auction_outcomes WHERE id=oid)<>'paid' OR (SELECT status FROM cars WHERE id=c)<>'sold' THEN RAISE EXCEPTION 'Balance not settled'; END IF;
  IF (SELECT count(*) FROM payments WHERE car_id=c AND mode='dealer_manual')<>4 THEN RAISE EXCEPTION 'Manual payment record count incorrect'; END IF;
  PERFORM kayard_auction_request_refund_atomic(h,b);
  PERFORM kayard_dealer_mark_hold_refunded_atomic(h,d,'mpesa','REFUND001');
  IF (SELECT status FROM auction_security_holds WHERE id=h)<>'refunded' THEN RAISE EXCEPTION 'Refund not recorded'; END IF;
  RAISE NOTICE 'PASS duplicate receipt blocked, balance confirmed, car sold, dealer refund recorded';
  IF has_function_privilege('authenticated','kayard_review_manual_auction_security(uuid,uuid,text,text,numeric,text,boolean)','execute') OR has_function_privilege('anon','kayard_review_manual_auction_balance(uuid,uuid,text,text,numeric,text)','execute') THEN RAISE EXCEPTION 'Client execution granted'; END IF;
  RAISE NOTICE 'PASS manual payment verification is service-role only';
END $$;
ROLLBACK;
