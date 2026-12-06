
declare j public.service_jobs%rowtype; d uuid;
begin
 if nullif(trim(coalesce(p_description,'')),'') is null then raise exception 'Description required'; end if;
 select * into j from public.service_jobs where id=p_job_id for update; if not found then raise exception 'Service job not found'; end if;
 if p_actor_id<>j.requester_id and not exists(select 1 from public.inspection_providers where id=j.provider_id and user_id=p_actor_id) then raise exception 'Actor is not a participant'; end if;
 if j.status not in ('completed','disputed') then raise exception 'Service job is not disputable from its current state'; end if;
 if exists(select 1 from public.service_job_disputes where job_id=j.id and status in ('open','investigating','pending_review')) then raise exception 'Active service dispute already exists'; end if;
 insert into public.service_job_disputes(job_id,raised_by,against_provider_id,dispute_type,description,status,created_at,updated_at)
 values(j.id,p_actor_id,j.provider_id,p_type,p_description,'open',now(),now()) returning id into d;
 update public.service_jobs set status='disputed',updated_at=now() where id=j.id;
 insert into public.service_job_events(job_id,event_type,actor_id,payload) values(j.id,'dispute_opened',p_actor_id,jsonb_build_object('disputeId',d,'type',p_type));
 return d;
end; 