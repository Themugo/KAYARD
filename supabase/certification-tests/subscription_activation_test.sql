\set ON_ERROR_STOP off
\pset tuples_only on
create temp table res(n serial, t text, r text, d text);
create or replace function pg_temp.rec(t text, ok boolean, d text default '') returns void language sql as $$ insert into res(t,r,d) values(t, case when ok then 'PASS' else 'FAIL' end, d) $$;
create or replace function pg_temp.denied(sql text) returns text language plpgsql as $$ begin execute sql; return 'NO_ERROR'; exception when others then return sqlerrm; end $$;
insert into users(id,name,email,role,status) values (gen_random_uuid(),'Dealer1','d1@t.test','dealer','approved'),(gen_random_uuid(),'Dealer2','d2@t.test','dealer','approved') on conflict do nothing;
select id as d1 from users where email='d1@t.test' \gset
select id as d2 from users where email='d2@t.test' \gset
select id as sa1 from users where email='sa1@t.test' \gset
select id as sa2 from users where email='sa2@t.test' \gset
insert into payments(id,user_id,amount,type,status) values ('00000000-0000-0000-0000-0000000000a1',:'d1',5000,'package_upgrade','success'),('00000000-0000-0000-0000-0000000000a2',:'d1',5000,'package_upgrade','pending'),('00000000-0000-0000-0000-0000000000a3',:'d2',5000,'package_upgrade','success'),('00000000-0000-0000-0000-0000000000a4',:'d1',9000,'package_upgrade','success'),('00000000-0000-0000-0000-0000000000a5',:'d1',5000,'bid','success');
select (kayard_activate_dealer_subscription_atomic('00000000-0000-0000-0000-0000000000a1',:'d1','gold','Gold',5000,'KES',20,'[]',30,'h1')->>'status')='active' as ok \gset
select pg_temp.rec('E4S-01 activation succeeds on hosted-shaped partial unique index (ON CONFLICT bug gone)', :'ok');
select pg_temp.rec('E4S-02 ledger posted DR1000/CR4100 500000 minor', (select count(*) from ledger_lines l join ledger_transactions t on t.id=l.txn_id where t.txn_type='subscription_activation' and l.amount_minor=500000)=2);
select (kayard_activate_dealer_subscription_atomic('00000000-0000-0000-0000-0000000000a1',:'d1','gold','Gold',5000,'KES',20,'[]',30,'h1')) as rp \gset
select pg_temp.rec('E4S-03 replay is idempotent and does NOT cancel the active subscription', (:'rp'::jsonb->>'idempotent')::bool and (select status from dealer_subscriptions where payment_id='00000000-0000-0000-0000-0000000000a1')='active' and (select count(*) from dealer_subscriptions where dealer=:'d1')=1);
select pg_temp.rec('E4S-04 replay posted no second ledger txn', (select count(*) from ledger_transactions where txn_type='subscription_activation')=1);
select pg_temp.rec('E4S-05 pending payment rejected, no state', pg_temp.denied(format($$select kayard_activate_dealer_subscription_atomic('00000000-0000-0000-0000-0000000000a2',%L,'gold','Gold',5000,'KES',20,'[]',30,'h')$$,:'d1')) like '%NOT_VERIFIED%' and (select count(*) from dealer_subscriptions where payment_id='00000000-0000-0000-0000-0000000000a2')=0);
select pg_temp.rec('E4S-06 nonexistent payment rejected', pg_temp.denied(format($$select kayard_activate_dealer_subscription_atomic(gen_random_uuid(),%L,'gold','Gold',5000,'KES',20,'[]',30,'h')$$,:'d1')) like '%PAYMENT_NOT_FOUND%');
select pg_temp.rec('E4S-07 other dealer cannot use the payment', pg_temp.denied(format($$select kayard_activate_dealer_subscription_atomic('00000000-0000-0000-0000-0000000000a3',%L,'gold','Gold',5000,'KES',20,'[]',30,'h')$$,:'d1')) like '%DEALER_MISMATCH%');
select pg_temp.rec('E4S-08 amount mismatch rejected (caller cannot choose price)', pg_temp.denied(format($$select kayard_activate_dealer_subscription_atomic('00000000-0000-0000-0000-0000000000a4',%L,'gold','Gold',100,'KES',20,'[]',30,'h')$$,:'d1')) like '%AMOUNT_MISMATCH%');
select pg_temp.rec('E4S-09 wrong payment purpose rejected', pg_temp.denied(format($$select kayard_activate_dealer_subscription_atomic('00000000-0000-0000-0000-0000000000a5',%L,'gold','Gold',5000,'KES',20,'[]',30,'h')$$,:'d1')) like '%WRONG_PURPOSE%');
select pg_temp.rec('E4S-10 currency other than KES rejected', pg_temp.denied(format($$select kayard_activate_dealer_subscription_atomic('00000000-0000-0000-0000-0000000000a4',%L,'gold','Gold',9000,'USD',20,'[]',30,'h')$$,:'d1')) like '%CURRENCY%');
-- plan switch with a new verified payment: old retired, exactly one active
select (kayard_activate_dealer_subscription_atomic('00000000-0000-0000-0000-0000000000a4',:'d1','platinum','Platinum',9000,'KES',50,'[]',30,'h2')->>'status')='active' as ok \gset
select pg_temp.rec('E4S-11 plan switch retires previous active entitlement; exactly one active', :'ok' and (select count(*) from dealer_subscriptions where dealer=:'d1' and status='active')=1 and (select status from dealer_subscriptions where payment_id='00000000-0000-0000-0000-0000000000a1')='cancelled');
-- pause: blocks activation atomically (no state, no ledger)
select kayard_fin_set_control('payments_paused',true,:'sa1','subscription pause test');
insert into payments(id,user_id,amount,type,status) values ('00000000-0000-0000-0000-0000000000a6',:'d2',5000,'package_upgrade','success');
select pg_temp.rec('E4S-12 payments pause blocks activation; no subscription, no ledger', pg_temp.denied(format($$select kayard_activate_dealer_subscription_atomic('00000000-0000-0000-0000-0000000000a6',%L,'gold','Gold',5000,'KES',20,'[]',30,'h')$$,:'d2')) like '%FIN_PAUSED%' and (select count(*) from dealer_subscriptions where dealer=:'d2')=0 and (select count(*) from ledger_transactions where reference='SUB-00000000-0000-0000-0000-0000000000a6')=0);
select kayard_fin_set_control('payments_paused',false,:'sa1','end of test',:'sa2');
select (kayard_activate_dealer_subscription_atomic('00000000-0000-0000-0000-0000000000a6',:'d2','gold','Gold',5000,'KES',20,'[]',30,'h')->>'status')='active' as ok \gset
select pg_temp.rec('E4S-13 works again after unpause', :'ok');
-- ACL
select pg_temp.rec('E4S-14 anon/authenticated have no EXECUTE', not has_function_privilege('anon','public.kayard_activate_dealer_subscription_atomic(uuid,uuid,text,text,numeric,text,integer,jsonb,integer,text)','execute') and not has_function_privilege('authenticated','public.kayard_activate_dealer_subscription_atomic(uuid,uuid,text,text,numeric,text,integer,jsonb,integer,text)','execute'));
select pg_temp.rec('E4S-15 ledger balanced for all subscription txns', not exists (select 1 from ledger_transactions t where t.txn_type='subscription_activation' and (select sum(case side when 'D' then amount_minor else -amount_minor end) from ledger_lines where txn_id=t.id)<>0));
select * from res order by n;
