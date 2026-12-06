
declare b public.inspection_bookings%rowtype; d uuid; p public.inspection_providers%rowtype;
begin
 if nullif(trim(coalesce(p_description,'')),'') is null then raise exception 'Description required'; end if;
 select * into b from public.inspection_bookings where id=p_booking_id for update;
 if not found then raise exception 'Booking not found'; end if;
 if p_actor_id<>b.customer_id and not exists(select 1 from public.inspection_providers where id=b.provider_id and user_id=p_actor_id) then
   raise exception 'Actor is not a participant in this inspection'; end if;
 if exists(select 1 from public.inspection_disputes where booking_id=b.id and status in ('open','investigating','pending_review','appealed')) then
   raise exception 'An active inspection dispute already exists'; end if;
 select id into d from public.inspection_disputes where booking_id=b.id order by created_at desc limit 1;
 if d is not null then
   update public.inspection_disputes set raised_by=p_actor_id,dispute_type=p_type,description=p_description,status='open',updated_at=now(),resolved_by=null,resolved_at=null,resolution=null where id=d;
 else
   insert into public.inspection_disputes(booking_id,raised_by,against_provider_id,dispute_type,description,status,created_at,updated_at)
   values(b.id,p_actor_id,b.provider_id,p_type,p_description,'open',now(),now()) returning id into d;
 end if;
 return d;
end; 