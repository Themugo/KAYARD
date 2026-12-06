
declare a public.users%rowtype; r public.admin_action_requests%rowtype; c public.admin_control_registry%rowtype;
u public.users%rowtype; action text; out jsonb;
begin
 select * into a from public.users where id=p_actor_id for update;
 if not found or a.status<>'approved' or coalesce(a.is_banned,false) or a.role not in ('admin','superadmin') then raise exception 'Administrative actor is not active'; end if;
 select * into r from public.admin_action_requests where id=p_request_id for update;
 if not found or r.status<>'approved' then raise exception 'Escrow action must be independently approved'; end if;
 if r.actor_id<>p_actor_id then raise exception 'Only the requesting actor may execute this action'; end if;
 select * into c from public.admin_control_registry acr where acr.capability='escrow.manage' and acr.enabled;
 if not found then raise exception 'Escrow administrative capability is disabled'; end if;
 if c.requires_reason and nullif(trim(coalesce(r.reason,'')),'') is null then raise exception 'A reason is required'; end if;
 action:=lower(trim(coalesce(r.payload->>'action','')));
 if action in ('grant_private_seller','revoke_private_seller') then
   if r.target_id is null then raise exception 'Private seller target is required'; end if;
   select * into u from public.users where id=r.target_id for update;
   if not found or u.role<>'individual_seller' then raise exception 'Target is not a private seller'; end if;
   if action='grant_private_seller' then
     if u.status<>'approved' or coalesce(u.is_banned,false) or not coalesce(u.email_verified,false) or not coalesce(u.phone_verified,false) then
       raise exception 'Private seller must be fully verified and active before escrow approval'; end if;
     update public.users set escrow_approved=true,updated_at=now() where id=u.id;
   else update public.users set escrow_approved=false,updated_at=now() where id=u.id; end if;
 elsif action in ('force_dealer','unforce_dealer') then
   if r.target_id is null then raise exception 'Dealer target is required'; end if;
   select * into u from public.users where id=r.target_id for update;
   if not found or u.role<>'dealer' then raise exception 'Target is not a dealer'; end if;
   update public.users set escrow_forced=(action='force_dealer'),updated_at=now() where id=u.id;
 elsif action in ('release','refund') then
   if r.target_id is null then raise exception 'Escrow target is required'; end if;
   out:=public.kayad_transition_escrow_atomic(r.target_id,case when action='release' then 'released' else 'refunded' end,p_actor_id,'admin','admin-escrow-'||r.id::text,r.reason);
 else raise exception 'Unsupported escrow administrative action'; end if;
 insert into public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role,actor_name,created_at)
 values(a.id,'admin_escrow_manage_'||action,case when action like '%seller' or action like '%dealer' then 'user' else 'escrow' end,
 r.target_id,jsonb_build_object('requestId',r.id,'action',action,'reason',r.reason,'outcome','executed','result',coalesce(out,'{}'::jsonb)),a.role,a.name,now());
 update public.admin_action_requests set status='executed',executed_at=now(),updated_at=now(),result=coalesce(result,'{}'::jsonb)||jsonb_build_object('execution','completed') where id=r.id;
 return jsonb_build_object('requestId',r.id,'status','executed','action',action,'targetId',r.target_id,'result',coalesce(out,'{}'::jsonb));
end; 