
declare
  a public.users%rowtype;
  r public.admin_action_requests%rowtype;
  t public.users%rowtype;
  c public.admin_control_registry%rowtype;
  v_action text;
  v_role text;
  v_details jsonb;
  v_superadmins bigint;
begin
  select * into a from public.users where id=p_actor_id for update;
  if not found or a.status <> 'approved' or coalesce(a.is_banned,false)
     or a.role not in ('admin','superadmin') then raise exception 'Administrative actor is not active'; end if;

  select * into r from public.admin_action_requests where id=p_request_id for update;
  if not found then raise exception 'Action request not found'; end if;
  if r.status not in ('approved','pending') then raise exception 'Action request is not executable: %', r.status; end if;
  if r.actor_id <> p_actor_id then raise exception 'Only the requesting actor may execute this action'; end if;

  select * into c from public.admin_control_registry where capability=r.capability and enabled;
  if not found then raise exception 'Administrative capability is disabled or unknown'; end if;
  if c.requires_approval and r.status <> 'approved' then raise exception 'Action requires approval before execution'; end if;
  if c.minimum_role='superadmin' and a.role <> 'superadmin' then raise exception 'Superadmin privileges required'; end if;
  if c.requires_reason and nullif(trim(coalesce(r.reason,'')),'') is null then raise exception 'A reason is required'; end if;
  if r.target_id is null then raise exception 'Identity target is required'; end if;

  select * into t from public.users where id=r.target_id for update;
  if not found then raise exception 'Target user not found'; end if;

  if r.capability='users.manage' then
    v_action := lower(trim(coalesce(r.payload->>'action','')));
    if v_action not in ('approve','suspend','unsuspend','ban','unban') then raise exception 'Unsupported users.manage action'; end if;
    if t.id=a.id and v_action in ('ban','suspend') then raise exception 'Administrator cannot disable own account'; end if;

    if v_action='approve' then
      update public.users set status='approved', is_banned=false, updated_at=now() where id=t.id;
    elsif v_action='suspend' then
      update public.users set status='suspended', updated_at=now() where id=t.id;
    elsif v_action='unsuspend' then
      update public.users set status='approved', updated_at=now() where id=t.id;
    elsif v_action='ban' then
      update public.users set is_banned=true, updated_at=now() where id=t.id;
    elsif v_action='unban' then
      update public.users set is_banned=false, updated_at=now() where id=t.id;
    end if;

  elsif r.capability='roles.manage' then
    if a.role <> 'superadmin' then raise exception 'Superadmin privileges required'; end if;
    v_role := lower(trim(coalesce(r.payload->>'role','')));
    if v_role not in ('user','individual_seller','dealer','broker','ghost_checker','moderator','ad_manager','marketing','escrow_officer','technical_support','hr','accounts','admin','superadmin') then
      raise exception 'Unsupported target role';
    end if;
    if t.id=a.id then raise exception 'Administrator cannot change own role'; end if;

    if t.role='superadmin' and v_role <> 'superadmin' then
      select count(*) into v_superadmins from public.users
      where role='superadmin' and status='approved' and not coalesce(is_banned,false);
      if v_superadmins <= 1 then raise exception 'Cannot demote the last active superadmin'; end if;
    end if;

    update public.users
    set role=v_role, super_admin=(v_role='superadmin'), updated_at=now()
    where id=t.id;
  else
    raise exception 'Identity executor received unsupported capability: %', r.capability;
  end if;

  v_details := jsonb_build_object(
    'requestId',r.id,'capability',r.capability,'targetType',coalesce(r.target_type,'user'),
    'targetId',t.id,'reason',coalesce(r.reason,''),'payload',coalesce(r.payload,'{}'::jsonb),
    'outcome','executed'
  );

  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role,actor_name,created_at)
  values(a.id,'admin_'||replace(r.capability,'.','_')||'_executed',
         coalesce(r.target_type,'user'),t.id,v_details,a.role,a.name,now());

  update public.admin_action_requests
  set status='executed',executed_at=now(),updated_at=now(),
      result=coalesce(result,'{}'::jsonb)||jsonb_build_object('execution','completed')
  where id=r.id;

  return jsonb_build_object('requestId',r.id,'status','executed','capability',r.capability,'targetId',t.id);
end;
