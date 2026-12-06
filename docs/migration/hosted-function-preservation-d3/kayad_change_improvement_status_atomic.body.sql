
declare v_old text; v_updated improvements%rowtype;
begin
  if p_id is null or p_actor is null then raise exception 'Improvement and actor are required'; end if;
  select status into v_old from improvements where id=p_id for update;
  if v_old is null then raise exception 'Improvement not found'; end if;
  if p_to_status not in ('submitted','triaged','approved','in_progress','blocked','completed','rejected') then raise exception 'Invalid improvement status'; end if;
  if v_old = p_to_status then raise exception 'Improvement is already in that status'; end if;
  if v_old='completed' and p_to_status <> 'completed' then raise exception 'Completed improvements are immutable'; end if;
  if v_old='rejected' and p_to_status <> 'triaged' then raise exception 'Rejected improvements must return to triage'; end if;
  update improvements set status=p_to_status, owner_id=coalesce(p_owner,owner_id), due_at=coalesce(p_due_at,due_at), completed_at=case when p_to_status='completed' then now() else completed_at end, updated_at=now() where id=p_id returning * into v_updated;
  insert into improvement_events(improvement_id,actor_id,event_type,from_status,to_status,details) values(p_id,p_actor,'status_changed',v_old,p_to_status,jsonb_build_object('ownerId',p_owner,'dueAt',p_due_at));
  return to_jsonb(v_updated);
end; 