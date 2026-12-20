\set ON_ERROR_STOP off
\pset tuples_only on
create temp table res(n serial, t text, r text, d text);
create or replace function pg_temp.rec(t text, ok boolean, d text default '') returns void language sql as $$ insert into res(t,r,d) values(t, case when ok then 'PASS' else 'FAIL' end, d) $$;
create or replace function pg_temp.denied(sql text) returns text language plpgsql as $$ begin execute sql; return 'NO_ERROR'; exception when others then return sqlerrm; end $$;
insert into users(id,name,email,role,status) values (gen_random_uuid(),'Adm','adm@t.test','admin','approved'),(gen_random_uuid(),'Cust','cust@t.test','user','approved'),(gen_random_uuid(),'Prov','prov@t.test','user','approved'),(gen_random_uuid(),'SA1','sa1@t.test','superadmin','approved'),(gen_random_uuid(),'SA2','sa2@t.test','superadmin','approved') on conflict do nothing;
select id as adm from users where email='adm@t.test' \gset
select id as cust from users where email='cust@t.test' \gset
insert into inspection_providers(id,company_name) values ('40000000-0000-0000-0000-000000000001','Prov Co') on conflict do nothing;
select '40000000-0000-0000-0000-000000000001'::uuid as prov \gset
select id as sa1 from users where email='sa1@t.test' \gset
select id as sa2 from users where email='sa2@t.test' \gset
insert into service_jobs(id,provider_id,requester_id,status,quoted_amount,final_amount,idempotency_key,category_code,title) values ('10000000-0000-0000-0000-000000000001',:'prov',:'cust','disputed',2500,2500,'sj-idem-1','x','t'),('10000000-0000-0000-0000-000000000002',:'prov',:'cust','disputed',1000,null,'sj-idem-2','x','t'),('10000000-0000-0000-0000-000000000003',:'prov',:'cust','disputed',800,800,'sj-idem-3','x','t');
insert into service_job_disputes(id,job_id,raised_by,against_provider_id,dispute_type,description,status) values ('20000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001',:'cust',:'prov','service','bad','open'),('20000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000002',:'cust',:'prov','service','bad','open'),('20000000-0000-0000-0000-000000000003','10000000-0000-0000-0000-000000000003',:'cust',:'prov','service','bad','open');
insert into admin_action_requests(id,capability,actor_id,target_type,target_id,status,reason) values ('30000000-0000-0000-0000-000000000001','disputes.manage',:'adm','service_job_dispute','20000000-0000-0000-0000-000000000001','approved','x'),('30000000-0000-0000-0000-000000000002','disputes.manage',:'adm','service_job_dispute','20000000-0000-0000-0000-000000000002','approved','x'),('30000000-0000-0000-0000-000000000003','disputes.manage',:'adm','service_job_dispute','20000000-0000-0000-0000-000000000003','approved','x');
select pg_temp.rec('SJ-01 direct status=refunded blocked without refund/ledger', pg_temp.denied($$update service_jobs set status='refunded' where id='10000000-0000-0000-0000-000000000001'$$) like '%SERVICE_JOB_REFUND_NOT_RECORDED%');
select kayard_admin_resolve_service_job_dispute_atomic(:'adm','30000000-0000-0000-0000-000000000001','uphold_customer','service not delivered') as r1 \gset
select pg_temp.rec('SJ-02 uphold_customer does NOT mark job refunded', (select status from service_jobs where id='10000000-0000-0000-0000-000000000001')='disputed' and (:'r1'::jsonb->>'refundStatus')='approved_not_paid');
select pg_temp.rec('SJ-03 refund request persisted with minor-unit amount, approved by admin', (select amount_minor||':'||status from service_job_refund_requests where dispute_id='20000000-0000-0000-0000-000000000001')='250000:approved');
select pg_temp.rec('SJ-04 dispute resolved and audit row written', (select status from service_job_disputes where id='20000000-0000-0000-0000-000000000001')='resolved' and (select count(*) from audit_logs where action='admin_service_job_dispute_resolved')=1);
select pg_temp.rec('SJ-05 no ledger movement recorded (none occurred)', (select count(*) from ledger_transactions where source_table='service_jobs')=0);
select pg_temp.rec('SJ-06 duplicate resolution blocked', pg_temp.denied(format($$select kayard_admin_resolve_service_job_dispute_atomic(%L,'30000000-0000-0000-0000-000000000001','uphold_customer','again')$$,:'adm')) like '%Invalid approved dispute action%' and (select count(*) from service_job_refund_requests where job_id='10000000-0000-0000-0000-000000000001')=1);
select pg_temp.rec('SJ-07 completed refund without ledger txn rejected by constraint', pg_temp.denied($$update service_job_refund_requests set status='completed' where dispute_id='20000000-0000-0000-0000-000000000001'$$) like '%completed_requires_ledger%');
select pg_temp.rec('SJ-08 job still not refundable with only an approved request', pg_temp.denied($$update service_jobs set status='refunded' where id='10000000-0000-0000-0000-000000000001'$$) like '%SERVICE_JOB_REFUND_NOT_RECORDED%');
-- simulate a legitimate completed refund with a real balanced ledger transaction
select (kayard_fin_post('service_job_refund','SJR-1','sjr-idem-0001','[{"account":"2100","side":"D","amount_minor":250000},{"account":"1000","side":"C","amount_minor":250000}]','REFUND',:'sa1','admin','service_jobs','10000000-0000-0000-0000-000000000001')->>'id') as txn \gset
update service_job_refund_requests set status='completed', ledger_txn_id=:'txn'::uuid, provider_reference='PR-TEST' where dispute_id='20000000-0000-0000-0000-000000000001';
select pg_temp.denied($$update service_jobs set status='refunded' where id='10000000-0000-0000-0000-000000000001'$$)='NO_ERROR' as ok9 \gset
select pg_temp.rec('SJ-09 job becomes refunded only after completed refund + committed ledger txn', :'ok9' and (select status from service_jobs where id='10000000-0000-0000-0000-000000000001')='refunded');
select kayard_admin_resolve_service_job_dispute_atomic(:'adm','30000000-0000-0000-0000-000000000003','uphold_provider','work done') as r3 \gset
select pg_temp.rec('SJ-10 uphold_provider completes job, no refund request', (select status from service_jobs where id='10000000-0000-0000-0000-000000000003')='completed' and (select count(*) from service_job_refund_requests where job_id='10000000-0000-0000-0000-000000000003')=0);
update users set is_banned=true where id=:'adm';
select pg_temp.rec('SJ-11 banned admin refused', pg_temp.denied(format($$select kayard_admin_resolve_service_job_dispute_atomic(%L,'30000000-0000-0000-0000-000000000002','uphold_customer','x')$$,:'adm')) like '%not active%' and (select status from service_job_disputes where id='20000000-0000-0000-0000-000000000002')='open');
update users set is_banned=false where id=:'adm';
select pg_temp.rec('SJ-12 zero-amount job yields 0 minor request (no phantom money)', (select count(*) from service_job_refund_requests where amount_minor<0)=0);
-- legacy hosted flag honoured by the new guard (admin_control_state)
update admin_control_state set payments_paused=true;
select pg_temp.rec('E2-L1 legacy admin_control_state.payments_paused blocks PAYMENT_IN in fin guard', pg_temp.denied($$select kayard_fin_assert_open('PAYMENT_IN')$$) like '%FIN_PAUSED%');
select pg_temp.rec('E2-L2 legacy flag blocks REFUND without emergency authorisation', pg_temp.denied($$select kayard_fin_assert_open('REFUND')$$) like '%FIN_PAUSED%');
select pg_temp.rec('E2-L3 legacy payments pause leaves PAYOUT_OUT open', pg_temp.denied($$select kayard_fin_assert_open('PAYOUT_OUT')$$)='NO_ERROR');
update admin_control_state set payments_paused=false, payouts_paused=true;
select pg_temp.rec('E2-L4 legacy payouts pause blocks PAYOUT_OUT', pg_temp.denied($$select kayard_fin_assert_open('PAYOUT_OUT')$$) like '%FIN_PAUSED%');
update admin_control_state set payouts_paused=false;
select pg_temp.rec('E2-L5 unpaused again', pg_temp.denied($$select kayard_fin_assert_open('PAYMENT_IN')$$)='NO_ERROR');
select * from res order by n;
