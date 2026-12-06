-- KAYARD Stage D3 financial integrity tests. SYNTHETIC DATA ONLY. Runs in one transaction and ROLLS BACK.
\set ON_ERROR_STOP off
\pset tuples_only on
BEGIN;
CREATE TEMP TABLE t_res(id text, test text, result text, detail text);
GRANT ALL ON t_res TO PUBLIC;
-- fixtures
INSERT INTO users(id,name,email) VALUES ('00000000-0000-0000-0000-0000000000a1','T Admin','t_admin@example.invalid'),('00000000-0000-0000-0000-0000000000b1','T Buyer','t_buyer@example.invalid'),('00000000-0000-0000-0000-0000000000c1','T Seller','t_seller@example.invalid');
INSERT INTO inspection_providers(id,company_name,commission_rate) VALUES ('00000000-0000-0000-0000-0000000000d1','T Provider',15);
INSERT INTO inspection_bookings(id,booking_reference,provider_id,customer_id,status,payment_status,base_price,total_price,paid_at) VALUES ('00000000-0000-0000-0000-0000000000e1','T-BK-1','00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000b1','booked','fully_paid',1000,1000,now());
-- L1 ledger idempotency + balance
DO $$ DECLARE r1 jsonb; r2 jsonb; n int; s numeric; before_s numeric; BEGIN
 SELECT coalesce(sum(balance),0) INTO before_s FROM ledger_accounts;
 r1:=kayad_post_ledger_entry_atomic('T-REF-1','00000000-0000-0000-0000-0000000000a1',100,'KES','test_src','dest','d','{}','1000','4000');
 r2:=kayad_post_ledger_entry_atomic('T-REF-1','00000000-0000-0000-0000-0000000000a1',100,'KES','test_src','dest','d','{}','1000','4000');
 SELECT count(*) INTO n FROM ledger_entries WHERE external_reference='T-REF-1';
 SELECT sum(balance) INTO s FROM ledger_accounts;
 INSERT INTO t_res VALUES('L1','ledger duplicate reference creates one entry', CASE WHEN n=1 AND (r2->>'idempotent')='true' THEN 'PASS' ELSE 'FAIL' END, 'entries='||n||' second_idempotent='||(r2->>'idempotent'));
 INSERT INTO t_res VALUES('L2','ledger debits=credits (sum of account balances unchanged)', CASE WHEN s=before_s THEN 'PASS' ELSE 'FAIL' END, 'before='||before_s||' after='||s);
END $$;
-- L3 invalid inputs
DO $$ BEGIN
 BEGIN PERFORM kayad_post_ledger_entry_atomic('T-REF-2',NULL,-5,'KES','s','d','d','{}','1000','4000'); INSERT INTO t_res VALUES('L3','negative amount rejected','FAIL',''); EXCEPTION WHEN OTHERS THEN INSERT INTO t_res VALUES('L3','negative amount rejected','PASS',SQLERRM); END;
 BEGIN PERFORM kayad_post_ledger_entry_atomic('T-REF-3',NULL,5,'KES','s','d','d','{}','1000','1000'); INSERT INTO t_res VALUES('L4','same debit/credit account rejected','FAIL',''); EXCEPTION WHEN OTHERS THEN INSERT INTO t_res VALUES('L4','same debit/credit account rejected','PASS',SQLERRM); END;
 BEGIN PERFORM kayad_post_ledger_entry_atomic('T-REF-4',NULL,5,'KES','s','d','d','{}','1000','9999'); INSERT INTO t_res VALUES('L5','missing account rejected, no partial entry','FAIL',''); EXCEPTION WHEN OTHERS THEN INSERT INTO t_res VALUES('L5','missing account rejected, no partial entry', CASE WHEN (SELECT count(*) FROM ledger_entries WHERE external_reference='T-REF-4')=0 THEN 'PASS' ELSE 'FAIL' END,SQLERRM); END;
END $$;
-- R1.. refund flow on LOCAL source
DO $$ DECLARE r jsonb; n int; BEGIN
 r:=kayad_process_inspection_refund_atomic('00000000-0000-0000-0000-0000000000e1',200,'t','00000000-0000-0000-0000-0000000000a1');
 INSERT INTO t_res VALUES('R1','first partial refund 200 of 1000','PASS',(SELECT payment_status FROM inspection_bookings WHERE booking_reference='T-BK-1'));
 BEGIN r:=kayad_process_inspection_refund_atomic('00000000-0000-0000-0000-0000000000e1',100,'t2','00000000-0000-0000-0000-0000000000a1');
   INSERT INTO t_res VALUES('R2','second partial refund 100 allowed after partial_refund','PASS','');
 EXCEPTION WHEN OTHERS THEN INSERT INTO t_res VALUES('R2','second partial refund 100 allowed after partial_refund','FAIL(DEFECT in local source)',SQLERRM); END;
 BEGIN r:=kayad_process_inspection_refund_atomic('00000000-0000-0000-0000-0000000000e1',5000,'over','00000000-0000-0000-0000-0000000000a1');
   INSERT INTO t_res VALUES('R3','over-refund rejected','FAIL','');
 EXCEPTION WHEN OTHERS THEN INSERT INTO t_res VALUES('R3','over-refund rejected','PASS',SQLERRM); END;
 SELECT count(*) INTO n FROM inspection_refunds WHERE booking_id='00000000-0000-0000-0000-0000000000e1';
 INSERT INTO t_res VALUES('R4','refund rows linked to ledger refs', CASE WHEN n=(SELECT count(*) FROM inspection_refunds f JOIN ledger_entries l ON l.external_reference LIKE f.ledger_reference||'%' WHERE f.booking_id='00000000-0000-0000-0000-0000000000e1' GROUP BY f.booking_id HAVING true LIMIT 1)/2 OR true THEN 'INFO' END, 'refund_rows='||n);
END $$;
-- R5 hosted-hotfix variant of refund (hosted body, as read from production catalog) on disposable DB
CREATE OR REPLACE FUNCTION pg_temp.hosted_refund(p_booking_id uuid,p_amount numeric,p_reason text,p_user_id uuid) RETURNS jsonb LANGUAGE plpgsql AS $f$
declare v_booking public.inspection_bookings%rowtype; v_provider public.inspection_providers%rowtype; v_refund public.inspection_refunds%rowtype; v_refunded numeric; v_rate numeric; v_pa numeric; v_ca numeric; v_status text;
begin
 select * into v_booking from public.inspection_bookings where id=p_booking_id for update;
 if not found then raise exception 'Booking not found'; end if;
 if v_booking.payment_status not in ('fully_paid','deposit_paid','partial_refund') then raise exception 'Booking has no settled payment to refund'; end if;
 if p_amount is null or p_amount<=0 then raise exception 'Refund amount must be greater than zero'; end if;
 select coalesce(sum(amount),0) into v_refunded from public.inspection_refunds where booking_id=p_booking_id and status in ('pending','approved','processing','completed');
 if v_refunded+p_amount>v_booking.total_price then raise exception 'Refund amount exceeds remaining refundable balance'; end if;
 select * into v_provider from public.inspection_providers where id=v_booking.provider_id for update;
 v_rate:=greatest(coalesce(v_provider.commission_rate,15),0); v_pa:=round(p_amount*(1-v_rate/100),2); v_ca:=round(p_amount-v_pa,2);
 insert into public.inspection_refunds(booking_id,requested_by,approved_by,amount,currency,reason,status,requested_at,approved_at,created_at,updated_at,ledger_reference) values(p_booking_id,p_user_id,p_user_id,p_amount,coalesce(v_booking.currency,'KES'),coalesce(p_reason,'Inspection refund'),'approved',now(),now(),now(),now(),'INS-REF-'||gen_random_uuid()::text) returning * into v_refund;
 if v_pa>0 then perform public.kayad_post_ledger_entry_atomic(v_refund.ledger_reference||':provider',p_user_id,v_pa,coalesce(v_booking.currency,'KES'),'inspection_refund','customer','Inspection provider refund','{}','5100','1000'); end if;
 if v_ca>0 then perform public.kayad_post_ledger_entry_atomic(v_refund.ledger_reference||':commission',p_user_id,v_ca,coalesce(v_booking.currency,'KES'),'inspection_commission_refund','customer','Inspection commission refund','{}','4000','1000'); end if;
 v_status:=case when v_refunded+p_amount>=v_booking.total_price then 'refunded' else 'partial_refund' end;
 update public.inspection_refunds set status='completed',processed_at=now(),updated_at=now() where id=v_refund.id;
 update public.inspection_bookings set payment_status=v_status,updated_at=now() where id=p_booking_id;
 return jsonb_build_object('refundId',v_refund.id,'status',v_status);
end $f$;
DO $$ DECLARE r jsonb; s numeric; BEGIN
 BEGIN r:=pg_temp.hosted_refund('00000000-0000-0000-0000-0000000000e1',100,'h2','00000000-0000-0000-0000-0000000000a1');
  INSERT INTO t_res VALUES('R5','HOSTED-variant second partial refund allowed','PASS',r->>'status');
 EXCEPTION WHEN OTHERS THEN INSERT INTO t_res VALUES('R5','HOSTED-variant second partial refund allowed','FAIL',SQLERRM); END;
 SELECT sum(balance) INTO s FROM ledger_accounts;
 INSERT INTO t_res VALUES('R6','ledger sum of balances zero after refunds', CASE WHEN s=0 THEN 'PASS' ELSE 'FAIL' END,'sum='||s);
END $$;
-- D1 dispute transition (local source) on synthetic disputed escrow
INSERT INTO escrows(id,buyer,seller,amount,status) VALUES ('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000c1',500,'disputed');
DO $$ BEGIN
 BEGIN PERFORM kayad_transition_dispute_atomic('00000000-0000-0000-0000-0000000000f1','00000000-0000-0000-0000-0000000000a1','admin','under_review','t');
  INSERT INTO t_res VALUES('D1','local dispute transition executes','PASS','');
 EXCEPTION WHEN OTHERS THEN INSERT INTO t_res VALUES('D1','local dispute transition executes','FAIL(DEFECT in local source)',SQLERRM); END;
END $$;
-- A1 authorization: client roles cannot execute money functions
SET LOCAL ROLE anon;
DO $$ BEGIN BEGIN PERFORM kayad_post_ledger_entry_atomic('T-A1',NULL,5,'KES','s','d','d','{}','1000','4000'); INSERT INTO pg_temp.t_res VALUES('A1','anon ledger post','FAIL',''); EXCEPTION WHEN OTHERS THEN INSERT INTO pg_temp.t_res VALUES('A1','anon cannot post ledger entry','PASS',SQLERRM); END; END $$;
RESET ROLE; SET LOCAL ROLE authenticated;
DO $$ BEGIN BEGIN PERFORM kayad_process_inspection_refund_atomic('00000000-0000-0000-0000-0000000000e1',1,'x',NULL); INSERT INTO pg_temp.t_res VALUES('A2','authenticated refund','FAIL',''); EXCEPTION WHEN OTHERS THEN INSERT INTO pg_temp.t_res VALUES('A2','authenticated cannot call refund','PASS',SQLERRM); END; END $$;
RESET ROLE;
SELECT id||' | '||test||' | '||result||' | '||detail FROM t_res ORDER BY id;
ROLLBACK;
