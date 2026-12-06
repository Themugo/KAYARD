-- Stage E4 (report downloads). HOSTED-SHAPED (inspection_report_downloads, inspection_commercial_config are hosted-only); guarded no-op elsewhere.
-- Fixes D4 F1 / DEF-D3-10: the old function posted cash received (DR 1000) on a caller-asserted reference with no payment evidence, and any new reference charged again.
-- Safe-infrastructure choice under UNRESOLVED owner decision DEC-B7 (per-download payment vs prepaid credit vs included): a download is released only against a
-- verified payments row (type 'report_download', status 'success', same buyer, amount = configured fee) that has not been used before. The type literal
-- 'report_download' is a placeholder owned by DEC-B7 and must be confirmed; until the payment flow writes such rows, downloads are fail-closed.
-- Depends on 20261207100000/110000. ACL: CREATE OR REPLACE preserves hosted ACL (service_role).
-- Rollback: restore preserved hosted body of kayad_purchase_inspection_report_download.
DO $mig$
BEGIN
  IF to_regclass('public.inspection_report_downloads') IS NULL OR to_regclass('public.inspection_commercial_config') IS NULL THEN
    RAISE NOTICE 'report-download tables not present: skipped (hosted-shaped migration)';
    RETURN;
  END IF;
  EXECUTE $f$
  CREATE OR REPLACE FUNCTION public.kayad_purchase_inspection_report_download(p_report_id uuid, p_buyer_id uuid, p_payment_reference text)
  RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $b$
  declare r public.inspection_reports%rowtype; b public.inspection_bookings%rowtype; c public.cars%rowtype;
    p public.inspection_providers%rowtype; cfg public.inspection_commercial_config%rowtype; pay public.payments%rowtype;
    gross numeric; ps numeric; ashare numeric; v_lines jsonb := '[]'::jsonb; v_existing public.inspection_report_downloads%rowtype;
  begin
   if nullif(trim(coalesce(p_payment_reference,'')),'') is null then raise exception 'Payment reference is required'; end if;
   if p_buyer_id is null then raise exception 'Buyer is required'; end if;
   select * into r from public.inspection_reports where id=p_report_id for update;
   if not found then raise exception 'Inspection report not found'; end if;
   select * into b from public.inspection_bookings where id=r.booking_id;
   if not found or b.vehicle_id is null then raise exception 'Report is not linked to a marketplace vehicle'; end if;
   select * into c from public.cars where id=b.vehicle_id;
   if not found or c.deleted_at is not null or c.status in ('sold','hidden') then raise exception 'Report downloads are closed because the vehicle has left the marketplace'; end if;
   select * into p from public.inspection_providers where id=b.provider_id;
   if not found then raise exception 'Inspection provider not found'; end if;
   select * into cfg from public.inspection_commercial_config where id=true;
   gross:=round(cfg.report_download_fee,2); ps:=round(gross*cfg.report_provider_share_pct/100,2); ashare:=round(gross-ps,2);
   -- idempotent replay (same buyer, report, reference)
   select * into v_existing from public.inspection_report_downloads where report_id=r.id and buyer_id=p_buyer_id and payment_reference=p_payment_reference;
   if found then return jsonb_build_object('reportId',r.id,'status','paid','idempotent',true); end if;
   -- a payment reference can fund exactly one download, ever
   if exists (select 1 from public.inspection_report_downloads where payment_reference=p_payment_reference) then
     raise exception 'REPORT_PAYMENT_ALREADY_USED' using errcode='23505';
   end if;
   if gross>0 then
     select * into pay from public.payments where (checkout_request_id=p_payment_reference or mpesa_receipt=p_payment_reference) order by created_at limit 1 for update;
     if not found then raise exception 'REPORT_PAYMENT_NOT_FOUND' using errcode='02000'; end if;
     if pay.status <> 'success' then raise exception 'REPORT_PAYMENT_NOT_VERIFIED: status %', pay.status using errcode='55000'; end if;
     if pay.user_id <> p_buyer_id then raise exception 'REPORT_PAYMENT_BUYER_MISMATCH' using errcode='42501'; end if;
     if pay.type <> 'report_download' then raise exception 'REPORT_PAYMENT_WRONG_PURPOSE: %', pay.type using errcode='55000'; end if;
     if pay.amount::numeric <> gross then raise exception 'REPORT_PAYMENT_AMOUNT_MISMATCH: paid %, fee %', pay.amount, gross using errcode='22023'; end if;
     v_lines := jsonb_build_array(jsonb_build_object('account','1000','side','D','amount_minor',(gross*100)::bigint));
     if ps>0 then v_lines := v_lines || jsonb_build_array(jsonb_build_object('account','5100','side','C','amount_minor',(ps*100)::bigint)); end if;
     if ashare>0 then v_lines := v_lines || jsonb_build_array(jsonb_build_object('account','4000','side','C','amount_minor',(ashare*100)::bigint)); end if;
     perform public.kayad_fin_post('report_download','REPORT-'||pay.id::text,'report-download:'||pay.id::text,v_lines,'PAYMENT_IN',p_buyer_id,'service','inspection_reports',r.id::text,NULL,NULL,
        jsonb_build_object('report_id',r.id,'car_id',c.id,'payment_id',pay.id));
   end if;
   insert into public.inspection_report_downloads(report_id,car_id,provider_id,buyer_id,payment_reference,gross_amount,provider_amount,platform_amount)
   values(r.id,c.id,p.id,p_buyer_id,p_payment_reference,gross,ps,ashare);
   return jsonb_build_object('reportId',r.id,'status','paid','grossAmount',gross,'providerAmount',ps,'platformAmount',ashare,'idempotent',false);
  end $b$ $f$;
END
$mig$;
