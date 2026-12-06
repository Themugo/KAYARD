
declare j public.service_jobs%rowtype; next_ok boolean:=false;
begin
 select * into j from public.service_jobs where id=p_job_id for update;
 if not found then raise exception 'Service job not found'; end if;
 if p_next_status='accepted' and j.status='requested' then next_ok:=true;
 elsif p_next_status='scheduled' and j.status='accepted' then next_ok:=true;
 elsif p_next_status='in_progress' and j.status='scheduled' then next_ok:=true;
 elsif p_next_status='completed' and j.status='in_progress' then next_ok:=true;
 elsif p_next_status='cancelled' and j.status in ('requested','quoted','accepted','scheduled') then next_ok:=true;
 elsif p_next_status='disputed' and j.status='completed' then next_ok:=true;
 elsif p_next_status='refunded' and j.status='disputed' then next_ok:=true;
 end if;
 if not next_ok then raise exception 'Invalid service job transition % -> %',j.status,p_next_status; end if;
 update public.service_jobs set status=p_next_status,
 accepted_at=case when p_next_status='accepted' then now() else accepted_at end,
 scheduled_at=case when p_next_status='scheduled' then coalesce(scheduled_at,now()) else scheduled_at end,
 started_at=case when p_next_status='in_progress' then now() else started_at end,
 completed_at=case when p_next_status='completed' then now() else completed_at end,
 cancelled_at=case when p_next_status='cancelled' then now() else cancelled_at end,
 cancellation_reason=case when p_next_status='cancelled' then p_reason else cancellation_reason end,
 updated_at=now() where id=j.id;
 insert into public.service_job_events(job_id,event_type,actor_id,payload) values(j.id,'status_changed',p_actor_id,jsonb_build_object('from',j.status,'to',p_next_status,'reason',p_reason));
 return jsonb_build_object('jobId',j.id,'status',p_next_status);
end; 