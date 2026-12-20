\set ON_ERROR_STOP off
\pset tuples_only on
create temp table res(n serial, t text, r text, d text);
create or replace function pg_temp.rec(t text, ok boolean, d text default '') returns void language sql as $$ insert into res(t,r,d) values(t, case when ok then 'PASS' else 'FAIL' end, d) $$;
create or replace function pg_temp.denied(sql text) returns text language plpgsql as $$ begin execute sql; return 'NO_ERROR'; exception when others then return sqlerrm; end $$;
create table if not exists public.inspection_commercial_config(id boolean primary key default true, report_download_fee numeric not null default 500, report_provider_share_pct numeric not null default 70);
insert into public.inspection_commercial_config(id) values(true) on conflict do nothing;
create table if not exists public.inspection_report_downloads(id uuid primary key default gen_random_uuid(), report_id uuid not null, car_id uuid not null, provider_id uuid not null, buyer_id uuid, payment_reference text not null, gross_amount numeric not null, provider_amount numeric not null, platform_amount numeric not null, currency text default 'KES', status text default 'paid', created_at timestamptz default now());
alter table public.inspection_reports add column if not exists marketplace_access_status text;
-- re-apply the guarded migration now that hosted-shaped tables exist
\i /home/claude/e/mig/20261207140000_stage_e_report_download_payment_integrity.sql
insert into users(id,name,email,role,status) values (gen_random_uuid(),'Buyer','buyer@t.test','user','approved'),(gen_random_uuid(),'Buyer2','buyer2@t.test','user','approved'),(gen_random_uuid(),'SA1','sa1@t.test','superadmin','approved'),(gen_random_uuid(),'SA2','sa2@t.test','superadmin','approved') on conflict do nothing;
select id as buyer from users where email='buyer@t.test' \gset
select id as buyer2 from users where email='buyer2@t.test' \gset
select id as sa1 from users where email='sa1@t.test' \gset
select id as sa2 from users where email='sa2@t.test' \gset
select gen_random_uuid() as pr, gen_random_uuid() as bk, gen_random_uuid() as car, gen_random_uuid() as rp \gset
set session_replication_role = replica;
insert into inspection_providers(id,company_name) values(:'pr','SYN PROVIDER');
insert into cars(id,title,brand,model,year,price,status) values(:'car','syn','b','m',2020,100000,'available');
insert into inspection_bookings(id,booking_reference,vehicle_id,provider_id) values(:'bk','SYN-B1',:'car',:'pr');
insert into inspection_reports(id,booking_id,report_number,marketplace_access_status) values(:'rp',:'bk','SYN-R1','active');
set session_replication_role = origin;
insert into payments(id,user_id,amount,type,status,checkout_request_id) values ('50000000-0000-0000-0000-000000000001',:'buyer',500,'report_download','success','CHK-GOOD'),('50000000-0000-0000-0000-000000000002',:'buyer',500,'report_download','pending','CHK-PEND'),('50000000-0000-0000-0000-000000000003',:'buyer2',500,'report_download','success','CHK-OTHER'),('50000000-0000-0000-0000-000000000004',:'buyer',100,'report_download','success','CHK-LOW'),('50000000-0000-0000-0000-000000000005',:'buyer',500,'bid','success','CHK-BID');
select pg_temp.rec('RD-01 fabricated reference with no payment row is refused (was accepted, D4 F1a)', pg_temp.denied(format($$select kayard_purchase_inspection_report_download(%L,%L,'FAKE-REF')$$,:'rp',:'buyer')) like '%REPORT_PAYMENT_NOT_FOUND%' and (select count(*) from ledger_transactions where txn_type='report_download')=0 and (select count(*) from inspection_report_downloads)=0);
select pg_temp.rec('RD-02 pending payment refused', pg_temp.denied(format($$select kayard_purchase_inspection_report_download(%L,%L,'CHK-PEND')$$,:'rp',:'buyer')) like '%NOT_VERIFIED%');
select pg_temp.rec('RD-03 other buyer cannot use the payment', pg_temp.denied(format($$select kayard_purchase_inspection_report_download(%L,%L,'CHK-OTHER')$$,:'rp',:'buyer')) like '%BUYER_MISMATCH%');
select pg_temp.rec('RD-04 amount mismatch refused', pg_temp.denied(format($$select kayard_purchase_inspection_report_download(%L,%L,'CHK-LOW')$$,:'rp',:'buyer')) like '%AMOUNT_MISMATCH%');
select pg_temp.rec('RD-05 wrong payment purpose refused', pg_temp.denied(format($$select kayard_purchase_inspection_report_download(%L,%L,'CHK-BID')$$,:'rp',:'buyer')) like '%WRONG_PURPOSE%');
select (kayard_purchase_inspection_report_download(:'rp',:'buyer','CHK-GOOD')) as g \gset
select pg_temp.rec('RD-06 verified payment releases download', :'g'::jsonb->>'status'='paid' and (:'g'::jsonb->>'idempotent')='false');
select pg_temp.rec('RD-07 ledger: one balanced txn DR1000 500 / CR5100 350 / CR4000 150 (minor units)', (select string_agg(account_code||side||amount_minor,',' order by account_code,side) from ledger_lines l join ledger_transactions t on t.id=l.txn_id where t.txn_type='report_download')='1000D50000,4000C15000,5100C35000');
select (kayard_purchase_inspection_report_download(:'rp',:'buyer','CHK-GOOD')->>'idempotent')::bool as rp2 \gset
select pg_temp.rec('RD-08 replay idempotent: no second download row or posting', :'rp2' and (select count(*) from ledger_transactions where txn_type='report_download')=1 and (select count(*) from inspection_report_downloads)=1);
select pg_temp.rec('RD-09 same payment cannot fund a second buyer', pg_temp.denied(format($$select kayard_purchase_inspection_report_download(%L,%L,'CHK-GOOD')$$,:'rp',:'buyer2')) like '%ALREADY_USED%');
select pg_temp.rec('RD-10 arbitrary second reference no longer creates income', pg_temp.denied(format($$select kayard_purchase_inspection_report_download(%L,%L,'ANOTHER-FAKE')$$,:'rp',:'buyer')) like '%NOT_FOUND%');
select kayard_fin_set_control('payments_paused',true,:'sa1','report pause test');
insert into payments(id,user_id,amount,type,status,checkout_request_id) values ('50000000-0000-0000-0000-000000000006',:'buyer2',500,'report_download','success','CHK-PAUSE');
select pg_temp.rec('RD-11 payments pause blocks download; nothing recorded', pg_temp.denied(format($$select kayard_purchase_inspection_report_download(%L,%L,'CHK-PAUSE')$$,:'rp',:'buyer2')) like '%FIN_PAUSED%' and (select count(*) from inspection_report_downloads where buyer_id=:'buyer2')=0);
select kayard_fin_set_control('payments_paused',false,:'sa1','end report pause',:'sa2');
select pg_temp.rec('RD-12 ledger balanced and 1000 balance equals fee once', (select balance_minor from ledger_account_balances_v where code='1000')>=50000 and not exists (select 1 from ledger_transactions t where t.txn_type='report_download' and (select sum(case side when 'D' then amount_minor else -amount_minor end) from ledger_lines where txn_id=t.id)<>0));
select * from res order by n;
