
declare a public.users%rowtype; r public.admin_action_requests%rowtype; d public.inspection_disputes%rowtype; b public.inspection_bookings%rowtype; out jsonb; total_jobs integer; disputed_jobs integer;
begin
 if p_decision not in ('uphold_customer','uphold_provider','partial_refund','full_refund','no_refund') then raise exception 'Invalid dispute decision'; end if;
 if nullif(trim(coalesce(p_reason,'')),'') is null then raise exception 'Reason required'; end if;
 select * into a from public.users where id=p_actor_id for update;
 if not found or a.status<>'approved' or coalesce(a.is_banned,false) or a.role not in ('admin','superadmin') then raise exception 'Administrative actor is not active'; end if;
 select * into r from public.admin_action_requests where id=p_request_id for update;
 if not found or r.status<>'approved' or r.actor_id<>p_actor_id or r.capability<>'disputes.manage' then raise exception 'Invalid approved dispute action'; end if;
 select * into d from public.inspection_disputes where id=r.target_id for update;
 if not found then raise exception 'Inspection dispute not found'; end if;
 select * into b from public.inspection_bookings where id=d.booking_id for update;
 if p_decision in ('partial_refund','full_refund') then
   if p_refund_amount is null or p_refund_amount<=0 or p_refund_amount>b.total_price then raise exception 'Invalid refund amount'; end if;
   if p_decision='full_refund' and p_refund_amount<>b.total_price then raise exception 'Full refund amount must equal booking total'; end if;
   out:=public.kayad_process_inspection_refund_atomic(b.id,p_refund_amount,p_reason,p_actor_id);
 else out:='{}'::jsonb; end if;
 update public.inspection_disputes set status='resolved',resolution=p_decision||': '||p_reason,resolved_by=p_actor_id,resolved_at=now(),updated_at=now() where id=d.id;
 select count(*) into total_jobs from public.inspection_bookings where provider_id=d.against_provider_id and status='completed';
 select count(*) into disputed_jobs from public.inspection_disputes where against_provider_id=d.against_provider_id and status='resolved' and resolution ilike 'uphold_customer:%';
 insert into public.inspection_provider_scorecards(provider_id,completed_inspections,completed_reviews,dispute_rate,last_calculated_at,created_at,updated_at)
 values(d.against_provider_id,total_jobs,0,case when total_jobs=0 then 0 else round(disputed_jobs::numeric*100/total_jobs,2) end,now(),now(),now())
 on conflict(provider_id) do update set completed_inspections=greatest(public.inspection_provider_scorecards.completed_inspections,total_jobs),
 dispute_rate=case when total_jobs=0 then 0 else round(disputed_jobs::numeric*100/total_jobs,2) end,last_calculated_at=now(),updated_at=now();
 if p_decision='uphold_customer' then
   insert into public.inspection_risk_flags(provider_id,booking_id,flag_type,severity,reason,evidence)
   values(d.against_provider_id,d.booking_id,'customer_dispute_upheld','high',p_reason,jsonb_build_object('disputeId',d.id,'decision',p_decision))
   on conflict do nothing;
 end if;
 insert into public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role,actor_name,created_at)
 values(a.id,'admin_inspection_dispute_resolved','inspection_dispute',d.id,jsonb_build_object('requestId',r.id,'decision',p_decision,'refundAmount',coalesce(p_refund_amount,0),'reason',p_reason,'result',out,'providerDisputeRate',case when total_jobs=0 then 0 else round(disputed_jobs::numeric*100/total_jobs,2) end),a.role,a.name,now());
 update public.admin_action_requests set status='executed',executed_at=now(),updated_at=now(),result=coalesce(result,'{}'::jsonb)||jsonb_build_object('execution','completed') where id=r.id;
 return jsonb_build_object('status','executed','disputeId',d.id,'decision',p_decision,'refund',out);
end; 