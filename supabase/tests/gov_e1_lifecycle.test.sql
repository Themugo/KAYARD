-- E1 database tests (LOCAL Postgres only). Runs inside a transaction that is ROLLED BACK: leaves no data behind.
-- Usage: psql -h 127.0.0.1 -p 54329 -U postgres -d core_e -v ON_ERROR_STOP=1 -f supabase/tests/gov_e1_lifecycle.test.sql
\set QUIET on
BEGIN;
CREATE TEMP TABLE _r(n text, ok boolean, info text);
CREATE TEMP TABLE _o(k text PRIMARY KEY, v jsonb);
CREATE FUNCTION pg_temp.keep(p_k text, p_v jsonb) RETURNS void LANGUAGE sql AS $$ INSERT INTO _o VALUES (p_k, p_v) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v $$;
CREATE FUNCTION pg_temp.chk(p_name text, p_ok boolean, p_info text DEFAULT '') RETURNS void LANGUAGE sql AS $$ INSERT INTO _r VALUES (p_name, COALESCE(p_ok,false), p_info) $$;
CREATE FUNCTION pg_temp.fails(p_name text, p_sql text, p_expect text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  EXECUTE p_sql;
  INSERT INTO _r VALUES (p_name, false, 'expected failure ' || p_expect || ' but statement succeeded');
EXCEPTION WHEN OTHERS THEN
  INSERT INTO _r VALUES (p_name, position(p_expect IN SQLERRM) > 0, left(SQLERRM, 120));
END $$;

-- fixtures
INSERT INTO users(id,name,email,role,status) VALUES
 ('a0000000-0000-0000-0000-000000000001','T Admin','t-admin@e1.test','admin','approved'),
 ('a0000000-0000-0000-0000-000000000002','T Super','t-super@e1.test','superadmin','approved'),
 ('a0000000-0000-0000-0000-000000000003','T Super2','t-super2@e1.test','superadmin','approved'),
 ('b0000000-0000-0000-0000-000000000001','T Personal','t-personal@e1.test','user','approved'),
 ('b0000000-0000-0000-0000-000000000002','T Dealer','t-dealer@e1.test','dealer','pending'),
 ('b0000000-0000-0000-0000-000000000003','T Personal B','t-personal-b@e1.test','user','approved'),
 ('b0000000-0000-0000-0000-000000000004','T Inspector Co','t-other@e1.test','broker','pending'),
 ('c0000000-0000-0000-0000-000000000001','T Staff Admin Target','t-admin2@e1.test','admin','approved');
INSERT INTO user_auth(user_id,password,email_verify_token,reset_token) VALUES
 ('b0000000-0000-0000-0000-000000000001','hash','verifytok','resettok'),('b0000000-0000-0000-0000-000000000003','hash','verifytok','resettok');
INSERT INTO refresh_tokens("user",expires_at,token_hash) VALUES ('b0000000-0000-0000-0000-000000000001', now()+interval '1 day','h1'),('b0000000-0000-0000-0000-000000000001', now()+interval '1 day','h2');

-- NOTE: each state-changing call is its OWN statement (a function and a subquery in one statement share a snapshot).
-- ===== ACCESS: valid transitions
SELECT pg_temp.keep('acc01', gov_transition_access('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000001','suspend','Repeated policy breach case 114'));
SELECT pg_temp.chk('ACC-01 suspend personal (admin) -> access suspended', (SELECT (v->>'changed')::boolean FROM _o WHERE k='acc01') AND (SELECT access_state FROM users WHERE id='b0000000-0000-0000-0000-000000000001')='suspended');
SELECT pg_temp.chk('ACC-02 legacy users.status synchronised to suspended in same transaction', (SELECT status FROM users WHERE id='b0000000-0000-0000-0000-000000000001')='suspended');
SELECT pg_temp.chk('ACC-03 suspend revoked refresh tokens and bumped token version', (SELECT count(*) FROM refresh_tokens WHERE "user"='b0000000-0000-0000-0000-000000000001' AND is_revoked)=2 AND (SELECT token_version FROM user_auth WHERE user_id='b0000000-0000-0000-0000-000000000001')=1);
SELECT pg_temp.chk('ACC-04 event, pending notification and audit_logs row written', (SELECT count(*) FROM account_status_events WHERE user_id='b0000000-0000-0000-0000-000000000001' AND action='suspend')=1 AND (SELECT count(*) FROM account_event_notifications n JOIN account_status_events e ON e.id=n.event_id WHERE e.user_id='b0000000-0000-0000-0000-000000000001' AND n.state='pending')=1 AND (SELECT count(*) FROM audit_logs WHERE entity_id='b0000000-0000-0000-0000-000000000001' AND action='gov_access_suspend')=1);
SELECT pg_temp.keep('acc05', gov_transition_access('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000001','suspend','Repeated policy breach case 114'));
SELECT pg_temp.chk('ACC-05 repeat suspend is idempotent (changed=false, no second event)', (SELECT (v->>'changed')::boolean FROM _o WHERE k='acc05')=false AND (SELECT count(*) FROM account_status_events WHERE user_id='b0000000-0000-0000-0000-000000000001' AND action='suspend')=1);
SELECT pg_temp.chk('ACC-06 restriction row records scope and reason', (SELECT count(*) FROM account_restrictions WHERE user_id='b0000000-0000-0000-0000-000000000001' AND kind='suspension' AND lifted_at IS NULL AND (scope->>'login')::boolean)=1);
SELECT pg_temp.keep('acc07', gov_transition_access('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000001','unsuspend','Appeal upheld after review'));
SELECT pg_temp.chk('ACC-07 unsuspend returns to active, lifts restriction, legacy approved', (SELECT v->>'to' FROM _o WHERE k='acc07')='active' AND (SELECT status FROM users WHERE id='b0000000-0000-0000-0000-000000000001')='approved' AND (SELECT count(*) FROM account_restrictions WHERE user_id='b0000000-0000-0000-0000-000000000001' AND lifted_at IS NOT NULL)=1);
SELECT pg_temp.keep('acc08', gov_transition_access('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000003','suspend','Publishing paused pending review','{"login":false,"publish":true}'));
SELECT pg_temp.chk('ACC-08 suspension with login not blocked does not revoke sessions', (SELECT (v->>'sessionsRevoked')::int FROM _o WHERE k='acc08')=0);
SELECT pg_temp.keep('acc09', gov_transition_access('a0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000003','ban','Confirmed payment fraud',NULL,'CASE-2026-0007'));
SELECT pg_temp.chk('ACC-09 ban (Super Admin) with evidence -> banned, is_banned synced', (SELECT v->>'to' FROM _o WHERE k='acc09')='banned' AND (SELECT is_banned FROM users WHERE id='b0000000-0000-0000-0000-000000000003') AND (SELECT count(*) FROM account_restrictions WHERE user_id='b0000000-0000-0000-0000-000000000003' AND kind='ban' AND evidence_ref='CASE-2026-0007')=1);
SELECT pg_temp.keep('acc10a', gov_transition_access('a0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000001','deactivate','Account closed at user request'));
SELECT pg_temp.chk('ACC-10a deactivate (Super Admin) -> deactivated, legacy deactivated_at set', (SELECT v->>'to' FROM _o WHERE k='acc10a')='deactivated' AND (SELECT deactivated_at IS NOT NULL FROM users WHERE id='b0000000-0000-0000-0000-000000000001'));
SELECT pg_temp.keep('acc10b', gov_transition_access('a0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000001','reactivate','User asked to reopen account'));
SELECT pg_temp.chk('ACC-10b reactivate -> active, legacy deactivated_at cleared', (SELECT v->>'to' FROM _o WHERE k='acc10b')='active' AND (SELECT deactivated_at IS NULL FROM users WHERE id='b0000000-0000-0000-0000-000000000001'));

-- ===== ACCESS: refusals
SELECT pg_temp.fails('ACC-11 reason mandatory', $q$SELECT gov_transition_access('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000001','suspend','short')$q$, 'GOV_REASON_REQUIRED');
SELECT pg_temp.fails('ACC-12 ban without evidence refused', $q$SELECT gov_transition_access('a0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000001','ban','Some long reason here')$q$, 'GOV_EVIDENCE_REQUIRED');
SELECT pg_temp.fails('ACC-13 self action refused', $q$SELECT gov_transition_access('a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000001','suspend','Trying to suspend myself')$q$, 'GOV_SELF_ACTION_FORBIDDEN');
SELECT pg_temp.fails('ACC-14 Super Admin target protected', $q$SELECT gov_transition_access('a0000000-0000-0000-0000-000000000002','a0000000-0000-0000-0000-000000000003','suspend','Attempt on other superadmin')$q$, 'GOV_PROTECTED_IDENTITY');
SELECT pg_temp.fails('ACC-15 admin cannot act on admin', $q$SELECT gov_transition_access('a0000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000001','suspend','Admin acting on peer admin')$q$, 'GOV_RANK_FORBIDDEN');
SELECT pg_temp.fails('ACC-16 dealer suspend refused on generic path', $q$SELECT gov_transition_access('a0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000002','suspend','Bypass attempt through generic endpoint')$q$, 'GOV_USE_DEALER_WORKFLOW');
SELECT pg_temp.fails('ACC-16b dealer ban refused on generic path', $q$SELECT gov_transition_access('a0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000002','ban','Bypass attempt through generic ban','{}','CASE-1')$q$, 'GOV_USE_DEALER_WORKFLOW');
SELECT pg_temp.keep('acc17', gov_transition_access('a0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000002','suspend','Approved suspension request 55',NULL,NULL,NULL,true));
SELECT pg_temp.chk('ACC-17 dealer suspend allowed via dealer workflow flag', (SELECT (v->>'changed')::boolean FROM _o WHERE k='acc17'));
SELECT pg_temp.fails('ACC-18 admin cannot deactivate (Super Admin only)', $q$SELECT gov_transition_access('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000001','deactivate','Admin attempting deactivation')$q$, 'GOV_RANK_FORBIDDEN');
SELECT pg_temp.keep('acc19', gov_transition_access('a0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000001','unsuspend','Unsuspend an active account'));
SELECT pg_temp.chk('ACC-19 unsuspend on active account is an idempotent no-op', (SELECT (v->>'changed')::boolean FROM _o WHERE k='acc19')=false);
SELECT pg_temp.fails('ACC-20 banned account cannot be suspended (invalid transition)', $q$SELECT gov_transition_access('a0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000003','suspend','Suspend a banned account')$q$, 'GOV_INVALID_TRANSITION');
SELECT pg_temp.fails('ACC-21 lift_ban needs second-person approval (not in E1)', $q$SELECT gov_transition_access('a0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000003','lift_ban','Lifting ban without approval flow')$q$, 'GOV_APPROVAL_REQUIRED');
SELECT pg_temp.fails('ACC-22 unknown action refused', $q$SELECT gov_transition_access('a0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000001','delete','Delete through access function')$q$, 'GOV_INVALID_ACTION');
SELECT pg_temp.fails('ACC-23 non-admin actor cannot act', $q$SELECT gov_transition_access('b0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000003','suspend','Non admin trying to suspend')$q$, 'GOV_ACTOR_NOT_ACTIVE_ADMIN');

-- ===== REGISTRATION lifecycle
SELECT pg_temp.keep('reg01', gov_transition_registration('b0000000-0000-0000-0000-000000000004','b0000000-0000-0000-0000-000000000004','other','start'));
SELECT pg_temp.chk('REG-01 start creates draft attempt 1', (SELECT v->>'to' FROM _o WHERE k='reg01')='draft');
SELECT pg_temp.keep('reg02', gov_transition_registration('b0000000-0000-0000-0000-000000000004','b0000000-0000-0000-0000-000000000004','other','start'));
SELECT pg_temp.chk('REG-02 repeat start is idempotent (no duplicate application)', (SELECT (v->>'changed')::boolean FROM _o WHERE k='reg02')=false AND (SELECT count(*) FROM registration_applications WHERE user_id='b0000000-0000-0000-0000-000000000004' AND kind='other')=1);
SELECT pg_temp.keep('reg03', gov_transition_registration('b0000000-0000-0000-0000-000000000004','b0000000-0000-0000-0000-000000000004','other','submit'));
SELECT pg_temp.chk('REG-03 submit -> pending_review', (SELECT v->>'to' FROM _o WHERE k='reg03')='pending_review');
SELECT pg_temp.fails('REG-04 applicant cannot approve own application', $q$SELECT gov_transition_registration('b0000000-0000-0000-0000-000000000004','b0000000-0000-0000-0000-000000000004','other','approve')$q$, 'GOV_SELF_ACTION_FORBIDDEN');
SELECT pg_temp.fails('REG-05 request correction needs reason', $q$SELECT gov_transition_registration('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000004','other','request_correction','short')$q$, 'GOV_REASON_REQUIRED');
SELECT pg_temp.keep('reg06', gov_transition_registration('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000004','other','request_correction','Business licence photo is unreadable'));
SELECT pg_temp.chk('REG-06 request correction -> correction_required', (SELECT v->>'to' FROM _o WHERE k='reg06')='correction_required');
SELECT pg_temp.keep('reg07', gov_transition_registration('b0000000-0000-0000-0000-000000000004','b0000000-0000-0000-0000-000000000004','other','resubmit'));
SELECT pg_temp.chk('REG-07 resubmit -> pending_review', (SELECT v->>'to' FROM _o WHERE k='reg07')='pending_review');
SELECT pg_temp.keep('reg08', gov_transition_registration('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000004','other','approve'));
SELECT pg_temp.chk('REG-08 approve -> approved, legacy status approved', (SELECT v->>'to' FROM _o WHERE k='reg08')='approved' AND (SELECT status FROM users WHERE id='b0000000-0000-0000-0000-000000000004')='approved');
SELECT pg_temp.keep('reg09', gov_transition_registration('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000004','other','approve'));
SELECT pg_temp.chk('REG-09 repeat approve is idempotent', (SELECT (v->>'changed')::boolean FROM _o WHERE k='reg09')=false);
SELECT pg_temp.fails('REG-10 reset of an APPROVED application refused', $q$SELECT gov_transition_registration('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000004','other','reset','Trying to reset approved record')$q$, 'GOV_RESET_NOT_ALLOWED');
SELECT pg_temp.fails('REG-11 invalid transition (reject an approved application)', $q$SELECT gov_transition_registration('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000004','other','reject','Reject after approval is invalid')$q$, 'GOV_INVALID_TRANSITION');
-- dealer: it is currently SUSPENDED (ACC-17) -> restricted account cannot be approved; reinstate through the dealer workflow first
SELECT pg_temp.keep('reg11b', gov_transition_access('a0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000002','unsuspend','Approved reinstatement request 56',NULL,NULL,NULL,true));
SELECT gov_transition_registration('b0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000002','dealer','start');
SELECT gov_transition_registration('b0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000002','dealer','submit');
SELECT pg_temp.keep('reg12', gov_transition_registration('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000002','dealer','reject','Documents belong to another business'));
SELECT pg_temp.chk('REG-12 reject (reason mandatory) -> rejected, legacy rejected', (SELECT v->>'to' FROM _o WHERE k='reg12')='rejected' AND (SELECT status FROM users WHERE id='b0000000-0000-0000-0000-000000000002')='rejected');
SELECT pg_temp.fails('REG-13 applicant cannot silently restart a rejected application', $q$SELECT gov_transition_registration('b0000000-0000-0000-0000-000000000002','b0000000-0000-0000-0000-000000000002','dealer','start')$q$, 'GOV_INVALID_TRANSITION');
SELECT pg_temp.keep('reg14', gov_transition_registration('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000002','dealer','reset','Applicant submitted the wrong business registration','TICKET-8841','Call back customer'));
SELECT pg_temp.chk('REG-14 reset: attempt 1 preserved as reset_for_reapplication, attempt 2 is a new draft linked to it, same user', (SELECT (v->>'newAttemptNo')::int FROM _o WHERE k='reg14')=2
   AND (SELECT count(*) FROM registration_applications WHERE user_id='b0000000-0000-0000-0000-000000000002' AND kind='dealer')=2
   AND (SELECT state FROM registration_applications WHERE user_id='b0000000-0000-0000-0000-000000000002' AND attempt_no=1)='reset_for_reapplication'
   AND (SELECT state FROM registration_applications WHERE user_id='b0000000-0000-0000-0000-000000000002' AND attempt_no=2)='draft'
   AND (SELECT prior_attempt_id FROM registration_applications WHERE user_id='b0000000-0000-0000-0000-000000000002' AND attempt_no=2)=(SELECT id FROM registration_applications WHERE user_id='b0000000-0000-0000-0000-000000000002' AND attempt_no=1)
   AND (SELECT reset_reason FROM registration_applications WHERE user_id='b0000000-0000-0000-0000-000000000002' AND attempt_no=1) LIKE 'Applicant submitted%');
SELECT pg_temp.chk('REG-15 no duplicate identity created by reset', (SELECT count(*) FROM users WHERE email='t-dealer@e1.test')=1);
SELECT pg_temp.keep('reg16', gov_transition_registration('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000002','dealer','reset','Applicant submitted the wrong business registration'));
SELECT pg_temp.chk('REG-16 repeat reset is idempotent: no third attempt, still exactly one open attempt', (SELECT (v->>'changed')::boolean FROM _o WHERE k='reg16')=false AND (SELECT count(*) FROM registration_applications WHERE user_id='b0000000-0000-0000-0000-000000000002' AND kind='dealer')=2 AND (SELECT count(*) FROM registration_applications WHERE user_id='b0000000-0000-0000-0000-000000000002' AND kind='dealer' AND state IN ('draft','pending_review','correction_required'))=1);
SELECT pg_temp.fails('REG-17 DB blocks a second open attempt', $q$INSERT INTO registration_applications(user_id,kind,attempt_no,state) VALUES ('b0000000-0000-0000-0000-000000000002','dealer',9,'draft')$q$, 'registration_applications_one_open_attempt');
SELECT pg_temp.chk('REG-18 ban kept: the banned account is still banned before reset', (SELECT access_state FROM users WHERE id='b0000000-0000-0000-0000-000000000003')='banned');
SELECT pg_temp.fails('REG-18b a BANNED applicant cannot start or change an application', $q$SELECT gov_transition_registration('b0000000-0000-0000-0000-000000000003','b0000000-0000-0000-0000-000000000003','personal','start')$q$, 'GOV_ACCOUNT_RESTRICTED');
INSERT INTO registration_applications(user_id,kind,attempt_no,state) VALUES ('b0000000-0000-0000-0000-000000000003','personal',1,'pending_review');
SELECT gov_transition_registration('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000003','personal','reset','Duplicate application created in error');
SELECT pg_temp.chk('REG-19 reset left password + reset token untouched, cleared only the e-mail verification token', (SELECT password='hash' AND reset_token='resettok' AND email_verify_token IS NULL FROM user_auth WHERE user_id='b0000000-0000-0000-0000-000000000003'));
SELECT pg_temp.chk('REG-19b reset did NOT reactivate the BANNED account', (SELECT access_state FROM users WHERE id='b0000000-0000-0000-0000-000000000003')='banned' AND (SELECT is_banned FROM users WHERE id='b0000000-0000-0000-0000-000000000003'));
SELECT pg_temp.fails('REG-20 staff accounts have no public application', $q$SELECT gov_transition_registration('a0000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000001','personal','reset','Staff account must not be reset here')$q$, 'GOV_STAFF_HAS_NO_APPLICATION');

-- ===== evidence immutability, legacy guard, consistency
SELECT pg_temp.fails('EVT-01 events cannot be UPDATEd', $q$UPDATE account_status_events SET reason='tampered'$q$, 'append-only');
SELECT pg_temp.fails('EVT-02 events cannot be DELETEd', $q$DELETE FROM account_status_events$q$, 'append-only');
SELECT pg_temp.chk('LEG-01 legacy guard OFF by default', (SELECT value FROM governance_settings WHERE key='legacy_lock_mode')='off');
UPDATE governance_settings SET value='enforce' WHERE key='legacy_lock_mode';
SELECT pg_temp.fails('LEG-02 enforce mode: direct users.status write refused', $q$UPDATE users SET status='rejected' WHERE id='b0000000-0000-0000-0000-000000000001'$q$, 'GOV_LEGACY_STATUS_READONLY');
SELECT pg_temp.fails('LEG-03 enforce mode: direct is_banned write refused', $q$UPDATE users SET is_banned=true WHERE id='b0000000-0000-0000-0000-000000000001'$q$, 'GOV_LEGACY_STATUS_READONLY');
SELECT pg_temp.fails('LEG-03b enforce mode: direct deactivated_at write refused', $q$UPDATE users SET deactivated_at=now() WHERE id='b0000000-0000-0000-0000-000000000001'$q$, 'GOV_LEGACY_STATUS_READONLY');
SELECT pg_temp.keep('leg04', gov_transition_access('a0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000001','suspend','Check transition works in enforce mode'));
SELECT pg_temp.chk('LEG-04 enforce mode: transition function still writes the legacy projection', (SELECT (v->>'changed')::boolean FROM _o WHERE k='leg04') AND (SELECT status FROM users WHERE id='b0000000-0000-0000-0000-000000000001')='suspended');
UPDATE users SET bio='ok' WHERE id='b0000000-0000-0000-0000-000000000001';
SELECT pg_temp.chk('LEG-05 enforce mode: unrelated column update unaffected', (SELECT bio FROM users WHERE id='b0000000-0000-0000-0000-000000000001')='ok');
SELECT pg_temp.chk('LEG-06 drift report is empty for governed fixtures', (SELECT count(*) FROM gov_consistency_report() WHERE user_id::text ~ '^[abc]0000000')=0);
SELECT pg_temp.chk('PRIV-01 anon/authenticated have no EXECUTE on transition functions', NOT has_function_privilege('anon','gov_transition_access(uuid,uuid,text,text,jsonb,text,uuid,boolean,timestamptz,timestamptz)','EXECUTE') AND NOT has_function_privilege('authenticated','gov_transition_registration(uuid,uuid,text,text,text,text,text,uuid)','EXECUTE'));
SELECT pg_temp.chk('PRIV-02 anon/authenticated have no table access to governance tables', NOT has_table_privilege('authenticated','account_status_events','SELECT') AND NOT has_table_privilege('anon','registration_applications','SELECT') AND NOT has_table_privilege('authenticated','governance_settings','UPDATE'));

SELECT n, CASE WHEN ok THEN 'PASS' ELSE 'FAIL' END AS result, CASE WHEN ok THEN '' ELSE info END AS detail FROM _r ORDER BY n;
SELECT 'SUMMARY pass=' || count(*) FILTER (WHERE ok) || ' fail=' || count(*) FILTER (WHERE NOT ok) FROM _r;
ROLLBACK;
