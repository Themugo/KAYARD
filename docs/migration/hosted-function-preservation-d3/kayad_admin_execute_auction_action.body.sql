
declare
  a public.users%rowtype;
  r public.admin_action_requests%rowtype;
  c public.admin_control_registry%rowtype;
  car public.cars%rowtype;
  v_action text;
  v_previous text;
  v_next text;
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
  if not found or r.capability<>'auctions.manage' then raise exception 'Invalid auction administrative capability'; end if;
  if c.requires_approval and r.status<>'approved' then raise exception 'Action requires approval before execution'; end if;
  if c.minimum_role='superadmin' and a.role<>'superadmin' then raise exception 'Superadmin privileges required'; end if;
  if c.requires_reason and nullif(trim(coalesce(r.reason,'')),'') is null then raise exception 'A reason is required'; end if;
  if r.target_id is null then raise exception 'Auction listing target is required'; end if;

  select * into car from public.cars where id=r.target_id for update;
  if not found then raise exception 'Auction listing not found'; end if;

  v_action=lower(trim(coalesce(r.payload->>'action','')));
  if v_action not in ('start','pause','resume','end','cancel') then raise exception 'Unsupported auction action'; end if;
  v_previous=coalesce(car.auction_status,'none');

  if v_action='start' then
    if v_previous not in ('none','draft','scheduled') then raise exception 'Auction cannot start from status %',v_previous; end if;
    if car.deleted_at is not null or coalesce(car.sold,false) then raise exception 'Deleted or sold listing cannot start an auction'; end if;
    if not coalesce(car.approved,false) then raise exception 'Listing must be approved before auction start'; end if;
    if car.auction_end is null or car.auction_end<=now() then raise exception 'A future auction end time is required'; end if;
    v_next='live';
    update public.cars set auction_status='live',allow_bid=true,auction_start_time=coalesce(auction_start_time,now()),updated_at=now() where id=car.id;
  elsif v_action='pause' then
    if v_previous<>'live' then raise exception 'Only a live auction can be paused'; end if;
    v_next='paused';
    update public.cars set auction_status='paused',allow_bid=false,updated_at=now() where id=car.id;
  elsif v_action='resume' then
    if v_previous<>'paused' then raise exception 'Only a paused auction can be resumed'; end if;
    if car.auction_end is null or car.auction_end<=now() then raise exception 'Expired auction cannot be resumed'; end if;
    v_next='live';
    update public.cars set auction_status='live',allow_bid=true,updated_at=now() where id=car.id;
  elsif v_action='end' then
    if v_previous not in ('live','paused') then raise exception 'Auction cannot be ended from status %',v_previous; end if;
    v_next='ended';
    update public.cars set auction_status='ended',allow_bid=false,updated_at=now() where id=car.id;
  else
    if v_previous not in ('live','paused','scheduled','draft','none') then raise exception 'Auction cannot be cancelled from status %',v_previous; end if;
    v_next='cancelled';
    update public.cars set auction_status='cancelled',allow_bid=false,updated_at=now() where id=car.id;
  end if;

  v_details=jsonb_build_object(
    'requestId',r.id,'capability',r.capability,'targetType',coalesce(r.target_type,'listing'),
    'targetId',car.id,'action',v_action,'previousStatus',v_previous,'nextStatus',v_next,
    'reason',coalesce(r.reason,''),'outcome','executed'
  );

  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role,actor_name,created_at)
  values(a.id,'admin_auctions_manage_'||v_action,'auction',car.id,v_details,a.role,a.name,now());

  update public.admin_action_requests
  set status='executed',executed_at=now(),updated_at=now(),
      result=coalesce(result,'{}'::jsonb)||jsonb_build_object('execution','completed','previousStatus',v_previous,'nextStatus',v_next)
  where id=r.id;

  return jsonb_build_object('requestId',r.id,'status','executed','action',v_action,'auctionId',car.id,'previousStatus',v_previous,'nextStatus',v_next);
end;
