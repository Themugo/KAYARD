-- Rollback of 20261220115000_inspection_provider_fee_terms.sql
-- Restores the previous payment and settlement functions (commission from providers.commission_rate) and drops the fee-terms objects.
-- Fee terms history is destroyed by this rollback; commission transactions already written keep their amounts.
-- NOTE: written in the pre-rename (kayad_) spelling like the migration. If the identifier-rename migrations have already been applied,
-- run it through:  sed 's/kayad_/kayard_/g'
CREATE OR REPLACE FUNCTION public.kayad_process_inspection_payment_atomic(p_booking_id uuid, p_payment_method text, p_payment_reference text, p_user_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare b public.inspection_bookings%rowtype; p public.inspection_providers%rowtype; e public.inspection_transactions%rowtype;
gross numeric; rate numeric; commission numeric; provider_amount numeric;
begin
 if nullif(trim(coalesce(p_payment_reference,'')),'') is null then raise exception 'Payment reference is required'; end if;
 select * into b from public.inspection_bookings where id=p_booking_id for update;
 if not found then raise exception 'Booking not found'; end if;
 if b.payment_status='fully_paid' then
   if b.payment_reference=p_payment_reference then return jsonb_build_object('bookingId',b.id,'paymentStatus','fully_paid','idempotent',true); end if;
   raise exception 'Booking already paid with a different payment reference';
 end if;
 select * into e from public.inspection_transactions where transaction_type='inspection_payment' and reference=p_payment_reference limit 1 for update;
 if found then raise exception 'Payment reference already belongs to another transaction'; end if;
 select * into p from public.inspection_providers where id=b.provider_id for update;
 if not found or p.verification_status<>'verified' or p.lifecycle_stage not in ('VERIFIED','ACTIVE') then raise exception 'Inspection provider is not verified/active'; end if;
 gross:=greatest(round(coalesce(b.total_price,0)::numeric,2),2500);
 rate:=greatest(coalesce(p.commission_rate,0),0);
 commission:=round(gross*rate/100,2);
 provider_amount:=round(gross-commission,2);
 if p.settlement_mode='platform_collect' then
   perform public.kayad_post_ledger_entry_atomic(p_payment_reference||':provider',p_user_id,provider_amount,coalesce(b.currency,'KES'),'inspection_payment','inspection_provider','Inspection provider payable',jsonb_build_object('booking_id',b.id,'event','inspection_payment_provider'),'1000','5100');
   if commission>0 then perform public.kayad_post_ledger_entry_atomic(p_payment_reference||':commission',p_user_id,commission,coalesce(b.currency,'KES'),'inspection_commission','platform','Inspection commission',jsonb_build_object('booking_id',b.id,'event','inspection_commission'),'1000','4000'); end if;
 else
   insert into public.financial_workflow_events(workflow,aggregate_id,event_key,event_type,amount,currency,ledger_reference,metadata,created_at)
   values('inspection',b.id,p_payment_reference||':direct_provider','inspection_direct_provider_payment',gross,coalesce(b.currency,'KES'),p_payment_reference,
          jsonb_build_object('providerId',p.id,'grossAmount',gross,'commissionAmount',commission,'providerAmount',provider_amount,'settlementMode',p.settlement_mode),now());
 end if;
 update public.inspection_bookings set payment_status='fully_paid',payment_method=p_payment_method,payment_reference=p_payment_reference,paid_at=now(),total_price=gross,updated_at=now() where id=b.id;
 insert into public.inspection_transactions(provider_id,booking_id,transaction_type,amount,currency,status,description,reference,created_at)
 values(p.id,b.id,'inspection_payment',gross,coalesce(b.currency,'KES'),'completed',case when p.settlement_mode='direct_provider' then 'Direct provider inspection payment recorded' else 'Inspection payment' end,p_payment_reference,now());
 insert into public.inspection_transactions(provider_id,booking_id,transaction_type,amount,currency,status,description,reference,created_at)
 values(p.id,b.id,'commission',-commission,coalesce(b.currency,'KES'),'completed','KAYAD inspection commission','COMM-'||b.booking_reference,now());
 return jsonb_build_object('bookingId',b.id,'grossAmount',gross,'commissionAmount',commission,'netAmount',provider_amount,'paymentStatus','fully_paid','settlementMode',p.settlement_mode,'idempotent',false);
end; $function$;

CREATE OR REPLACE FUNCTION public.kayad_generate_inspection_settlement_atomic(p_provider_id uuid, p_period_start date, p_period_end date, p_user_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_provider public.inspection_providers%ROWTYPE; v_existing public.inspection_settlements%ROWTYPE; v_id UUID; v_ref TEXT; v_rate NUMERIC; v_gross NUMERIC; v_commission NUMERIC; v_net NUMERIC; v_count INTEGER; v_ids UUID[]; v_breakdown JSONB;
BEGIN
 IF p_provider_id IS NULL OR p_period_start IS NULL OR p_period_end IS NULL THEN RAISE EXCEPTION 'Provider and settlement period are required'; END IF;
 IF p_period_end<p_period_start THEN RAISE EXCEPTION 'Invalid settlement period'; END IF;
 SELECT * INTO v_provider FROM public.inspection_providers WHERE id=p_provider_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Provider not found'; END IF;
 SELECT * INTO v_existing FROM public.inspection_settlements WHERE provider_id=p_provider_id AND period_start=p_period_start AND period_end=p_period_end AND status IN ('pending','processing','paid') LIMIT 1 FOR UPDATE;
 IF FOUND THEN RETURN jsonb_build_object('settlement',to_jsonb(v_existing),'idempotent',true); END IF;
 SELECT COALESCE(SUM(b.total_price),0),COUNT(*)::INTEGER,ARRAY_AGG(b.id ORDER BY b.paid_at),jsonb_agg(jsonb_build_object('bookingId',b.id,'reference',b.booking_reference,'amount',ROUND(b.total_price::NUMERIC,2),'paidAt',b.paid_at) ORDER BY b.paid_at)
 INTO v_gross,v_count,v_ids,v_breakdown
 FROM public.inspection_bookings b
 WHERE b.provider_id=p_provider_id AND b.status='closed' AND b.payment_status='fully_paid' AND b.paid_at>=p_period_start::TIMESTAMPTZ AND b.paid_at<(p_period_end+1)::TIMESTAMPTZ
 AND EXISTS(SELECT 1 FROM public.inspection_reports r WHERE r.booking_id=b.id)
 AND NOT EXISTS(SELECT 1 FROM public.inspection_transactions t WHERE t.booking_id=b.id AND t.transaction_type='inspection_payment' AND t.settlement_id IS NOT NULL);
 IF v_count=0 THEN RAISE EXCEPTION 'No eligible closed paid inspections in this period'; END IF;
 v_rate:=COALESCE(v_provider.commission_rate,15); v_commission:=ROUND(v_gross*v_rate/100,2); v_net:=ROUND(v_gross-v_commission,2);
 v_ref:='KAYAD-SET-'||to_char(p_period_start,'YYYYMM')||'-'||upper(substr(replace(gen_random_uuid()::TEXT,'-',''),1,8));
 INSERT INTO public.inspection_settlements(provider_id,settlement_reference,period_start,period_end,gross_amount,commission_amount,tax_amount,net_amount,currency,status,bookings_count,breakdown,created_at)
 VALUES(p_provider_id,v_ref,p_period_start,p_period_end,v_gross,v_commission,0,v_net,'KES','pending',v_count,v_breakdown,now()) RETURNING id INTO v_id;
 UPDATE public.inspection_transactions SET settlement_id=v_id WHERE booking_id=ANY(v_ids) AND transaction_type IN('inspection_payment','commission') AND settlement_id IS NULL;
 RETURN jsonb_build_object('settlement',(SELECT to_jsonb(s) FROM public.inspection_settlements s WHERE s.id=v_id),'idempotent',false);
END; $function$;

DROP FUNCTION IF EXISTS public.kayad_inspection_fee_quote(uuid,numeric,timestamptz);
DROP FUNCTION IF EXISTS public.kayad_inspection_fee_terms_at(uuid,timestamptz);
DROP TABLE IF EXISTS public.inspection_provider_fee_terms;
DROP FUNCTION IF EXISTS public.kayad_inspection_fee_terms_immutable();
