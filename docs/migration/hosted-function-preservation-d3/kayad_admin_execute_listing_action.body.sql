
declare
  a public.users%rowtype;
  r public.admin_action_requests%rowtype;
  c public.admin_control_registry%rowtype;
  car public.cars%rowtype;
  v_action text;
  v_details jsonb;
begin
  select * into a from public.users where id=p_actor_id for update;
  if not found or a.status<>'approved' or coalesce(a.is_banned,false)
     or a.role not in ('admin','superadmin') then raise exception 'Administrative actor is not active'; end if;

  select * into r from public.admin_action_requests where id=p_request_id for update;
  if not found then raise exception 'Action request not found'; end if;
  if r.status not in ('approved','pending') then raise exception 'Action request is not executable: %',r.status; end if;
  if r.actor_id<>p_actor_id then raise exception 'Only the requesting actor may execute this action'; end if;

  select * into c from public.admin_control_registry where capability=r.capability and enabled;
  if not found or r.capability<>'listings.manage' then raise exception 'Invalid listing administrative capability'; end if;
  if c.requires_approval and r.status<>'approved' then raise exception 'Action requires approval before execution'; end if;
  if c.minimum_role='superadmin' and a.role<>'superadmin' then raise exception 'Superadmin privileges required'; end if;
  if c.requires_reason and nullif(trim(coalesce(r.reason,'')),'') is null then raise exception 'A reason is required'; end if;
  if r.target_id is null then raise exception 'Listing target is required'; end if;

  select * into car from public.cars where id=r.target_id for update;
  if not found then raise exception 'Listing not found'; end if;

  v_action=lower(trim(coalesce(r.payload->>'action','')));
  if v_action not in ('approve','reject','suspend','restore') then raise exception 'Unsupported listing action'; end if;

  if v_action in ('reject','suspend')
     and coalesce(car.has_auction,false)
     and lower(coalesce(car.auction_status,'')) in ('active','live','running','open') then
    raise exception 'Cannot disable a listing while its auction is active';
  end if;

  if v_action='approve' then
    update public.cars set approved=true, updated_at=now() where id=car.id;
  elsif v_action='reject' then
    update public.cars set approved=false, status='hidden', updated_at=now() where id=car.id;
  elsif v_action='suspend' then
    update public.cars set approved=false, status='hidden', updated_at=now() where id=car.id;
  elsif v_action='restore' then
    if car.deleted_at is not null or coalesce(car.sold,false) or lower(coalesce(car.status,''))='sold' then
      raise exception 'Sold or deleted listings cannot be restored';
    end if;
    update public.cars set approved=true, status='available', updated_at=now() where id=car.id;
  end if;

  v_details=jsonb_build_object(
    'requestId',r.id,'capability',r.capability,'targetType',coalesce(r.target_type,'listing'),
    'targetId',car.id,'action',v_action,'reason',coalesce(r.reason,''),'outcome','executed'
  );

  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role,actor_name,created_at)
  values(a.id,'admin_listings_manage_'||v_action,'listing',car.id,v_details,a.role,a.name,now());

  update public.admin_action_requests
  set status='executed',executed_at=now(),updated_at=now(),
      result=coalesce(result,'{}'::jsonb)||jsonb_build_object('execution','completed')
  where id=r.id;

  return jsonb_build_object('requestId',r.id,'status','executed','action',v_action,'listingId',car.id);
end;
