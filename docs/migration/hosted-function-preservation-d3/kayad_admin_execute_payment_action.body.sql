
declare
  a public.users%rowtype;
  r public.admin_action_requests%rowtype;
  c public.admin_control_registry%rowtype;
  pay public.payments%rowtype;
  v_action text;
  v_details jsonb;
begin
  select * into a from public.users where id=p_actor_id for update;
  if not found or a.status<>'approved' or coalesce(a.is_banned,false)
     or a.role not in ('admin','superadmin') then raise exception 'Administrative actor is not active'; end if;

  select * into r from public.admin_action_requests where id=p_request_id for update;
  if not found then raise exception 'Action request not found'; end if;
  if r.status<>'approved' then raise exception 'Payment action must be independently approved before execution'; end if;
  if r.actor_id<>p_actor_id then raise exception 'Only the requesting actor may execute this action'; end if;

  select * into c from public.admin_control_registry where capability='payments.manage' and enabled;
  if not found then raise exception 'Payment administrative capability is disabled'; end if;
  if c.minimum_role='superadmin' and a.role<>'superadmin' then raise exception 'Superadmin privileges required'; end if;
  if c.requires_reason and nullif(trim(coalesce(r.reason,'')),'') is null then raise exception 'A reason is required'; end if;
  if r.target_id is null then raise exception 'Payment target is required'; end if;

  select * into pay from public.payments where id=r.target_id for update;
  if not found then raise exception 'Payment not found'; end if;

  v_action=lower(trim(coalesce(r.payload->>'action','')));
  if v_action<>'cancel_pending' then raise exception 'Unsupported payment administrative action'; end if;

  if pay.status<>'pending' then raise exception 'Only pending payments can be administratively cancelled; current status is %',pay.status; end if;
  if pay.processed then raise exception 'Processed payment cannot be cancelled administratively'; end if;

  update public.payments
     set status='cancelled',
         result_desc=coalesce(result_desc,'') || case when coalesce(result_desc,'')='' then '' else ' | ' end || 'Administrative cancellation: ' || r.reason,
         updated_at=now()
   where id=pay.id;

  insert into public.payment_events(payment_id,event_type,payload,created_at)
  values(pay.id,'admin_cancelled',jsonb_build_object(
    'requestId',r.id,'actorId',a.id,'reason',r.reason,'previousStatus',pay.status,'nextStatus','cancelled'
  ),now());

  v_details=jsonb_build_object(
    'requestId',r.id,'capability',r.capability,'targetType',coalesce(r.target_type,'payment'),
    'targetId',pay.id,'action',v_action,'previousStatus',pay.status,'nextStatus','cancelled',
    'reason',r.reason,'outcome','executed'
  );

  insert into public.audit_logs(actor_id,action,entity_type,entity_id,details,actor_role,actor_name,created_at)
  values(a.id,'admin_payments_manage_cancel_pending','payment',pay.id,v_details,a.role,a.name,now());

  update public.admin_action_requests
  set status='executed',executed_at=now(),updated_at=now(),
      result=coalesce(result,'{}'::jsonb)||jsonb_build_object('execution','completed')
  where id=r.id;

  return jsonb_build_object('requestId',r.id,'status','executed','action',v_action,'paymentId',pay.id);
end;
