-- Slice 3 database tests (LOCAL Postgres only). One transaction, ROLLED BACK. Needs migration 20261213100000 applied.
-- Usage: psql -h 127.0.0.1 -p 54329 -U postgres -d core_e -v ON_ERROR_STOP=1 -f supabase/tests/gov_slice3_private_draft_inventory.test.sql
\set QUIET on
BEGIN;
CREATE TEMP TABLE _r(n text, ok boolean, info text);
CREATE FUNCTION pg_temp.chk(p_name text, p_ok boolean, p_info text DEFAULT '') RETURNS void LANGUAGE sql AS $$ INSERT INTO _r VALUES (p_name, COALESCE(p_ok,false), p_info) $$;
CREATE FUNCTION pg_temp.err(p_sql text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE p_sql; RETURN 'NO_ERROR'; EXCEPTION WHEN OTHERS THEN RETURN SQLERRM; END $$;

-- U = unapproved dealer, A = legacy approved dealer, B = verified dealer, S = approved dealer that gets suspended,
-- L = stale users.status=approved but unapproved dealer profile, P = personal account.
INSERT INTO users(id,name,email,role,status) VALUES
 ('e3000000-0000-0000-0000-0000000000a1','S3 Admin','s3-admin@t.test','admin','approved'),
 ('e3000000-0000-0000-0000-00000000000a','S3 Unapproved','s3-u@t.test','dealer','pending'),
 ('e3000000-0000-0000-0000-00000000000b','S3 Approved A','s3-a@t.test','dealer','approved'),
 ('e3000000-0000-0000-0000-00000000000c','S3 Approved B','s3-b@t.test','dealer','approved'),
 ('e3000000-0000-0000-0000-00000000000d','S3 Suspended','s3-s@t.test','dealer','approved'),
 ('e3000000-0000-0000-0000-00000000000f','S3 Legacy mismatch','s3-l@t.test','dealer','approved'),
 ('e3000000-0000-0000-0000-00000000000e','S3 Personal','s3-p@t.test','user','approved');
INSERT INTO dealers("user",business_name,location) VALUES
 ('e3000000-0000-0000-0000-00000000000a','S3 U Motors','Nairobi'),('e3000000-0000-0000-0000-00000000000b','S3 A Motors','Nairobi'),
 ('e3000000-0000-0000-0000-00000000000c','S3 B Motors','Nairobi'),('e3000000-0000-0000-0000-00000000000d','S3 S Motors','Nairobi'),
 ('e3000000-0000-0000-0000-00000000000f','S3 Legacy Motors','Nairobi')
 ON CONFLICT ("user") DO UPDATE SET business_name = EXCLUDED.business_name;
UPDATE dealers SET approved = true WHERE "user" IN ('e3000000-0000-0000-0000-00000000000b','e3000000-0000-0000-0000-00000000000c','e3000000-0000-0000-0000-00000000000d');
UPDATE dealers SET approved = false WHERE "user" IN ('e3000000-0000-0000-0000-00000000000a','e3000000-0000-0000-0000-00000000000f');
-- A has no verification row and is explicitly approved (legacy compatibility). B and S have current verification rows.
INSERT INTO dealer_verifications("user",dealer,verification_status,submitted_at)
SELECT d."user",d.id,'approved',now() FROM dealers d WHERE d."user" IN ('e3000000-0000-0000-0000-00000000000b','e3000000-0000-0000-0000-00000000000d');
INSERT INTO dealer_verifications("user",dealer,verification_status,submitted_at)
SELECT d."user",d.id,'pending',now() FROM dealers d WHERE d."user" = 'e3000000-0000-0000-0000-00000000000c';

CREATE FUNCTION pg_temp.car(p_id text, p_owner text, p_status text, p_images jsonb DEFAULT '[{"url":"/u/a.jpg"}]'::jsonb) RETURNS void LANGUAGE sql AS $$
  INSERT INTO cars(id,dealer_id,title,brand,model,year,price,status,images) VALUES (p_id::uuid, p_owner::uuid, 'S3 '||p_id, 'Toyota','Axio',2015,1000000,p_status,p_images) $$;

-- ===== unapproved dealer =====
SELECT pg_temp.chk('S3-01 an unapproved dealer can create a private draft', pg_temp.err($q$SELECT pg_temp.car('e3100000-0000-0000-0000-000000000001','e3000000-0000-0000-0000-00000000000a','draft')$q$) = 'NO_ERROR');
SELECT pg_temp.chk('S3-02 an unapproved dealer cannot create a listing directly as available',
  pg_temp.err($q$SELECT pg_temp.car('e3100000-0000-0000-0000-000000000002','e3000000-0000-0000-0000-00000000000a','available')$q$) LIKE 'GOV_DEALER_NOT_APPROVED_FOR_PUBLISHING%');
SELECT pg_temp.chk('S3-03 an unapproved dealer cannot flip a draft to available / reserved / sold',
  pg_temp.err($q$UPDATE cars SET status='available' WHERE id='e3100000-0000-0000-0000-000000000001'$q$) LIKE 'GOV_DEALER_NOT_APPROVED%'
  AND pg_temp.err($q$UPDATE cars SET status='reserved' WHERE id='e3100000-0000-0000-0000-000000000001'$q$) LIKE 'GOV_DEALER_NOT_APPROVED%'
  AND pg_temp.err($q$UPDATE cars SET status='sold' WHERE id='e3100000-0000-0000-0000-000000000001'$q$) LIKE 'GOV_DEALER_NOT_APPROVED%');
SELECT pg_temp.chk('S3-04 a draft cannot be promoted or put to a live/scheduled auction',
  pg_temp.err($q$UPDATE cars SET is_promoted=true WHERE id='e3100000-0000-0000-0000-000000000001'$q$) LIKE 'GOV_DRAFT_CANNOT_BE_PROMOTED_OR_AUCTIONED%'
  AND pg_temp.err($q$UPDATE cars SET auction_status='live' WHERE id='e3100000-0000-0000-0000-000000000001'$q$) LIKE 'GOV_DRAFT_CANNOT_BE_PROMOTED_OR_AUCTIONED%'
  AND pg_temp.err($q$UPDATE cars SET auction_status='scheduled' WHERE id='e3100000-0000-0000-0000-000000000001'$q$) LIKE 'GOV_DRAFT_CANNOT_BE_PROMOTED_OR_AUCTIONED%');
SELECT pg_temp.chk('S3-05 a hidden listing of an unapproved dealer cannot be un-hidden to available',
  pg_temp.err($q$SELECT pg_temp.car('e3100000-0000-0000-0000-000000000003','e3000000-0000-0000-0000-00000000000a','hidden')$q$) = 'NO_ERROR'
  AND pg_temp.err($q$UPDATE cars SET status='available' WHERE id='e3100000-0000-0000-0000-000000000003'$q$) LIKE 'GOV_DEALER_NOT_APPROVED%');
SELECT pg_temp.chk('S3-06 the unapproved owner cannot publish through the function either',
  pg_temp.err($q$SELECT gov_publish_listing('e3000000-0000-0000-0000-00000000000a','e3100000-0000-0000-0000-000000000001')$q$) LIKE 'GOV_DEALER_NOT_APPROVED_FOR_PUBLISHING%');

-- ===== approval does not publish drafts =====
UPDATE users SET status='approved' WHERE id='e3000000-0000-0000-0000-00000000000a';
UPDATE dealers SET approved=true WHERE "user"='e3000000-0000-0000-0000-00000000000a';
SELECT pg_temp.chk('S3-07 after approval the draft is still a draft and is not public',
  (SELECT status FROM cars WHERE id='e3100000-0000-0000-0000-000000000001')='draft');
SELECT pg_temp.chk('S3-08 after approval a direct status update of a draft is STILL refused (publishing is an explicit owner action)',
  pg_temp.err($q$UPDATE cars SET status='available' WHERE id='e3100000-0000-0000-0000-000000000001'$q$) LIKE 'GOV_PUBLISH_REQUIRES_EXPLICIT_ACTION%');
SELECT pg_temp.car('e3100000-0000-0000-0000-000000000004','e3000000-0000-0000-0000-00000000000a','pending');
CREATE TEMP TABLE _rel AS WITH rel AS (UPDATE cars SET status='available' WHERE dealer_id='e3000000-0000-0000-0000-00000000000a' AND status='pending' RETURNING id) SELECT id FROM rel;
SELECT pg_temp.chk('S3-09 the legacy release of held listings (status pending) never touches drafts',
  (SELECT count(*) FROM _rel) = 1 AND (SELECT status FROM cars WHERE id='e3100000-0000-0000-0000-000000000001')='draft');

-- ===== explicit publish =====
SELECT pg_temp.chk('S3-10 another approved dealer cannot publish this owner''s draft',
  pg_temp.err($q$SELECT gov_publish_listing('e3000000-0000-0000-0000-00000000000b','e3100000-0000-0000-0000-000000000001')$q$) LIKE 'GOV_NOT_LISTING_OWNER%');
SELECT pg_temp.chk('S3-11 a draft without photos cannot be published (incomplete)',
  pg_temp.err($q$SELECT pg_temp.car('e3100000-0000-0000-0000-000000000005','e3000000-0000-0000-0000-00000000000a','draft','[]'::jsonb)$q$) = 'NO_ERROR'
  AND pg_temp.err($q$SELECT gov_publish_listing('e3000000-0000-0000-0000-00000000000a','e3100000-0000-0000-0000-000000000005')$q$) LIKE 'GOV_LISTING_INCOMPLETE%images%');
CREATE TEMP TABLE _p AS SELECT gov_publish_listing('e3000000-0000-0000-0000-00000000000a','e3100000-0000-0000-0000-000000000001') AS j;
SELECT pg_temp.chk('S3-12 the approved owner publishes a complete draft (changed, now available)',
  (SELECT (j->>'changed')::boolean AND j->>'status'='available' FROM _p) AND (SELECT status FROM cars WHERE id='e3100000-0000-0000-0000-000000000001')='available'
  AND (SELECT is_verified_dealer FROM cars WHERE id='e3100000-0000-0000-0000-000000000001')=true);
SELECT pg_temp.chk('S3-13 publishing is audited exactly once with the owner as actor',
  (SELECT count(*)=1 FROM audit_logs WHERE action='listing_published' AND entity_id='e3100000-0000-0000-0000-000000000001' AND actor_id='e3000000-0000-0000-0000-00000000000a'));
SELECT pg_temp.chk('S3-14 a repeat publish is idempotent (changed=false, no second audit row)',
  (SELECT NOT (gov_publish_listing('e3000000-0000-0000-0000-00000000000a','e3100000-0000-0000-0000-000000000001')->>'changed')::boolean)
  AND (SELECT count(*)=1 FROM audit_logs WHERE action='listing_published' AND entity_id='e3100000-0000-0000-0000-000000000001'));
SELECT pg_temp.chk('S3-15 the publish permission is scoped to that one write: another draft in the same transaction is still refused',
  pg_temp.err($q$SELECT pg_temp.car('e3100000-0000-0000-0000-000000000006','e3000000-0000-0000-0000-00000000000a','draft')$q$) = 'NO_ERROR'
  AND pg_temp.err($q$UPDATE cars SET status='available' WHERE id='e3100000-0000-0000-0000-000000000006'$q$) LIKE 'GOV_PUBLISH_REQUIRES_EXPLICIT_ACTION%'
  AND COALESCE(current_setting('gov.publish', true),'') <> 'on');
SELECT pg_temp.chk('S3-16 only drafts can be published (a hidden listing is refused)',
  pg_temp.err($q$SELECT pg_temp.car('e3100000-0000-0000-0000-000000000007','e3000000-0000-0000-0000-00000000000a','hidden')$q$) = 'NO_ERROR'
  AND pg_temp.err($q$SELECT gov_publish_listing('e3000000-0000-0000-0000-00000000000a','e3100000-0000-0000-0000-000000000007')$q$) LIKE 'GOV_INVALID_TRANSITION%');
SELECT pg_temp.car('e3100000-0000-0000-0000-000000000008','e3000000-0000-0000-0000-00000000000a','draft');
UPDATE cars SET deleted_at=now() WHERE id='e3100000-0000-0000-0000-000000000008';
SELECT pg_temp.chk('S3-17 a soft-deleted draft cannot be published',
  pg_temp.err($q$SELECT gov_publish_listing('e3000000-0000-0000-0000-00000000000a','e3100000-0000-0000-0000-000000000008')$q$) LIKE 'GOV_LISTING_NOT_FOUND%');

-- ===== existing flows unchanged =====
SELECT pg_temp.chk('S3-18 an approved dealer can still create a listing directly as available (existing behaviour)',
  pg_temp.err($q$SELECT pg_temp.car('e3100000-0000-0000-0000-000000000009','e3000000-0000-0000-0000-00000000000b','available')$q$) = 'NO_ERROR');
SELECT pg_temp.chk('S3-19 a personal account is unaffected (draft -> available directly)',
  pg_temp.err($q$SELECT pg_temp.car('e3100000-0000-0000-0000-00000000000a','e3000000-0000-0000-0000-00000000000e','draft')$q$) = 'NO_ERROR'
  AND pg_temp.err($q$UPDATE cars SET status='available' WHERE id='e3100000-0000-0000-0000-00000000000a'$q$) = 'NO_ERROR');

-- ===== restricted accounts =====
SELECT pg_temp.chk('S3-20 setup: suspended dealer has a published car and a draft',
  pg_temp.err($q$SELECT pg_temp.car('e3100000-0000-0000-0000-00000000000b','e3000000-0000-0000-0000-00000000000d','available')$q$) = 'NO_ERROR'
  AND pg_temp.err($q$SELECT pg_temp.car('e3100000-0000-0000-0000-00000000000c','e3000000-0000-0000-0000-00000000000d','draft')$q$) = 'NO_ERROR');
UPDATE users SET access_state='suspended' WHERE id='e3000000-0000-0000-0000-00000000000d';
SELECT pg_temp.chk('S3-21 a suspended dealer cannot publish a draft',
  pg_temp.err($q$SELECT gov_publish_listing('e3000000-0000-0000-0000-00000000000d','e3100000-0000-0000-0000-00000000000c')$q$) LIKE 'GOV_DEALER_NOT_APPROVED_FOR_PUBLISHING%');
SELECT pg_temp.chk('S3-22 a suspended dealer''s existing published car can still move available -> sold (not a publication)',
  pg_temp.err($q$UPDATE cars SET status='sold' WHERE id='e3100000-0000-0000-0000-00000000000b'$q$) = 'NO_ERROR');

-- ===== the database uses the same approval authority as Express =====
SELECT pg_temp.car('e3100000-0000-0000-0000-000000000020','e3000000-0000-0000-0000-00000000000c','draft');
SELECT pg_temp.chk('S3-23 a pending verification blocks publishing even if users.status and dealers.approved are approved',
  pg_temp.err($q$SELECT gov_publish_listing('e3000000-0000-0000-0000-00000000000c','e3100000-0000-0000-0000-000000000020')$q$) LIKE 'GOV_DEALER_NOT_APPROVED_FOR_PUBLISHING%');
UPDATE dealer_verifications SET verification_status='approved' WHERE "user"='e3000000-0000-0000-0000-00000000000c';
UPDATE dealers SET approved=false WHERE "user"='e3000000-0000-0000-0000-00000000000c';
SELECT pg_temp.chk('S3-24 an approved verification plus approved active account is authoritative even if the legacy dealer.approved flag is stale',
  pg_temp.err($q$SELECT pg_temp.car('e3100000-0000-0000-0000-000000000021','e3000000-0000-0000-0000-00000000000c','available')$q$) = 'NO_ERROR');
SELECT pg_temp.car('e3100000-0000-0000-0000-000000000022','e3000000-0000-0000-0000-00000000000f','draft');
SELECT pg_temp.chk('S3-25 a stale approved users.status without verification and without approved dealer profile cannot publish',
  pg_temp.err($q$SELECT gov_publish_listing('e3000000-0000-0000-0000-00000000000f','e3100000-0000-0000-0000-000000000022')$q$) LIKE 'GOV_DEALER_NOT_APPROVED_FOR_PUBLISHING%');
UPDATE users SET access_state='active',is_banned=true WHERE id='e3000000-0000-0000-0000-00000000000d';
SELECT pg_temp.car('e3100000-0000-0000-0000-000000000023','e3000000-0000-0000-0000-00000000000d','draft');
SELECT pg_temp.chk('S3-26 banned flag blocks publishing even if status, access_state and verification look approved',
  pg_temp.err($q$SELECT gov_publish_listing('e3000000-0000-0000-0000-00000000000d','e3100000-0000-0000-0000-000000000023')$q$) LIKE 'GOV_DEALER_NOT_APPROVED_FOR_PUBLISHING%');

-- ===== privileges =====
SELECT pg_temp.chk('S3-27 gov_publish_listing is not executable by anon or authenticated',
  NOT COALESCE(has_function_privilege('anon','public.gov_publish_listing(uuid,uuid,uuid)','execute'), false)
  AND NOT COALESCE(has_function_privilege('authenticated','public.gov_publish_listing(uuid,uuid,uuid)','execute'), false));
SELECT pg_temp.chk('S3-28 backend service_role can execute the owner-checked publish RPC',
  COALESCE(has_function_privilege('service_role','public.gov_publish_listing(uuid,uuid,uuid)','execute'), false));
SELECT pg_temp.chk('S3-29 trigger function is not executable by browser roles',
  NOT COALESCE(has_function_privilege('anon','public.gov__cars_publish_guard()','execute'), false)
  AND NOT COALESCE(has_function_privilege('authenticated','public.gov__cars_publish_guard()','execute'), false));
SELECT pg_temp.chk('S3-30 the publish guard trigger exists on cars',
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='trg_gov_cars_publish_guard' AND tgrelid='public.cars'::regclass AND NOT tgisinternal));

SELECT n || ' : ' || CASE WHEN ok THEN 'PASS' ELSE 'FAIL ' || info END AS result FROM _r ORDER BY n;
SELECT format('TOTAL %s  PASS %s  FAIL %s', count(*), count(*) FILTER (WHERE ok), count(*) FILTER (WHERE NOT ok)) FROM _r;
ROLLBACK;
