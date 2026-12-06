
declare a public.users%rowtype; r public.admin_action_requests%rowtype; d public.service_job_disputes%rowtype; j public.service_jobs%rowtype;
begin
 if p_decision not in ('uphold_customer','uphold_provider','dismiss') then raise exception 'Invalid service dispute decision'; end if;
 if nullif(trim(coalesce(p_reason,'')),'') is null then raise exception 'Reason required'; end if;
 select * into a from public.users where id=p_actor_id for update;
 if not found or a.status<>'approved' or coalesce(a.is_banned,false) or a.role not in ('admin','superadmin') then raise exception 'Administrative actor is not active'; end if;
 select * into r from public.admin_action_requests where id=p_request_id for update;
 if not found or r.status<>'approved' or r.actor_id<>p_actor_id or r.capability<>'disputes.manage' then raise exception 'Invalid approved dispute action'; end if;
 select * into d from public.service_job_disputes where id=r.target_id for update; if not found then raise exception 'Service dispute not found'; end if;
 select * into j from public.service_jobs where id=d.job_id for update;
 update public.service_job_disputes set status=case when p_decision='dismiss' then 'dismissed' else 'resolved' end,
 resolution=p_decision||': '||p_reason,resolved_by=p_actor_id,resolved_at=now(),updated_at=now() where id=d.id;
 update public.service_jobs set status=case when p_decision='dismiss' then 'completed' when p_decision='uphold_customer' then 'refunded' else 'completed' end,updated_at=now() where id=j.id;
 insert into public.service_job_events(job_id,event_type,actor_id,payload) values(j.id,'dispute_resolved',p_actor_id,jsonb_build_object('disputeId',d.id,'decision',p_decision,'reason',p_reason));
 insert into public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role,actor_name,created_at)
 values(a.id,'admin_service_job_dispute_resolved','service_job_dispute',d.id,jsonb_build_object('requestId',r.id,'decision',p_decision,'reason',p_reason),a.role,a.name,now());
 update public.admin_action_requests set status='executed',executed_at=now(),updated_at=now(),result=coalesce(result,'{}'::jsonb)||jsonb_build_object('execution','completed') where id=r.id;
 return jsonb_build_object('status','executed','disputeId',d.id,'decision',p_decision);
end; 