-- KAYARD D2 financial tests: HOSTED function bodies installed into disposable DB rehearsal_e (hosted ledger accounts 1000/4000/5000/5100 only).
-- Synthetic fixtures only. Never run against hosted.
\set ON_ERROR_STOP off
insert into escrow_accounts(account_name,bank_name,account_number,is_active,is_primary) values('SYNTHETIC ESCROW','SYNTHETIC BANK','000-SYN',true,true) on conflict do nothing;
drop table if exists d2_results; create table d2_results(id serial, scenario text, outcome text, detail text);
create or replace function d2_rec(s text,o text,d text) returns void language sql as $$ insert into d2_results(scenario,outcome,detail) values(s,o,d) $$;
create or replace function d2_mkuser(r text) returns uuid language plpgsql as $$ declare i uuid; begin insert into users(name,email,role,status) values('syn '||r,'syn_'||gen_random_uuid()||'@example.invalid',r,'approved') returning id into i; return i; end $$;
create or replace function d2_mkescrow(st text, amt numeric, with_payment boolean default true) returns uuid language plpgsql as $$
declare b uuid:=d2_mkuser('user'); s uuid:=d2_mkuser('dealer'); c uuid; p uuid; e uuid; ca uuid;
begin
 select id into ca from escrow_accounts where is_active limit 1;
 insert into cars(title,brand,model,year,price,dealer_id,status) values('syn','b','m',2020,amt,s,'available') returning id into c;
 if with_payment then insert into payments(user_id,car_id,amount,type,status) values(b,c,amt,'purchase','success') returning id into p; end if;
 insert into escrows(buyer,seller,car,payment,amount,status,"autoReleaseEligibleAt",commission,"sellerAmount",custodian_account) values(b,s,c,p,amt,st,now()-interval '1 hour',round(amt*0.05,2),amt-round(amt*0.05,2),ca) returning id into e; return e; end $$;
create or replace function d2_bal() returns text language sql as $$ select coalesce(string_agg(code||'='||balance,',' order by code),'') from ledger_accounts $$;
create or replace function d2_ledger_cnt(ref_prefix text) returns int language sql as $$ select count(*)::int from ledger_entries where external_reference like ref_prefix||'%' $$;

-- E1 verify_escrow_funding: state change, ledger posting, replay
do $$ declare e uuid; r jsonb; n0 int; ok boolean; adm uuid:=d2_mkuser('admin'); begin
 e:=d2_mkescrow('pending',1000);
 begin r:=kayad_verify_escrow_funding_atomic(e,adm,'SYNREF1'); perform d2_rec('E1a escrow funding verify (pending->funded)', case when (select status from escrows where id=e)='funded' then 'PASS' else 'FAIL' end, r::text);
 exception when others then perform d2_rec('E1a escrow funding verify (pending->funded)','FAIL',sqlerrm); end;
 perform d2_rec('E1b funding posts ledger entry', case when d2_ledger_cnt('escrow-funding:'||e)=0 then 'FAIL' else 'PASS' end, 'ledger entries for funding='||d2_ledger_cnt('escrow-funding:'||e)||' (hosted body posts none; local latest posts 1200->2000)');
 begin perform kayad_verify_escrow_funding_atomic(e,adm,'SYNREF1'); perform d2_rec('E1c replay funding verify is rejected without duplicate effect','FAIL','replay accepted'); exception when others then perform d2_rec('E1c replay funding verify is rejected without duplicate effect','PASS',sqlerrm); end;
 e:=d2_mkescrow('pending',1000);
 begin perform kayad_verify_escrow_funding_atomic(e,d2_mkuser('user'),'SYNREF2'); perform d2_rec('E1d funding verify by non-admin actor rejected', case when (select status from escrows where id=e)='funded' then 'FAIL' else 'PASS' end, 'non-admin buyer-role actor funded the escrow (no role check in body)'); exception when others then perform d2_rec('E1d funding verify by non-admin actor rejected','PASS',sqlerrm); end;
end $$;

-- E1 continued: hosted escrows has no updated_at column (verified read-only). Scratch-only workaround to test the rest of the body's behaviour.
alter table escrows add column if not exists updated_at timestamptz;
do $$ declare e uuid; adm uuid:=d2_mkuser('admin'); r jsonb; begin
 e:=d2_mkescrow('pending',1000);
 begin r:=kayad_verify_escrow_funding_atomic(e,adm,'SYNREF9'); perform d2_rec('E1e funding verify with updated_at column added (scratch workaround only)', case when (select status from escrows where id=e)='funded' then 'PASS' else 'FAIL' end, r::text); exception when others then perform d2_rec('E1e funding verify with updated_at column added (scratch workaround only)','FAIL',sqlerrm); end;
 perform d2_rec('E1f funding verify (workaround) posts ledger entry', case when d2_ledger_cnt('escrow-funding:'||e)>0 then 'PASS' else 'FAIL' end, 'ledger entries='||d2_ledger_cnt('escrow-funding:'||e)||'; hosted ledger has no account 1200/2000 to receive one');
 begin perform kayad_verify_escrow_funding_atomic(e,adm,'SYNREF9'); perform d2_rec('E1g replay after funded rejected','FAIL','accepted'); exception when others then perform d2_rec('E1g replay after funded rejected','PASS',sqlerrm); end;
 e:=d2_mkescrow('pending',1000);
 begin perform kayad_verify_escrow_funding_atomic(e,d2_mkuser('user'),'SYNREF10'); perform d2_rec('E1h funding verify by non-admin actor rejected', case when (select status from escrows where id=e)='funded' then 'FAIL' else 'PASS' end, 'buyer-role actor funded escrow: no role check in body'); exception when others then perform d2_rec('E1h funding verify by non-admin actor rejected','PASS',sqlerrm); end;
 e:=d2_mkescrow('pending',1000);
 begin perform kayad_verify_escrow_funding_atomic(e,adm,'SYNREF9'); perform d2_rec('E1i duplicate funding reference across escrows rejected', 'FAIL','same reference accepted on second escrow'); exception when others then perform d2_rec('E1i duplicate funding reference across escrows rejected','PASS',sqlerrm); end;
end $$;

-- E2 transition_escrow release / duplicate / commission / ledger
do $$ declare e uuid; r jsonb; r2 jsonb; c numeric; begin
 e:=d2_mkescrow('funded',1010);
 r:=kayad_transition_escrow_atomic(e,'released',null,'system','K-REL-1','auto');
 perform d2_rec('E2a escrow release (system, window open)', case when r->>'status'='released' then 'PASS' else 'FAIL' end, r::text);
 perform d2_rec('E2b release posts ledger entries', case when d2_ledger_cnt('escrow-release:'||e)+d2_ledger_cnt('escrow-commission:'||e)>0 then 'PASS' else 'FAIL' end, 'ledger entries='||(d2_ledger_cnt('escrow-release:'||e)+d2_ledger_cnt('escrow-commission:'||e))||' (hosted body posts none)');
 perform d2_rec('E2c commission rounding (1010 @5%)', case when (select commission from escrows where id=e)=51 then 'FAIL' else 'PASS' end, 'commission='||(select commission from escrows where id=e)||' (rounded to whole currency unit; 2dp elsewhere)');
 r2:=kayad_transition_escrow_atomic(e,'released',null,'system','K-REL-1','auto');
 perform d2_rec('E2d duplicate release same key is idempotent', case when r2->>'idempotent'='true' then 'PASS' else 'FAIL' end, r2::text);
 begin perform kayad_transition_escrow_atomic(e,'released',null,'system','K-REL-2','auto'); perform d2_rec('E2e second release different key rejected','FAIL','accepted'); exception when others then perform d2_rec('E2e second release different key rejected','PASS',sqlerrm); end;
 e:=d2_mkescrow('funded',500); update escrows set "autoReleaseEligibleAt"=now()+interval '2 days' where id=e;
 begin perform kayad_transition_escrow_atomic(e,'released',null,'system','K-REL-3','x'); perform d2_rec('E2f early auto-release rejected','FAIL','accepted'); exception when others then perform d2_rec('E2f early auto-release rejected','PASS',sqlerrm); end;
 e:=d2_mkescrow('funded',500);
 begin perform kayad_transition_escrow_atomic(e,'released',(select buyer from escrows where id=e),'buyer','K-REL-4','x'); perform d2_rec('E2g buyer cannot release funds','FAIL','accepted'); exception when others then perform d2_rec('E2g buyer cannot release funds','PASS',sqlerrm); end;
 e:=d2_mkescrow('funded',500);
 begin perform kayad_transition_escrow_atomic(e,'vehicle_confirmed',d2_mkuser('user'),'buyer','K-VC','x'); perform d2_rec('E2h buyer role with wrong identity rejected','FAIL','accepted'); exception when others then perform d2_rec('E2h buyer role with wrong identity rejected','PASS',sqlerrm); end;
 e:=d2_mkescrow('disputed',700);
 perform kayad_transition_escrow_atomic(e,'refunded',d2_mkuser('admin'),'admin','K-RF-1','refund');
 perform d2_rec('E2i refund transition creates exactly one pending refund', case when (select count(*) from refunds where escrow_id=e)=1 then 'PASS' else 'FAIL' end, 'refund rows='||(select count(*) from refunds where escrow_id=e));
 perform d2_rec('E2j refund transition posts ledger entry', case when d2_ledger_cnt('escrow-refund:'||e)>0 then 'PASS' else 'FAIL' end, 'ledger entries='||d2_ledger_cnt('escrow-refund:'||e)||' (hosted body posts none)');
end $$;

-- E3 dispute resolution
do $$ declare e uuid; r jsonb; adm uuid:=d2_mkuser('admin'); bal0 text; begin
 e:=d2_mkescrow('disputed',1000);
 begin perform kayad_resolve_dispute_atomic(e,d2_mkuser('user'),'full_refund',null,null,null,'x','D-1'); perform d2_rec('E3a non-officer cannot resolve dispute','FAIL','accepted'); exception when others then perform d2_rec('E3a non-officer cannot resolve dispute','PASS',sqlerrm); end;
 r:=kayad_resolve_dispute_atomic(e,adm,'full_refund',null,null,null,'syn','D-2');
 perform d2_rec('E3b full refund resolves, one refund row, one ledger posting', case when r->>'status'='refunded' and (select count(*) from refunds where escrow_id=e)=1 and d2_ledger_cnt('dispute-refund:'||e)=1 then 'PASS' else 'FAIL' end, r::text);
 r:=kayad_resolve_dispute_atomic(e,adm,'full_refund',null,null,null,'syn','D-2');
 perform d2_rec('E3c duplicate resolve same key idempotent, no duplicate posting', case when r->>'idempotent'='true' and d2_ledger_cnt('dispute-refund:'||e)=1 and (select count(*) from refunds where escrow_id=e)=1 then 'PASS' else 'FAIL' end, r::text);
 begin perform kayad_resolve_dispute_atomic(e,adm,'full_refund',null,null,null,'syn','D-3'); perform d2_rec('E3d duplicate resolve different key rejected','FAIL','accepted'); exception when others then perform d2_rec('E3d duplicate resolve different key rejected','PASS',sqlerrm); end;
 e:=d2_mkescrow('disputed',1000);
 r:=kayad_resolve_dispute_atomic(e,adm,'release_funds',null,null,null,'syn','D-4');
 perform d2_rec('E3e release_funds posts seller+commission, balanced split', case when (r->>'sellerAmount')::numeric+(r->>'platformFee')::numeric=1000 and d2_ledger_cnt('dispute-release-seller:'||e)=1 and d2_ledger_cnt('dispute-commission:'||e)=1 then 'PASS' else 'FAIL' end, r::text);
 e:=d2_mkescrow('disputed',1000);
 r:=kayad_resolve_dispute_atomic(e,adm,'partial_refund',300,null,null,'syn','D-5');
 perform d2_rec('E3f partial refund: buyer 300 / seller 700 posted; no refund row created', case when (r->>'buyerAmount')::numeric=300 and (r->>'sellerAmount')::numeric=700 and (select count(*) from refunds where escrow_id=e)=0 then 'FAIL' else 'PASS' end, r::text||' refunds rows='||(select count(*) from refunds where escrow_id=e)||' (partial refund ledger posting but no refunds row to pay buyer)');
 e:=d2_mkescrow('disputed',1000);
 begin perform kayad_resolve_dispute_atomic(e,adm,'split_settlement',null,600,300,'syn','D-6'); perform d2_rec('E3g split settlement 600/300/100 balances', case when d2_ledger_cnt('dispute-commission:'||e)=1 then 'PASS' else 'FAIL' end,'ok'); exception when others then perform d2_rec('E3g split settlement 600/300/100 balances','FAIL',sqlerrm); end;
 e:=d2_mkescrow('disputed',1000);
 begin perform kayad_resolve_dispute_atomic(e,adm,'split_settlement',null,600,500,'syn','D-7'); perform d2_rec('E3h unbalanced split rejected','FAIL','accepted'); exception when others then perform d2_rec('E3h unbalanced split rejected','PASS',sqlerrm); end;
 -- forced mid-function failure: remove account 4000 inside subtransaction, release_funds must roll back entirely
 e:=d2_mkescrow('disputed',1000);
 begin
  delete from ledger_accounts where code='4000';
  perform kayad_resolve_dispute_atomic(e,adm,'release_funds',null,null,null,'syn','D-8');
  perform d2_rec('E3i forced failure (missing account 4000) leaves no partial commit','FAIL','accepted'); insert into ledger_accounts(code,name,type) values('4000','Platform Commission Revenue','revenue');
 exception when others then
  perform d2_rec('E3i forced failure (missing account 4000) leaves no partial commit', case when (select status from escrows where id=e)='disputed' and d2_ledger_cnt('dispute-release-seller:'||e)=0 then 'PASS' else 'FAIL' end, sqlerrm);
 end;
end $$;
select d2_rec('E3j accounts restored after forced failure test', case when (select count(*) from ledger_accounts)=4 then 'PASS' else 'FAIL' end, (select string_agg(code,',') from ledger_accounts));

-- E4 payouts
do $$ declare e uuid; p uuid; r jsonb; d uuid:=d2_mkuser('dealer'); n0 int; begin
 e:=d2_mkescrow('released',1000);
 insert into dealer_payouts(dealer,escrow,amount,net_amount) values(d,e,950,950) returning id into p;
 begin perform kayad_mark_dealer_payout_atomic(p,'paid',null,'TX1',null); perform d2_rec('E4a pending->paid directly (skip processing)','FAIL','accepted'); exception when others then perform d2_rec('E4a pending->paid directly (skip processing)','PASS',sqlerrm); end;
 perform kayad_mark_dealer_payout_atomic(p,'processing','CONV1',null,null);
 r:=kayad_mark_dealer_payout_atomic(p,'paid','CONV1','TX1',null);
 perform d2_rec('E4b payout paid posts exactly one ledger entry', case when d2_ledger_cnt('dealer-payout:'||p)=1 then 'PASS' else 'FAIL' end, r::text);
 r:=kayad_mark_dealer_payout_atomic(p,'paid','CONV1','TX1',null);
 perform d2_rec('E4c duplicate paid callback no duplicate posting', case when d2_ledger_cnt('dealer-payout:'||p)=1 then 'PASS' else 'FAIL' end, r::text);
 begin perform kayad_mark_dealer_payout_atomic(p,'failed',null,null,'late failure'); perform d2_rec('E4d late failed callback after paid rejected','FAIL','accepted'); exception when others then perform d2_rec('E4d late failed callback after paid rejected','PASS',sqlerrm); end;
 e:=d2_mkescrow('released',1000); insert into dealer_payouts(dealer,escrow,amount,net_amount) values(d,e,500,500) returning id into p;
 perform kayad_mark_dealer_payout_atomic(p,'processing',null,null,null); perform kayad_mark_dealer_payout_atomic(p,'failed',null,null,'x');
 perform d2_rec('E4e failed payout posts no ledger entry', case when d2_ledger_cnt('dealer-payout:'||p)=0 then 'PASS' else 'FAIL' end, '');
 begin perform kayad_mark_dealer_payout_atomic(p,'paid',null,'TX2',null); perform d2_rec('E4f failed->paid retry without processing rejected','FAIL','accepted'); exception when others then perform d2_rec('E4f failed->paid retry without processing rejected','PASS',sqlerrm); end;
 perform d2_rec('E4g payout state change requires authorization in body', 'FAIL', 'mark_dealer_payout_atomic has no actor parameter or role check; protection relies solely on EXECUTE grants');
end $$;

-- E5 ledger reconciliation
select d2_rec('E5a ledger balanced (type-aware accounting equation)', case when (select coalesce(sum(case when type in ('asset','expense') then balance else -balance end),0) from ledger_accounts)=0 then 'PASS' else 'FAIL' end, d2_bal()||' (type-aware: assets+expenses = liabilities+equity+revenue)');
select d2_rec('E5b no duplicate postings per external_reference+source', case when (select count(*) from (select external_reference,source from ledger_entries group by 1,2 having count(*)>1) x)=0 then 'PASS' else 'FAIL' end, 'entries='||(select count(*) from ledger_entries));
select d2_rec('E5c ledger entries append-only (UPDATE rejected)', 'NOT RUN', 'trigger absent in disposable ≤0922 clone; checked on hosted by catalogue only');
select scenario, outcome, left(detail,160) from d2_results order by id;
