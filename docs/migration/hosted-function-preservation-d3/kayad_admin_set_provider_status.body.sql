
declare a public.users%rowtype; r public.admin_action_requests%rowtype; p public.inspection_providers%rowtype; c public.admin_control_registry%rowtype;
begin
 if p_status not in ('ACTIVE','SUSPENDED','VERIFIED') then raise exception 'Invalid provider status'; end if;
 if nullif(trim(coalesce(p_reason,'')),'') is null then raise exception 'Reason required'; end if;
 select * into a from public.users where id=p_actor_id for update;
 if not found or a.status<>'approved' or coalesce(a.is_banned,false) or a.role not in ('admin','superadmin') then raise exception 'Administrative actor is not active'; end if;
 select * into r from public.admin_action_requests where id=p_request_id for update;
 if not found or r.status<>'approved' or r.actor_id<>p_actor_id or r.capability<>'inspections.manage' then raise exception 'Invalid approved inspection action'; end if;
 select * into c from public.admin_control_registry where capability='inspections.manage' and enabled;
 if not found then raise exception 'Inspection capability disabled'; end if;
 select * into p from public.inspection_providers where id=p_provider_id for update;
 if not found then raise exception 'Provider not found'; end if;
 update public.inspection_providers set status=lower(p_status), verification_status=case when p_status='VERIFIED' then 'verified' else verification_status end,
 lifecycle_stage=case when p_status='SUSPENDED' then 'SUSPENDED' when p_status in ('ACTIVE','VERIFIED') then p_status else lifecycle_stage end,
 updated_at=now(),lifecycle_updated_at=now() where id=p.id;
 insert into public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role,actor_name,created_at)
 values(a.id,'admin_provider_status_'||lower(p_status),'inspection_provider',p.id,
 jsonb_build_object('requestId',r.id,'previousStatus',p.status,'nextStatus',lower(p_status),'reason',p_reason,'outcome','executed'),a.role,a.name,now());
 update public.admin_action_requests set status='executed',executed_at=now(),updated_at=now(),result=coalesce(result,'{}'::jsonb)||jsonb_build_object('execution','completed') where id=r.id;
 return jsonb_build_object('status','executed','providerId',p.id,'nextStatus',lower(p_status));
end; 