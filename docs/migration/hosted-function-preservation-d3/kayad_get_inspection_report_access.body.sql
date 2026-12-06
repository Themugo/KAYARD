
declare r public.inspection_reports%rowtype; b public.inspection_bookings%rowtype; c public.cars%rowtype; cfg public.inspection_commercial_config%rowtype;
begin
 select * into r from public.inspection_reports where id=p_report_id;
 if not found then raise exception 'Report not found'; end if;
 select * into b from public.inspection_bookings where id=r.booking_id;
 select * into c from public.cars where id=b.vehicle_id;
 if r.marketplace_access_status<>'active' or (r.valid_until is not null and r.valid_until<now()) then
   return jsonb_build_object('accessible',false,'reason','report_not_current'); end if;
 if c.status in ('sold','hidden') or c.deleted_at is not null then
   return jsonb_build_object('accessible',false,'reason','vehicle_left_marketplace'); end if;
 select * into cfg from public.inspection_commercial_config where id=true;
 if exists(select 1 from public.inspection_report_downloads where report_id=r.id and buyer_id=p_buyer_id and status='paid') then
   return jsonb_build_object('accessible',true,'reason','already_purchased','fee',0); end if;
 return jsonb_build_object('accessible',true,'reason','purchase_required','fee',cfg.report_download_fee,'currency','KES');
end; 