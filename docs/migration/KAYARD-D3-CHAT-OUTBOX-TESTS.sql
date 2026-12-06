\set ON_ERROR_STOP off
\pset tuples_only on
create temp table res(t text, r text, d text);
create or replace function pg_temp.rec(t text, ok boolean, d text) returns void language sql as $$ insert into res values(t, case when ok then 'PASS' else 'FAIL' end, d) $$;
SET session_replication_role = replica;  -- avoid FK to users in fixtures
insert into public.chats(id,participants) values ('00000000-0000-0000-0000-0000000000c1', array['00000000-0000-0000-0000-00000000000a'::uuid,'00000000-0000-0000-0000-00000000000b'::uuid]);
SET session_replication_role = origin;
-- T1 append writes message + outbox atomically
select public.kayad_append_chat_message_idempotent('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-00000000000a','hello','[]','11111111-1111-1111-1111-111111111111') ;
select pg_temp.rec('O1 append -> message AND outbox row same txn', (select count(*) from public.chat_message_outbox)=1 and jsonb_array_length((select messages from public.chats where id='00000000-0000-0000-0000-0000000000c1'))=1, 'outbox rows='||(select count(*) from public.chat_message_outbox));
-- T2 replay creates no second outbox
select public.kayad_append_chat_message_idempotent('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-00000000000a','hello','[]','11111111-1111-1111-1111-111111111111');
select pg_temp.rec('O2 idempotent replay -> no duplicate outbox/message', (select count(*) from public.chat_message_outbox)=1 and jsonb_array_length((select messages from public.chats where id='00000000-0000-0000-0000-0000000000c1'))=1, '');
-- T3 non-participant rejected, nothing written
do $$ begin perform public.kayad_append_chat_message_idempotent('00000000-0000-0000-0000-0000000000c1','00000000-0000-0000-0000-0000000000ff','x','[]','22222222-2222-2222-2222-222222222222'); perform pg_temp.rec('O3 non-participant blocked',false,'no error'); exception when others then perform pg_temp.rec('O3 non-participant blocked', sqlerrm='CHAT_FORBIDDEN', sqlerrm); end $$;
-- T4 claim respects min age
select pg_temp.rec('O4 claim min_age=30 returns 0 for fresh event', (select count(*) from public.kayad_claim_chat_outbox(20,60,30))=0, '');
-- T5 claim min_age=0 claims 1, attempts=1, processing
create temp table c5 as select * from public.kayad_claim_chat_outbox(20,60,0);
select pg_temp.rec('O5 claim(0) claims 1, status processing, attempts 1', (select count(*) from c5)=1 and (select status||attempts from public.chat_message_outbox)='processing1','');
-- T6 second claim while leased returns 0
select pg_temp.rec('O6 re-claim while lease active returns 0', (select count(*) from public.kayad_claim_chat_outbox(20,60,0))=0,'');
-- T7 lease expiry reclaim
update public.chat_message_outbox set locked_until=now()-interval '1 second';
create temp table c7 as select * from public.kayad_claim_chat_outbox(20,60,0);
select pg_temp.rec('O7 expired lease reclaimed, attempts 2', (select count(*) from c7)=1 and (select attempts from public.chat_message_outbox)=2,'');
-- T8 failure -> pending w/ backoff
select public.kayad_finish_chat_outbox((select event_id from public.chat_message_outbox),false,'boom');
select pg_temp.rec('O8 failure -> pending, backoff in future, error kept', (select status='pending' and next_attempt_at>now() and last_error='boom' from public.chat_message_outbox),'');
-- T9 dead after 8 attempts
update public.chat_message_outbox set attempts=8,status='processing';
select public.kayad_finish_chat_outbox((select event_id from public.chat_message_outbox),false,'boom');
select pg_temp.rec('O9 attempts>=8 -> dead', (select status from public.chat_message_outbox)='dead','');
-- T10 dead not claimed
select pg_temp.rec('O10 dead rows never reclaimed', (select count(*) from public.kayad_claim_chat_outbox(20,60,0))=0,'');
-- T11 success -> done, idempotent finish
update public.chat_message_outbox set status='processing';
select public.kayad_finish_chat_outbox((select event_id from public.chat_message_outbox),true,null);
select public.kayad_finish_chat_outbox((select event_id from public.chat_message_outbox),false,'late');
select pg_temp.rec('O11 done is terminal (late failure ignored)', (select status from public.chat_message_outbox)='done','');
-- T12 purge retention
update public.chat_message_outbox set processed_at=now()-interval '10 days';
select pg_temp.rec('O12 purge removes done older than retention', public.kayad_purge_chat_outbox(7)=1,'');
-- T13 grants
select pg_temp.rec('O13 anon/authenticated cannot EXECUTE claim; service_role can', not has_function_privilege('anon','public.kayad_claim_chat_outbox(integer,integer,integer)','EXECUTE') and not has_function_privilege('authenticated','public.kayad_claim_chat_outbox(integer,integer,integer)','EXECUTE') and has_function_privilege('service_role','public.kayad_claim_chat_outbox(integer,integer,integer)','EXECUTE'),'');
select pg_temp.rec('O14 outbox table not accessible to anon/authenticated', not has_table_privilege('anon','public.chat_message_outbox','SELECT') and not has_table_privilege('authenticated','public.chat_message_outbox','SELECT'),'');
select pg_temp.rec('O15 outbox/append functions are SECURITY INVOKER (service_role only caller)', (select bool_and(not prosecdef) from pg_proc where proname like 'kayad%chat%outbox' or proname='kayad_append_chat_message_idempotent'),'');
select t||' | '||r||' | '||d from res order by 1;
