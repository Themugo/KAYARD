\set ON_ERROR_STOP off
\pset tuples_only on
create temp table res(n serial, t text, r text, d text);
create or replace function pg_temp.rec(t text, ok boolean, d text default '') returns void language sql as $$ insert into res(t,r,d) values(t, case when ok then 'PASS' else 'FAIL' end, d) $$;
-- G1 bootstrap invite with no actor while open
select pg_temp.rec('OW1 bootstrap invitation (no actor) while open', (public.kayard_owner_issue_invitation('first@kayard.test','bootstrap','0000000000000000000000000000000000000000000000000000000000000001',now()+interval '1 day',null,'cli','seed')->>'ok')::bool);
select pg_temp.rec('OW2 unattended kind=invitation denied', public.kayard_owner_issue_invitation('x@kayard.test','invitation','0000000000000000000000000000000000000000000000000000000000000002',now()+interval '1 day',null,'cli','x')->>'code'='OWNER_ACTOR_REQUIRED');
select pg_temp.rec('OW3 duplicate pending invite denied', public.kayard_owner_issue_invitation('first@kayard.test','bootstrap','0000000000000000000000000000000000000000000000000000000000000003',now()+interval '1 day',null,'cli','x')->>'code'='OWNER_INVITATION_PENDING');
select pg_temp.rec('OW4 expiry >7d rejected', public.kayard_owner_issue_invitation('y@kayard.test','bootstrap','0000000000000000000000000000000000000000000000000000000000000004',now()+interval '9 days',null,'cli','x')->>'code'='OWNER_INVALID_EXPIRY');
select pg_temp.rec('OW5 accept without password denied', public.kayard_owner_accept_invitation_atomic('0000000000000000000000000000000000000000000000000000000000000001','First Owner',null,null)->>'code'='OWNER_PASSWORD_REQUIRED');
select public.kayard_owner_accept_invitation_atomic('0000000000000000000000000000000000000000000000000000000000000001','First Owner',repeat('p',30),null) as acc \gset
select pg_temp.rec('OW6 accept creates verified user + owner membership', :'acc'::jsonb->>'ok'='true' and (select count(*) from public.users where email='first@kayard.test' and email_verified)=1 and (select count(*) from public.owner_memberships where status='active')=1, :'acc');
select pg_temp.rec('OW7 usable owner count = 1', public.kayard_owner_usable_count()=1);
select pg_temp.rec('OW8 invitation token cannot be reused', public.kayard_owner_accept_invitation_atomic('0000000000000000000000000000000000000000000000000000000000000001','First Owner',repeat('p',30),null)->>'code'='OWNER_INVITATION_INVALID');
select pg_temp.rec('OW9 new account created with role user (no platform role escalation)', (select role from public.users where email='first@kayard.test')='user');
select id as o1 from public.users where email='first@kayard.test' \gset
select pg_temp.rec('OW10 non-owner actor cannot invite', public.kayard_owner_issue_invitation('z@kayard.test','invitation','0000000000000000000000000000000000000000000000000000000000000004',now()+interval '1 day',gen_random_uuid(),'x','x')->>'code'='OWNER_ACTOR_NOT_OWNER');
select pg_temp.rec('OW11 bootstrap_close ok with usable owner', (public.kayard_owner_bootstrap_close('cli','seeded')->>'ok')::bool);
select pg_temp.rec('OW12 bootstrap invite after close denied', public.kayard_owner_issue_invitation('b@kayard.test','bootstrap','0000000000000000000000000000000000000000000000000000000000000005',now()+interval '1 day',null,'cli','x')->>'code'='OWNER_BOOTSTRAP_CLOSED');
select pg_temp.rec('OW13 recovery refused while a usable owner exists', public.kayard_owner_issue_invitation('r@kayard.test','recovery','0000000000000000000000000000000000000000000000000000000000000005',now()+interval '1 day',null,'cli','x')->>'code'='OWNER_RECOVERY_NOT_NEEDED');
select pg_temp.rec('OW14 owner invites second owner', (public.kayard_owner_issue_invitation('second@kayard.test','invitation','0000000000000000000000000000000000000000000000000000000000000002',now()+interval '1 day',:'o1'::uuid,'owner1','n')->>'ok')::bool);
select (public.kayard_owner_accept_invitation_atomic('0000000000000000000000000000000000000000000000000000000000000002','Second',repeat('q',30),null)->>'ok')::bool as acc2 \gset
select pg_temp.rec('OW15 accept second (new acct) - clean two-statement retest', :'acc2' and public.kayard_owner_usable_count()=2, 'usable='||public.kayard_owner_usable_count());
select id as o2 from public.users where email='second@kayard.test' \gset
select pg_temp.rec('OW16 non-owner cannot revoke membership', public.kayard_owner_revoke_membership_atomic(:'o2'::uuid,gen_random_uuid(),'x','x')->>'code'='OWNER_ACTOR_NOT_OWNER');
-- existing verified account must sign in
insert into public.users(name,email,role,status,email_verified) values('Verified Existing','vex@kayard.test','user','approved',true);
select pg_temp.rec('OW17 owner invites existing verified account', (public.kayard_owner_issue_invitation('vex@kayard.test','invitation','0000000000000000000000000000000000000000000000000000000000000003',now()+interval '1 day',:'o1'::uuid,'owner1','n')->>'ok')::bool);
select pg_temp.rec('OW18 verified existing account requires sign-in (token alone refused)', public.kayard_owner_accept_invitation_atomic('0000000000000000000000000000000000000000000000000000000000000003','x',repeat('z',30),null)->>'code'='OWNER_LOGIN_REQUIRED');
-- squatter (unverified) takeover
insert into public.users(name,email,role,status,email_verified) values('Squatter','sq@kayard.test','user','approved',false);
select id as sq from public.users where email='sq@kayard.test' \gset
insert into public.user_auth(user_id,password,token_version) values(:'sq'::uuid,'oldhash-oldhash-oldhash-1',3);
select pg_temp.rec('OW19 invite for squatted address', (public.kayard_owner_issue_invitation('sq@kayard.test','invitation','0000000000000000000000000000000000000000000000000000000000000004',now()+interval '1 day',:'o1'::uuid,'owner1','n')->>'ok')::bool);
select public.kayard_owner_accept_invitation_atomic('0000000000000000000000000000000000000000000000000000000000000004','x',repeat('n',30),null) as sqacc \gset
select pg_temp.rec('OW20 unverified squatter row taken over: credentials replaced, token_version bumped, verified', :'sqacc'::jsonb->>'credentials_reset'='true' and (select token_version from public.user_auth where user_id=:'sq'::uuid)=4 and (select password from public.user_auth where user_id=:'sq'::uuid)=repeat('n',30) and (select email_verified from public.users where id=:'sq'::uuid), :'sqacc');
-- suspension
select pg_temp.rec('OW21 suspended owner stops being usable', (select (update_ok) from (select true update_ok) q) and (with u as (update public.users set status='suspended' where id=:'o2'::uuid returning 1) select public.kayard_owner_usable(:'o2'::uuid)=false from u));
update public.users set status='approved' where id=:'o2'::uuid;
select pg_temp.rec('OW22 banned owner stops being usable', (with u as (update public.users set is_banned=true where id=:'o2'::uuid returning 1) select public.kayard_owner_usable(:'o2'::uuid)=false from u));
update public.users set is_banned=false where id=:'o2'::uuid;
-- events immutability
do $$ begin begin update public.owner_membership_events set reason='tamper'; perform pg_temp.rec('OW23 events immutable (update)',false); exception when others then perform pg_temp.rec('OW23 events immutable (update)', sqlstate='42501'); end; begin delete from public.owner_membership_events; perform pg_temp.rec('OW24 events immutable (delete)',false); exception when others then perform pg_temp.rec('OW24 events immutable (delete)', sqlstate='42501'); end; begin truncate public.owner_membership_events; perform pg_temp.rec('OW25 events immutable (truncate)',false); exception when others then perform pg_temp.rec('OW25 events immutable (truncate)', sqlstate='42501'); end; end $$;
select pg_temp.rec('OW26 denials are logged (denied events exist)', (select count(*) from public.owner_membership_events where result='denied')>=5, (select count(*)::text from public.owner_membership_events where result='denied'));
select pg_temp.rec('OW27 anon/authenticated cannot execute write path; service_role can', not has_function_privilege('anon','public.kayard_owner_accept_invitation_atomic(text,text,text,uuid)','EXECUTE') and not has_function_privilege('authenticated','public.kayard_owner_revoke_membership_atomic(uuid,uuid,text,text)','EXECUTE') and has_function_privilege('service_role','public.kayard_owner_issue_invitation(text,text,text,timestamptz,uuid,text,text)','EXECUTE'));
select pg_temp.rec('OW28 helpers not granted to service_role', not has_function_privilege('service_role','public.kayard_owner_usable(uuid)','EXECUTE'));
select pg_temp.rec('OW29 tables: no client write/read grants', not has_table_privilege('authenticated','public.owner_memberships','SELECT') and not has_table_privilege('service_role','public.owner_memberships','INSERT'));
select :'o1' o1, :'o2' o2 \gset p_
select t||' | '||r||' | '||left(d,80) from res order by n;
