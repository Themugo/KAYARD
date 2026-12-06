
declare r public.inspection_reports%rowtype; b public.inspection_bookings%rowtype; c public.cars%rowtype;
p public.inspection_providers%rowtype; cfg public.inspection_commercial_config%rowtype; gross numeric; ps numeric; ashare numeric;
begin
 if nullif(trim(coalesce(p_payment_reference,'')),'') is null then raise exception 'Payment reference is required'; end if;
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
 if exists(select 1 from public.inspection_report_downloads where report_id=r.id and buyer_id=p_buyer_id and payment_reference=p_payment_reference) then
   return jsonb_build_object('reportId',r.id,'status','paid','idempotent',true);
 end if;
 if gross>0 then
   perform public.kayad_post_ledger_entry_atomic(p_payment_reference||':report-provider',p_buyer_id,ps,'KES','inspection_report_download','inspection_provider','Inspection report download provider share',jsonb_build_object('report_id',r.id,'car_id',c.id),'1000','5100');
   if ashare>0 then perform public.kayad_post_ledger_entry_atomic(p_payment_reference||':report-platform',p_buyer_id,ashare,'KES','inspection_report_download','platform','Inspection report download platform share',jsonb_build_object('report_id',r.id,'car_id',c.id),'1000','4000'); end if;
 end if;
 insert into public.inspection_report_downloads(report_id,car_id,provider_id,buyer_id,payment_reference,gross_amount,provider_amount,platform_amount)
 values(r.id,c.id,p.id,p_buyer_id,p_payment_reference,gross,ps,ashare);
 return jsonb_build_object('reportId',r.id,'status','paid','grossAmount',gross,'providerAmount',ps,'platformAmount',ashare,'idempotent',false);
end; 