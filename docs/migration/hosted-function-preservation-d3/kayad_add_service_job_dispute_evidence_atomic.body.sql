
declare d public.service_job_disputes%rowtype; j public.service_jobs%rowtype; e uuid;
begin
 select * into d from public.service_job_disputes where id=p_dispute_id for update; if not found or d.status not in ('open','investigating','pending_review') then raise exception 'Dispute is not accepting evidence'; end if;
 select * into j from public.service_jobs where id=d.job_id;
 if p_actor_id<>j.requester_id and not exists(select 1 from public.inspection_providers where id=j.provider_id and user_id=p_actor_id) then raise exception 'Actor is not a participant'; end if;
 insert into public.service_job_dispute_evidence(dispute_id,submitted_by,evidence_type,evidence) values(d.id,p_actor_id,p_type,p_evidence) returning id into e;
 update public.service_job_disputes set status='investigating',updated_at=now() where id=d.id and status='open';
 return e;
end; 