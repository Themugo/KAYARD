-- Inspection booking closure. Found by the provider end-to-end journey (70):
--  * a paid booking could only reach 'closed' (the state settlements need) when the PROVIDER walked it through customer_reviewed -> closed
--    by itself, while the customer could not review before that: the provider could close its own job and unlock its own payout with no
--    customer acceptance and no dispute window.
-- Now: the customer's review moves report_generated -> customer_reviewed; the customer (or, after 7 days with no open dispute, the system)
-- closes the booking. Providers can no longer set customer_reviewed/closed. Function names use the pre-rename spelling on purpose: the
-- identifier-rename migration that follows renames them like every other function.
CREATE OR REPLACE FUNCTION public.kayad_submit_inspection_review_atomic(p_booking_id uuid, p_reviewer_id uuid, p_rating integer, p_comment text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $f$
declare b public.inspection_bookings%rowtype; p public.inspection_providers%rowtype; rid uuid;
begin
  if p_rating not between 1 and 5 then raise exception 'Rating must be between 1 and 5'; end if;
  select * into b from public.inspection_bookings where id=p_booking_id for update;
  if not found or b.customer_id<>p_reviewer_id or b.status not in ('report_generated','customer_reviewed','completed','closed','cancelled') or b.payment_status<>'fully_paid' then
    raise exception 'Only a completed paid inspection can be reviewed'; end if;
  select * into p from public.inspection_providers where id=b.provider_id;
  if not found then raise exception 'Provider not found'; end if;
  if exists(select 1 from public.inspection_reviews where booking_id=b.id and reviewer_id=p_reviewer_id) then raise exception 'Review already submitted'; end if;
  insert into public.inspection_reviews(provider_id,booking_id,reviewer_id,rating,comment,is_published,created_at,updated_at)
    values(p.id,b.id,p_reviewer_id,p_rating,nullif(trim(p_comment),''),true,now(),now()) returning id into rid;
  insert into public.inspection_provider_scorecards(provider_id,completed_inspections,completed_reviews,average_customer_rating,last_calculated_at,created_at,updated_at)
    values(p.id,1,1,p_rating,now(),now(),now())
    on conflict(provider_id) do update set completed_reviews=public.inspection_provider_scorecards.completed_reviews+1,
      average_customer_rating=round(((public.inspection_provider_scorecards.average_customer_rating*public.inspection_provider_scorecards.completed_reviews)+p_rating)/(public.inspection_provider_scorecards.completed_reviews+1),2),
      last_calculated_at=now(),updated_at=now();
  if b.status='report_generated' then
    update public.inspection_bookings set status='customer_reviewed',status_changed_at=now(),updated_at=now() where id=b.id;
    insert into public.inspection_status_history(booking_id,from_status,to_status,changed_by,notes) values(b.id,'report_generated','customer_reviewed',p_reviewer_id,'Customer reviewed the inspection');
  end if;
  return jsonb_build_object('reviewId',rid,'providerId',p.id,'rating',p_rating);
end; $f$;

CREATE OR REPLACE FUNCTION public.kayad_close_inspection_booking_atomic(p_booking_id uuid, p_actor_id uuid, p_auto boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $f$
declare b public.inspection_bookings%rowtype;
begin
  select * into b from public.inspection_bookings where id=p_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if b.status='closed' then return jsonb_build_object('bookingId',b.id,'status','closed','idempotent',true); end if;
  if b.status not in ('report_generated','customer_reviewed') then raise exception 'The inspection is not ready to be closed'; end if;
  if b.payment_status<>'fully_paid' then raise exception 'Only a paid inspection can be closed'; end if;
  if p_auto then
    if b.status_changed_at is null or b.status_changed_at > now() - interval '7 days' then raise exception 'The 7-day acceptance window has not elapsed'; end if;
  elsif p_actor_id is distinct from b.customer_id then raise exception 'Only the customer can accept the inspection'; end if;
  if exists(select 1 from public.inspection_disputes where booking_id=b.id and status in ('open','investigating','pending_review','appealed')) then
    raise exception 'An open dispute blocks closing this inspection'; end if;
  update public.inspection_bookings set status='closed',status_changed_at=now(),updated_at=now() where id=b.id;
  insert into public.inspection_status_history(booking_id,from_status,to_status,changed_by,notes)
    values(b.id,b.status,'closed',case when p_auto then null else p_actor_id end,case when p_auto then 'Closed automatically after the 7-day acceptance window' else 'Customer accepted the inspection' end);
  return jsonb_build_object('bookingId',b.id,'status','closed','auto',p_auto);
end; $f$;

CREATE OR REPLACE FUNCTION public.kayad_auto_close_inspection_bookings()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp' AS $f$
declare r record; n integer := 0;
begin
  for r in select id from public.inspection_bookings
           where status in ('report_generated','customer_reviewed') and payment_status='fully_paid' and status_changed_at <= now() - interval '7 days'
             and not exists (select 1 from public.inspection_disputes d where d.booking_id=inspection_bookings.id and d.status in ('open','investigating','pending_review','appealed'))
           order by status_changed_at limit 200 loop
    begin perform public.kayad_close_inspection_booking_atomic(r.id, null, true); n := n + 1;
    exception when others then null; end;
  end loop;
  return n;
end; $f$;

REVOKE ALL ON FUNCTION public.kayad_submit_inspection_review_atomic(uuid,uuid,integer,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_close_inspection_booking_atomic(uuid,uuid,boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_auto_close_inspection_bookings() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayad_submit_inspection_review_atomic(uuid,uuid,integer,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_close_inspection_booking_atomic(uuid,uuid,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_auto_close_inspection_bookings() TO service_role;
