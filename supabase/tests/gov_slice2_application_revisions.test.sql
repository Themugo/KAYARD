-- Slice 2 database tests (LOCAL Postgres only). One transaction, ROLLED BACK. Needs migration 20261212100000 applied.
-- Usage: psql -h 127.0.0.1 -p 54329 -U postgres -d core_e -v ON_ERROR_STOP=1 -f supabase/tests/gov_slice2_application_revisions.test.sql
\set QUIET on
BEGIN;
CREATE TEMP TABLE _r(n text, ok boolean, info text);
CREATE FUNCTION pg_temp.chk(p_name text, p_ok boolean, p_info text DEFAULT '') RETURNS void LANGUAGE sql AS $$ INSERT INTO _r VALUES (p_name, COALESCE(p_ok,false), p_info) $$;
CREATE FUNCTION pg_temp.err(p_sql text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN EXECUTE p_sql; RETURN 'NO_ERROR'; EXCEPTION WHEN OTHERS THEN RETURN SQLERRM; END $$;

INSERT INTO users(id,name,email,role,status) VALUES
 ('e2000000-0000-0000-0000-0000000000a1','S2 Admin','s2-admin@t.test','admin','approved'),
 ('e2000000-0000-0000-0000-000000000001','S2 Dealer One','s2-one@t.test','dealer','pending'),
 ('e2000000-0000-0000-0000-000000000002','S2 Dealer Two','s2-two@t.test','dealer','pending'),
 ('e2000000-0000-0000-0000-000000000003','S2 Dealer Three','s2-three@t.test','dealer','pending'),
 ('e2000000-0000-0000-0000-000000000004','S2 Dealer Four','s2-four@t.test','dealer','pending');
INSERT INTO dealers("user",business_name,location) VALUES
 ('e2000000-0000-0000-0000-000000000001','S2 One Motors','Nairobi'),('e2000000-0000-0000-0000-000000000002','S2 Two Motors','Mombasa'),
 ('e2000000-0000-0000-0000-000000000003','S2 Three Motors','Kisumu'),('e2000000-0000-0000-0000-000000000004','S2 Four Motors','Nakuru')
 ON CONFLICT ("user") DO UPDATE SET business_name = EXCLUDED.business_name, location = EXCLUDED.location;

-- ===== dealer ONE: submit -> pending re-submit -> correction -> resubmit =====
INSERT INTO dealer_verifications(dealer,"user",verification_status,submitted_at,documents)
  SELECT d.id, d."user", 'pending', '2026-12-01 10:00:00+00', '{"kraPin":{"v":1}}'::jsonb FROM dealers d WHERE d."user"='e2000000-0000-0000-0000-000000000001';
SELECT pg_temp.chk('S2-01 a submission creates a pending_review application for the business',
  (SELECT state='pending_review' AND attempt_no=1 AND business_id=(SELECT id FROM dealers WHERE "user"=user_id) FROM registration_applications WHERE user_id='e2000000-0000-0000-0000-000000000001' AND kind='dealer'));
SELECT pg_temp.chk('S2-02 revision 1 captured with the submitted profile and documents',
  (SELECT count(*)=1 AND bool_and(revision_no=1 AND snapshot->>'businessName'='S2 One Motors' AND snapshot->'documents'->'kraPin'->>'v'='1' AND superseded_at IS NULL)
     FROM registration_application_revisions WHERE application_id=(SELECT id FROM registration_applications WHERE user_id='e2000000-0000-0000-0000-000000000001')));
UPDATE dealer_verifications SET submitted_at='2026-12-02 10:00:00+00', documents='{"kraPin":{"v":2}}'::jsonb WHERE "user"='e2000000-0000-0000-0000-000000000001';
SELECT pg_temp.chk('S2-03 re-submission while pending adds revision 2, supersedes revision 1, same application',
  (SELECT count(*)=2 AND count(*) FILTER (WHERE superseded_at IS NULL)=1 AND max(revision_no) FILTER (WHERE superseded_at IS NULL)=2
     AND (SELECT count(*) FROM registration_applications WHERE user_id='e2000000-0000-0000-0000-000000000001')=1
     FROM registration_application_revisions WHERE application_id=(SELECT id FROM registration_applications WHERE user_id='e2000000-0000-0000-0000-000000000001')));
SELECT pg_temp.chk('S2-04 superseded_by points at the newer revision',
  (SELECT r1.superseded_by=r2.id FROM registration_application_revisions r1 JOIN registration_application_revisions r2 ON r2.application_id=r1.application_id AND r2.revision_no=2
    WHERE r1.revision_no=1 AND r1.application_id=(SELECT id FROM registration_applications WHERE user_id='e2000000-0000-0000-0000-000000000001')));
UPDATE dealer_verifications SET info_requested_at=now(), info_requested_by='e2000000-0000-0000-0000-0000000000a1', info_request_message='Please upload a clearer KRA certificate' WHERE "user"='e2000000-0000-0000-0000-000000000001';
SELECT pg_temp.chk('S2-05 an information request moves the application to correction_required',
  (SELECT state FROM registration_applications WHERE user_id='e2000000-0000-0000-0000-000000000001')='correction_required');
UPDATE dealer_verifications SET submitted_at='2026-12-03 10:00:00+00', documents='{"kraPin":{"v":3}}'::jsonb, info_requested_at=NULL, info_requested_by=NULL, info_request_message=NULL WHERE "user"='e2000000-0000-0000-0000-000000000001';
SELECT pg_temp.chk('S2-06 owner resubmission after correction -> pending_review, revision 3 current, revision 2 superseded, still ONE application',
  (SELECT state='pending_review' FROM registration_applications WHERE user_id='e2000000-0000-0000-0000-000000000001')
  AND (SELECT count(*)=3 AND count(*) FILTER (WHERE superseded_at IS NULL)=1 AND max(revision_no) FILTER (WHERE superseded_at IS NULL)=3
        FROM registration_application_revisions WHERE application_id=(SELECT id FROM registration_applications WHERE user_id='e2000000-0000-0000-0000-000000000001')));
SELECT pg_temp.chk('S2-07 a submitted revision cannot be edited',
  pg_temp.err($q$UPDATE registration_application_revisions SET snapshot='{}'::jsonb WHERE revision_no=1 AND application_id=(SELECT id FROM registration_applications WHERE user_id='e2000000-0000-0000-0000-000000000001')$q$) LIKE 'GOV_REVISION_IMMUTABLE%');
SELECT pg_temp.chk('S2-08 projection wrote evidence events (submit, resubmit, request_correction, resubmit)',
  (SELECT count(*)>=4 FROM account_status_events WHERE user_id='e2000000-0000-0000-0000-000000000001' AND lifecycle='registration'));
SELECT pg_temp.chk('S2-09 the projection never writes users.status', (SELECT status FROM users WHERE id='e2000000-0000-0000-0000-000000000001')='pending');

-- ===== dealer TWO: owner withdraws =====
INSERT INTO dealer_verifications(dealer,"user",verification_status,submitted_at,documents)
  SELECT d.id, d."user", 'pending', '2026-12-01 11:00:00+00', '{"kraPin":{"v":1}}'::jsonb FROM dealers d WHERE d."user"='e2000000-0000-0000-0000-000000000002';
CREATE TEMP TABLE _w AS SELECT gov_owner_withdraw_application('e2000000-0000-0000-0000-000000000002','Changing my business details') AS j;
SELECT pg_temp.chk('S2-10 owner withdrawal -> withdrawn with reason', (SELECT (j->>'changed')::boolean AND j->>'to'='withdrawn' FROM _w)
  AND (SELECT state='withdrawn' AND withdraw_reason='Changing my business details' AND withdrawn_at IS NOT NULL FROM registration_applications WHERE user_id='e2000000-0000-0000-0000-000000000002'));
SELECT pg_temp.chk('S2-11 withdrawal returns the verification to not-submitted but keeps the owner''s documents',
  (SELECT submitted_at IS NULL AND documents->'kraPin'->>'v'='1' AND verification_status='pending' FROM dealer_verifications WHERE "user"='e2000000-0000-0000-0000-000000000002'));
SELECT pg_temp.chk('S2-12 withdrawal is idempotent: no second event',
  (SELECT NOT (gov_owner_withdraw_application('e2000000-0000-0000-0000-000000000002')->>'changed')::boolean)
  AND (SELECT count(*)=1 FROM account_status_events WHERE user_id='e2000000-0000-0000-0000-000000000002' AND action='withdraw'));
SELECT pg_temp.chk('S2-13 the withdraw event is attributed to the OWNER', (SELECT actor_id='e2000000-0000-0000-0000-000000000002' FROM account_status_events WHERE user_id='e2000000-0000-0000-0000-000000000002' AND action='withdraw'));
SELECT pg_temp.chk('S2-14 approving a withdrawn application is refused by the database and changes nothing',
  pg_temp.err($q$SELECT kayad_apply_dealer_verification_atomic('e2000000-0000-0000-0000-000000000002','approve','e2000000-0000-0000-0000-0000000000a1','approve test')$q$) LIKE 'APPLICATION_NOT_SUBMITTED%'
  AND (SELECT verification_status='pending' FROM dealer_verifications WHERE "user"='e2000000-0000-0000-0000-000000000002')
  AND (SELECT role='dealer' AND status='pending' FROM users WHERE id='e2000000-0000-0000-0000-000000000002'));
SELECT pg_temp.chk('S2-15 rejecting a withdrawn application is also refused',
  pg_temp.err($q$SELECT kayad_apply_dealer_verification_atomic('e2000000-0000-0000-0000-000000000002','reject','e2000000-0000-0000-0000-0000000000a1','reject test')$q$) LIKE 'APPLICATION_NOT_SUBMITTED%');
UPDATE dealer_verifications SET submitted_at='2026-12-04 09:00:00+00' WHERE "user"='e2000000-0000-0000-0000-000000000002';
SELECT pg_temp.chk('S2-16 owner re-applies after withdrawal: NEW attempt 2 for the same business, linked to the withdrawn attempt',
  (SELECT count(*)=2 AND count(*) FILTER (WHERE state='withdrawn' AND attempt_no=1)=1 AND count(*) FILTER (WHERE state='pending_review' AND attempt_no=2)=1
     AND count(DISTINCT business_id)=1 FROM registration_applications WHERE user_id='e2000000-0000-0000-0000-000000000002' AND kind='dealer')
  AND (SELECT prior_attempt_id=(SELECT id FROM registration_applications WHERE user_id='e2000000-0000-0000-0000-000000000002' AND attempt_no=1) FROM registration_applications WHERE user_id='e2000000-0000-0000-0000-000000000002' AND attempt_no=2));
CREATE TEMP TABLE _a AS SELECT pg_temp.err($q$SELECT kayad_apply_dealer_verification_atomic('e2000000-0000-0000-0000-000000000002','approve','e2000000-0000-0000-0000-0000000000a1','approve after reapply')$q$) AS e;
SELECT pg_temp.chk('S2-17 after re-applying the application can be decided again (approve succeeds, attempt 2 approved)',
  (SELECT e='NO_ERROR' FROM _a) AND (SELECT state='approved' FROM registration_applications WHERE user_id='e2000000-0000-0000-0000-000000000002' AND attempt_no=2), (SELECT e FROM _a));
SELECT pg_temp.chk('S2-18 an approved application cannot be withdrawn',
  pg_temp.err($q$SELECT gov_owner_withdraw_application('e2000000-0000-0000-0000-000000000002')$q$) LIKE 'GOV_INVALID_TRANSITION%');
UPDATE dealer_verifications SET verification_status='pending' WHERE "user"='e2000000-0000-0000-0000-000000000002';
SELECT pg_temp.chk('S2-19 an approved application is never silently reopened by a later status change',
  (SELECT state FROM registration_applications WHERE user_id='e2000000-0000-0000-0000-000000000002' AND attempt_no=2)='approved');

-- ===== one open application per business =====
SELECT pg_temp.chk('S2-20 a second open application for the same business is refused by the database',
  pg_temp.err($q$INSERT INTO registration_applications(user_id,business_id,kind,attempt_no,state) VALUES ('e2000000-0000-0000-0000-000000000004',(SELECT business_id FROM registration_applications WHERE user_id='e2000000-0000-0000-0000-000000000001' AND kind='dealer'),'dealer',1,'draft')$q$) LIKE '%registration_applications_one_open_per_business%');
SELECT pg_temp.chk('S2-21 business_id is filled automatically from the dealer record',
  (SELECT count(*)=0 FROM registration_applications WHERE kind='dealer' AND business_id IS NULL AND user_id::text LIKE 'e2000000%'));

-- ===== draft / suspended / restricted =====
INSERT INTO registration_applications(user_id,kind,attempt_no,state) VALUES ('e2000000-0000-0000-0000-000000000003','dealer',1,'draft');
CREATE TEMP TABLE _d AS SELECT gov_owner_withdraw_application('e2000000-0000-0000-0000-000000000003','Not ready') AS j;
SELECT pg_temp.chk('S2-22 a never-submitted draft can be withdrawn without any verification row', (SELECT j->>'to'='withdrawn' FROM _d));
SELECT pg_temp.chk('S2-23 an owner with no application gets a clear refusal', pg_temp.err($q$SELECT gov_owner_withdraw_application('e2000000-0000-0000-0000-000000000004')$q$) LIKE 'GOV_NO_APPLICATION%');
INSERT INTO dealer_verifications(dealer,"user",verification_status,submitted_at)
  SELECT d.id, d."user", 'pending', now() FROM dealers d WHERE d."user"='e2000000-0000-0000-0000-000000000004';
UPDATE users SET access_state='suspended' WHERE id='e2000000-0000-0000-0000-000000000004';
SELECT pg_temp.chk('S2-24 a suspended or restricted owner cannot withdraw', pg_temp.err($q$SELECT gov_owner_withdraw_application('e2000000-0000-0000-0000-000000000004')$q$) LIKE 'GOV_ACCOUNT_RESTRICTED%');
UPDATE dealer_verifications SET verification_status='suspended' WHERE "user"='e2000000-0000-0000-0000-000000000004';
SELECT pg_temp.chk('S2-25 a suspended verification does not change the application state',
  (SELECT state FROM registration_applications WHERE user_id='e2000000-0000-0000-0000-000000000004' AND kind='dealer')='pending_review');
-- a decision on a never-submitted row is refused whatever path asks
INSERT INTO users(id,name,email,role,status) VALUES ('e2000000-0000-0000-0000-000000000005','S2 Dealer Five','s2-five@t.test','dealer','pending');
INSERT INTO dealers("user",business_name) VALUES ('e2000000-0000-0000-0000-000000000005','S2 Five Motors') ON CONFLICT ("user") DO UPDATE SET business_name=EXCLUDED.business_name;
INSERT INTO dealer_verifications(dealer,"user",verification_status) SELECT d.id,d."user",'pending' FROM dealers d WHERE d."user"='e2000000-0000-0000-0000-000000000005';
SELECT pg_temp.chk('S2-26 approving a draft (never submitted) is refused by the database', pg_temp.err($q$UPDATE dealer_verifications SET verification_status='approved' WHERE "user"='e2000000-0000-0000-0000-000000000005'$q$) LIKE 'APPLICATION_NOT_SUBMITTED%');

SELECT pg_temp.chk('S2-27 owner withdrawal is not executable by anon',
  NOT COALESCE(has_function_privilege('anon','public.gov_owner_withdraw_application(uuid,text,uuid)','execute'), false));
SELECT pg_temp.chk('S2-28 owner withdrawal is not executable by authenticated',
  NOT COALESCE(has_function_privilege('authenticated','public.gov_owner_withdraw_application(uuid,text,uuid)','execute'), false));
SELECT pg_temp.chk('S2-29 service_role can execute the owner withdrawal RPC',
  COALESCE(has_function_privilege('service_role','public.gov_owner_withdraw_application(uuid,text,uuid)','execute'), false));

SELECT n || ' : ' || CASE WHEN ok THEN 'PASS' ELSE 'FAIL ' || info END AS result FROM _r ORDER BY n;
SELECT format('TOTAL %s  PASS %s  FAIL %s', count(*), count(*) FILTER (WHERE ok), count(*) FILTER (WHERE NOT ok)) FROM _r;
ROLLBACK;
