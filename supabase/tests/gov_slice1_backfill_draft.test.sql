-- Slice 1 database tests (LOCAL Postgres only). One transaction, ROLLED BACK. Needs migration 20261211100000 applied.
-- Usage: psql -h 127.0.0.1 -p 54329 -U postgres -d core_e -v ON_ERROR_STOP=1 -f supabase/tests/gov_slice1_backfill_draft.test.sql
\set QUIET on
BEGIN;
CREATE TEMP TABLE _r(n text, ok boolean, info text);
CREATE FUNCTION pg_temp.chk(p_name text, p_ok boolean, p_info text DEFAULT '') RETURNS void LANGUAGE sql AS $$ INSERT INTO _r VALUES (p_name, COALESCE(p_ok,false), p_info) $$;

INSERT INTO users(id,name,email,role,status) VALUES
 ('d1000000-0000-0000-0000-000000000001','S1 Draft Dealer','s1-draft@t.test','dealer','pending'),
 ('d1000000-0000-0000-0000-000000000002','S1 Submitted Dealer','s1-sub@t.test','dealer','pending'),
 ('d1000000-0000-0000-0000-000000000003','S1 Approved Dealer','s1-appr@t.test','dealer','approved'),
 ('d1000000-0000-0000-0000-000000000004','S1 Legacy Marked Draft','s1-legacy@t.test','dealer','pending'),
 ('d1000000-0000-0000-0000-000000000005','S1 Has History','s1-hist@t.test','dealer','pending');
INSERT INTO dealers("user",business_name) VALUES ('d1000000-0000-0000-0000-000000000002','S1 Sub Motors') ON CONFLICT ("user") DO UPDATE SET business_name = EXCLUDED.business_name;
INSERT INTO dealer_verifications(dealer,"user",verification_status,submitted_at)
  SELECT d.id, d."user", 'pending', '2026-12-01 10:00:00+00' FROM dealers d WHERE d."user"='d1000000-0000-0000-0000-000000000002';

-- new backfill on users that have no registration row yet (users 1,2,3)
SELECT gov_backfill_apply();
SELECT pg_temp.chk('S1-01 never-submitted pending dealer -> draft', (SELECT state FROM registration_applications WHERE user_id='d1000000-0000-0000-0000-000000000001' AND kind='dealer')='draft');
SELECT pg_temp.chk('S1-02 draft has no submitted_at', (SELECT submitted_at IS NULL FROM registration_applications WHERE user_id='d1000000-0000-0000-0000-000000000001' AND kind='dealer'));
SELECT pg_temp.chk('S1-03 genuine submission stays pending_review with its real submitted_at', (SELECT state='pending_review' AND submitted_at='2026-12-01 10:00:00+00' FROM registration_applications WHERE user_id='d1000000-0000-0000-0000-000000000002' AND kind='dealer'));
SELECT pg_temp.chk('S1-04 approved dealer stays approved', (SELECT state FROM registration_applications WHERE user_id='d1000000-0000-0000-0000-000000000003' AND kind='dealer')='approved');
SELECT pg_temp.chk('S1-05 legacy users.status untouched (still pending for the draft)', (SELECT status FROM users WHERE id='d1000000-0000-0000-0000-000000000001')='pending');

-- repair of rows written by the OLD backfill
DELETE FROM registration_applications WHERE user_id IN ('d1000000-0000-0000-0000-000000000004','d1000000-0000-0000-0000-000000000005');
INSERT INTO registration_applications(user_id,kind,attempt_no,state,submitted_at,decision_reason) VALUES
 ('d1000000-0000-0000-0000-000000000004','dealer',1,'pending_review',now(),'Initial governance backfill from legacy status'),
 ('d1000000-0000-0000-0000-000000000005','dealer',1,'pending_review',now(),'Initial governance backfill from legacy status');
INSERT INTO account_status_events(lifecycle,user_id,kind,from_state,to_state,action,correlation_id) VALUES
 ('registration','d1000000-0000-0000-0000-000000000005','dealer','draft','pending_review','submit',gen_random_uuid());
SELECT gov_backfill_repair_drafts_apply();
SELECT pg_temp.chk('S1-06 repair corrects an old-backfill row with no evidence', (SELECT state FROM registration_applications WHERE user_id='d1000000-0000-0000-0000-000000000004')='draft');
SELECT pg_temp.chk('S1-07 repair writes an append-only evidence event', (SELECT count(*) FROM account_status_events WHERE user_id='d1000000-0000-0000-0000-000000000004' AND action='backfill_correction')=1);
SELECT pg_temp.chk('S1-08 repair leaves a row that has registration history alone', (SELECT state FROM registration_applications WHERE user_id='d1000000-0000-0000-0000-000000000005')='pending_review');
SELECT pg_temp.chk('S1-09 repair does not touch the genuine submission', (SELECT state FROM registration_applications WHERE user_id='d1000000-0000-0000-0000-000000000002' AND kind='dealer')='pending_review');
SELECT pg_temp.chk('S1-10 repair is idempotent', (SELECT (gov_backfill_repair_drafts_apply()->>'corrected_to_draft')::int)=0);
SELECT pg_temp.chk('S1-11 one open attempt per user and kind still enforced (draft counts as open)',
  (SELECT count(*) FROM registration_applications WHERE user_id='d1000000-0000-0000-0000-000000000001' AND kind='dealer' AND state IN ('draft','pending_review','correction_required'))=1);

SELECT n AS result, CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS s, info FROM _r ORDER BY n;
SELECT 'SUMMARY pass=' || count(*) FILTER (WHERE ok) || ' fail=' || count(*) FILTER (WHERE NOT ok) FROM _r;
ROLLBACK;
