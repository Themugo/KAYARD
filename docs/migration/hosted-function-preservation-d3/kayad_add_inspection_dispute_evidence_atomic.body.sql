
declare d public.inspection_disputes%rowtype; b public.inspection_bookings%rowtype; eid uuid;
begin
 select * into d from public.inspection_disputes where id=p_dispute_id for update;
 if not found or d.status not in ('open','investigating','pending_review','appealed') then raise exception 'Dispute is not accepting evidence'; end if;
 select * into b from public.inspection_bookings where id=d.booking_id;
 if p_actor_id<>b.customer_id and not exists(select 1 from public.inspection_providers where id=b.provider_id and user_id=p_actor_id) then raise exception 'Actor is not a participant'; end if;
 insert into public.inspection_dispute_evidence(dispute_id,submitted_by,evidence_type,evidence) values(d.id,p_actor_id,p_type,p_evidence) returning id into eid;
 update public.inspection_disputes set status=case when status='open' then 'investigating' else status end,updated_at=now() where id=d.id;
 return eid;
end; 