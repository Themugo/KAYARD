\set ON_ERROR_STOP off
\pset tuples_only on
create temp table res(n serial, t text, r text, d text);
create or replace function pg_temp.rec(t text, ok boolean, d text default '') returns void language sql as $$ insert into res(t,r,d) values(t, case when ok then 'PASS' else 'FAIL' end, d) $$;
create or replace function pg_temp.denied(sql text) returns text language plpgsql as $$ begin execute sql; return 'NO_ERROR'; exception when others then return sqlerrm; end $$;
create or replace function pg_temp.denied_as(r text, sql text) returns text language plpgsql as $$ begin execute 'set local role '||quote_ident(r); execute sql; execute 'reset role'; return 'NO_ERROR'; exception when others then execute 'reset role'; return sqlerrm; end $$;
-- fixtures
insert into users(id,name,email,role,status) values (gen_random_uuid(),'SA1','sa1@t.test','superadmin','approved'),(gen_random_uuid(),'SA2','sa2@t.test','superadmin','approved'),(gen_random_uuid(),'AD1','ad1@t.test','admin','approved') on conflict do nothing;
select id as sa1 from users where email='sa1@t.test' \gset
select id as sa2 from users where email='sa2@t.test' \gset
select id as ad1 from users where email='ad1@t.test' \gset
-- E1
select (kayard_fin_post('t_basic','REF-1','idem-0001','[{"account":"1000","side":"D","amount_minor":10000},{"account":"2000","side":"C","amount_minor":10000}]','PAYMENT_IN',:'sa1')->>'status')='posted' as ok \gset
select pg_temp.rec('E1-01 balanced two-line posting', :'ok');
select pg_temp.rec('E1-02 unbalanced rejected', pg_temp.denied($$select kayard_fin_post('t_unb','REF-2','idem-0002','[{"account":"1000","side":"D","amount_minor":10000},{"account":"2000","side":"C","amount_minor":9999}]','PAYMENT_IN')$$) like '%does not balance%', pg_temp.denied($$select kayard_fin_post('t_unb','REF-2','idem-0002','[{"account":"1000","side":"D","amount_minor":10000},{"account":"2000","side":"C","amount_minor":9999}]','PAYMENT_IN')$$));
select pg_temp.rec('E1-03 failed unbalanced posting left no header', (select count(*) from ledger_transactions where reference='REF-2')=0);
select pg_temp.rec('E1-04 multi-line (3 lines) posting', (kayard_fin_post('t_multi','REF-3','idem-0003','[{"account":"2000","side":"D","amount_minor":10000},{"account":"4000","side":"C","amount_minor":1000},{"account":"5100","side":"C","amount_minor":9000}]','PAYOUT_OUT',:'sa1')->>'status')='posted');
select pg_temp.rec('E1-05 duplicate idempotency key same payload -> idempotent', (kayard_fin_post('t_basic','REF-1','idem-0001','[{"account":"1000","side":"D","amount_minor":10000},{"account":"2000","side":"C","amount_minor":10000}]','PAYMENT_IN',:'sa1')->>'idempotent')::bool and (select count(*) from ledger_transactions where txn_type='t_basic')=1);
select pg_temp.rec('E1-06 same key different payload rejected', pg_temp.denied($$select kayard_fin_post('t_basic','REF-1','idem-0001','[{"account":"1000","side":"D","amount_minor":20000},{"account":"2000","side":"C","amount_minor":20000}]','PAYMENT_IN')$$) like '%IDEMPOTENCY_KEY_REUSED%');
select pg_temp.rec('E1-07 invalid account', pg_temp.denied($$select kayard_fin_post('t_x','REF-4','idem-0004','[{"account":"9999","side":"D","amount_minor":1},{"account":"2000","side":"C","amount_minor":1}]','PAYMENT_IN')$$) like '%FIN_ACCOUNT_NOT_FOUND%');
select pg_temp.rec('E1-08 currency mismatch', pg_temp.denied($$select kayard_fin_post('t_x','REF-5','idem-0005','[{"account":"1000","side":"D","amount_minor":1},{"account":"2000","side":"C","amount_minor":1}]','PAYMENT_IN',null,'service',null,null,null,null,'{}','{}',false,'USD')$$) like '%CURRENCY_UNSUPPORTED%');
select pg_temp.rec('E1-09 zero/negative amount', pg_temp.denied($$select kayard_fin_post('t_x','REF-6','idem-0006','[{"account":"1000","side":"D","amount_minor":0},{"account":"2000","side":"C","amount_minor":0}]','PAYMENT_IN')$$) like '%FIN_INVALID_AMOUNT%');
select pg_temp.rec('E1-10 fractional minor units rejected', pg_temp.denied($$select kayard_fin_post('t_x','REF-7','idem-0007','[{"account":"1000","side":"D","amount_minor":10.5},{"account":"2000","side":"C","amount_minor":10.5}]','PAYMENT_IN')$$) like '%FIN_INVALID_AMOUNT%');
select pg_temp.rec('E1-11 integer overflow (2^63) rejected', pg_temp.denied($$select kayard_fin_post('t_x','REF-8','idem-0008','[{"account":"1000","side":"D","amount_minor":9223372036854775808},{"account":"2000","side":"C","amount_minor":9223372036854775808}]','PAYMENT_IN')$$) like '%FIN_INVALID_AMOUNT%');
select pg_temp.rec('E1-12 max safe amount accepted', (kayard_fin_post('t_big','REF-9','idem-0009','[{"account":"1000","side":"D","amount_minor":9007199254740991},{"account":"2000","side":"C","amount_minor":9007199254740991}]','PAYMENT_IN',:'sa1')->>'status')='posted');
select pg_temp.rec('E1-13 string amount rejected (JSON number required)', pg_temp.denied($$select kayard_fin_post('t_x','REF-10','idem-0010','[{"account":"1000","side":"D","amount_minor":"5"},{"account":"2000","side":"C","amount_minor":"5"}]','PAYMENT_IN')$$) like '%FIN_INVALID_AMOUNT%');
select pg_temp.rec('E1-14 single line rejected', pg_temp.denied($$select kayard_fin_post('t_x','REF-11','idem-0011','[{"account":"1000","side":"D","amount_minor":5}]','PAYMENT_IN')$$) like '%FIN_INVALID_LINES%');
select pg_temp.rec('E1-15 provider reference duplicate rejected', (select (kayard_fin_post('t_prov','REF-12','idem-0012','[{"account":"1000","side":"D","amount_minor":5},{"account":"2000","side":"C","amount_minor":5}]','PAYMENT_IN',null,'provider_callback',null,null,'mpesa','PR-1')->>'status')='posted') and pg_temp.denied($$select kayard_fin_post('t_prov','REF-13','idem-0013','[{"account":"1000","side":"D","amount_minor":5},{"account":"2000","side":"C","amount_minor":5}]','PAYMENT_IN',null,'provider_callback',null,null,'mpesa','PR-1')$$) like '%PROVIDER_REFERENCE_DUPLICATE%');
select pg_temp.rec('E1-16 posted txn lines immutable (update)', pg_temp.denied($$update ledger_lines set amount_minor=1$$) like '%immutable%');
select pg_temp.rec('E1-17 lines immutable (delete)', pg_temp.denied($$delete from ledger_lines$$) like '%immutable%');
select pg_temp.rec('E1-18 transaction cannot be deleted', pg_temp.denied($$delete from ledger_transactions$$) like '%cannot be deleted%');
select pg_temp.rec('E1-19 truncate blocked', pg_temp.denied($$truncate ledger_lines$$) like '%immutable%' and pg_temp.denied($$truncate ledger_transactions cascade$$) like '%cannot be deleted%');
select pg_temp.rec('E1-20 posted txn cannot be edited', pg_temp.denied($$update ledger_transactions set reason='x' where status='posted'$$) like '%immutable%');
select pg_temp.rec('E1-21 direct insert as posted blocked', pg_temp.denied($$insert into ledger_transactions(txn_type,reference,idempotency_key,payload_hash,op_class,status) values('x','r','idemkey99','h','INTERNAL','posted')$$) like '%inserted as pending%');
select pg_temp.rec('E1-22 direct unbalanced promote to posted blocked', pg_temp.denied($q$do $b$ declare v uuid; begin insert into ledger_transactions(txn_type,reference,idempotency_key,payload_hash,op_class) values('x','r2','idemkey98','h','INTERNAL') returning id into v; insert into ledger_lines(txn_id,line_no,account_code,side,amount_minor) values(v,1,'1000','D',5),(v,2,'2000','C',4); update ledger_transactions set status='posted' where id=v; end $b$$q$) like '%does not balance%');
-- balances (derived, type-aware): 1000 asset = 10000+9007199254740991+5 ; 2000 liability credited
select pg_temp.rec('E1-23 derived balances type-aware', (select balance_minor from ledger_account_balances_v where code='1000')=10000+9007199254740991+5 and (select balance_minor from ledger_account_balances_v where code='2000') = 10000+9007199254740991+5-10000);
-- reversal
select id as t1 from ledger_transactions where reference='REF-1' \gset
select (kayard_fin_reverse(:'t1','customer error','idem-rev-01',:'sa1')->>'status')='posted' as rv \gset
select pg_temp.rec('E1-24 reversal posts opposite lines and marks original reversed', :'rv' and (select status from ledger_transactions where id=:'t1')='reversed');
select pg_temp.rec('E1-25 reversal replay idempotent', (kayard_fin_reverse(:'t1','customer error','idem-rev-01',:'sa1')->>'idempotent')::bool);
select pg_temp.rec('E1-26 second reversal with new key refused', pg_temp.denied(format($$select kayard_fin_reverse(%L,'again again','idem-rev-02',%L)$$,:'t1',:'sa1')) like '%NOT_POSTED%');
select pg_temp.rec('E1-27 reversal restores balances for that txn', (select count(*) from ledger_lines l join ledger_transactions t on t.id=l.txn_id where t.reverses_txn_id=:'t1')=2);
-- negative balance protection
select pg_temp.rec('E1-28 insufficient balance rolled back', pg_temp.denied($$select kayard_fin_post('t_neg','REF-20','idem-0020','[{"account":"2100","side":"D","amount_minor":5000},{"account":"1000","side":"C","amount_minor":0}]','INTERNAL')$$) like '%FIN_INVALID_AMOUNT%' and pg_temp.denied($$select kayard_fin_post('t_neg','REF-21','idem-0021','[{"account":"2100","side":"D","amount_minor":5000},{"account":"1200","side":"C","amount_minor":5000}]','INTERNAL',null,'service',null,null,null,null,'{}',array['1200'])$$) like '%FIN_INSUFFICIENT_BALANCE%' and (select count(*) from ledger_transactions where reference='REF-21')=0);
-- grants
select (pg_temp.denied_as('anon',$$select kayard_fin_post('a','b','cccccccc','[]','INTERNAL')$$) like '%permission denied%') as rr \gset
select pg_temp.rec('E1-29 anon cannot execute kayard_fin_post', :'rr');
select (pg_temp.denied_as('authenticated',$$select kayard_fin_post('a','b','cccccccc','[]','INTERNAL')$$) like '%permission denied%' and pg_temp.denied_as('authenticated',$$select kayard_fin_reverse(gen_random_uuid(),'xxxxx','kkkkkkkk',null)$$) like '%permission denied%') as rr \gset
select pg_temp.rec('E1-30 authenticated cannot execute kayard_fin_post/reverse', :'rr');
select (pg_temp.denied_as('authenticated',$$select * from ledger_lines$$) like '%permission denied%') as rr \gset
select pg_temp.rec('E1-31 authenticated cannot read ledger tables', :'rr');
select pg_temp.rec('E1-32 all posted txns balance (reconciliation)', not exists (select 1 from ledger_transactions t where t.status in ('posted','reversed') and (select coalesce(sum(amount_minor) filter (where side='D'),0)-coalesce(sum(amount_minor) filter (where side='C'),0) from ledger_lines where txn_id=t.id)<>0));
-- E2 pause
select pg_temp.rec('E2-01 unpaused payment posting works', (kayard_fin_post('p_ok','REF-30','idem-0030','[{"account":"1000","side":"D","amount_minor":100},{"account":"2000","side":"C","amount_minor":100}]','PAYMENT_IN',:'sa1')->>'status')='posted');
select pg_temp.rec('E2-02 admin cannot set pause', pg_temp.denied(format($$select kayard_fin_set_control('payments_paused',true,%L,'incident one')$$,:'ad1')) like '%FIN_CONTROL_FORBIDDEN%');
select pg_temp.rec('E2-03 NULL actor cannot set pause', pg_temp.denied($$select kayard_fin_set_control('payments_paused',true,null,'incident one')$$) like '%FIN_CONTROL_FORBIDDEN%');
select (kayard_fin_set_control('payments_paused',true,:'sa1','incident one')->>'new')::bool as sv \gset
select pg_temp.rec('E2-04 superadmin activates payments pause (audited)', :'sv' and (select count(*) from fin_control_events where new_value)=1);
select pg_temp.rec('E2-05 PAYMENT_IN blocked while paused', pg_temp.denied($$select kayard_fin_post('p_b','REF-31','idem-0031','[{"account":"1000","side":"D","amount_minor":100},{"account":"2000","side":"C","amount_minor":100}]','PAYMENT_IN')$$) like '%FIN_PAUSED%' and (select count(*) from ledger_transactions where reference='REF-31')=0);
select pg_temp.rec('E2-06 PAYOUT_OUT allowed when only payments paused', (kayard_fin_post('p_out','REF-32','idem-0032','[{"account":"5100","side":"D","amount_minor":50},{"account":"1000","side":"C","amount_minor":50}]','PAYOUT_OUT',:'sa1')->>'status')='posted');
select pg_temp.rec('E2-07 REFUND blocked while paused without emergency', pg_temp.denied($$select kayard_fin_post('p_ref','REF-33','idem-0033','[{"account":"2000","side":"D","amount_minor":10},{"account":"1000","side":"C","amount_minor":10}]','REFUND')$$) like '%FIN_PAUSED%');
select pg_temp.rec('E2-08 emergency flag without authorisation still blocked', pg_temp.denied(format($$select kayard_fin_post('p_ref','REF-33','idem-0033','[{"account":"2000","side":"D","amount_minor":10},{"account":"1000","side":"C","amount_minor":10}]','REFUND',%L,'admin',null,null,null,null,'{}','{}',true)$$,:'sa1')) like '%FIN_PAUSED%');
select pg_temp.rec('E2-09 emergency authorisation needs two different superadmins', pg_temp.denied(format($$select kayard_fin_emergency_authorize('REFUND',%L,%L,'customer refund incident',30)$$,:'sa1',:'sa1')) like '%FIN_EMERGENCY_FORBIDDEN%' and pg_temp.denied(format($$select kayard_fin_emergency_authorize('REFUND',%L,%L,'customer refund incident',30)$$,:'sa1',:'ad1')) like '%FIN_EMERGENCY_FORBIDDEN%');
select kayard_fin_emergency_authorize('REFUND',:'sa1',:'sa2','customer refund incident',30);
select pg_temp.rec('E2-10 emergency REFUND allowed with two-superadmin authorisation', (kayard_fin_post('p_ref','REF-33','idem-0033','[{"account":"2000","side":"D","amount_minor":10},{"account":"1000","side":"C","amount_minor":10}]','REFUND',:'sa1','admin',null,null,null,null,'{}','{}',true)->>'status')='posted');
select pg_temp.rec('E2-11 emergency authorisation does not cover PAYMENT_IN', pg_temp.denied(format($$select kayard_fin_post('p_b','REF-34','idem-0034','[{"account":"1000","side":"D","amount_minor":100},{"account":"2000","side":"C","amount_minor":100}]','PAYMENT_IN',%L,'admin',null,null,null,null,'{}','{}',true)$$,:'sa1')) like '%FIN_PAUSED%');
select pg_temp.rec('E2-12 callback record class always allowed', (select true from (select kayard_fin_assert_open('CALLBACK_RECORD')) x));
select pg_temp.rec('E2-13 deactivation needs different active superadmin', pg_temp.denied(format($$select kayard_fin_set_control('payments_paused',false,%L,'resolved issue')$$,:'sa1')) like '%APPROVAL_REQUIRED%' and pg_temp.denied(format($$select kayard_fin_set_control('payments_paused',false,%L,'resolved issue',%L)$$,:'sa1',:'sa1')) like '%APPROVAL_REQUIRED%' and pg_temp.denied(format($$select kayard_fin_set_control('payments_paused',false,%L,'resolved issue',%L)$$,:'sa1',:'ad1')) like '%APPROVAL_REQUIRED%');
select (kayard_fin_set_control('payments_paused',false,:'sa1','resolved issue',:'sa2')->>'new')::bool=false as dv \gset
select pg_temp.rec('E2-14 deactivation with approver works and is audited', :'dv' and (select count(*) from fin_control_events)=2);
select pg_temp.rec('E2-15 payment works again after unpause', (kayard_fin_post('p_ok2','REF-35','idem-0035','[{"account":"1000","side":"D","amount_minor":100},{"account":"2000","side":"C","amount_minor":100}]','PAYMENT_IN',:'sa1')->>'status')='posted');
select kayard_fin_set_control('payouts_paused',true,:'sa2','payout incident');
select pg_temp.rec('E2-16 payouts pause blocks PAYOUT_OUT, not PAYMENT_IN', pg_temp.denied($$select kayard_fin_post('p_o','REF-36','idem-0036','[{"account":"5100","side":"D","amount_minor":5},{"account":"1000","side":"C","amount_minor":5}]','PAYOUT_OUT')$$) like '%FIN_PAUSED%' and (kayard_fin_post('p_ok3','REF-37','idem-0037','[{"account":"1000","side":"D","amount_minor":5},{"account":"2000","side":"C","amount_minor":5}]','PAYMENT_IN',:'sa1')->>'status')='posted');
select pg_temp.rec('E2-17 control events immutable', pg_temp.denied($$update fin_control_events set reason='x'$$) like '%immutable%' and pg_temp.denied($$delete from fin_emergency_authorizations$$) like '%immutable%');
select pg_temp.rec('E2-18 unknown op class rejected', pg_temp.denied($$select kayard_fin_assert_open('NOPE')$$) like '%UNKNOWN_OP_CLASS%');
select (pg_temp.denied_as('authenticated',$$select kayard_fin_set_control('payments_paused',true,null,'incident')$$) like '%permission denied%' and pg_temp.denied_as('authenticated',$$select kayard_fin_assert_open('PAYMENT_IN')$$) like '%permission denied%') as rr \gset
select pg_temp.rec('E2-19 authenticated cannot call setter/guard', :'rr');
select kayard_fin_set_control('payouts_paused',false,:'sa2','ok now ok',:'sa1');
select * from res order by n;
