
declare v public.support_tickets;
begin
  if p_user_id is null then raise exception 'Support ticket user is required'; end if;
  if p_subject is null or btrim(p_subject)='' then raise exception 'Support ticket subject is required'; end if;
  if p_description is null or btrim(p_description)='' then raise exception 'Support ticket description is required'; end if;
  insert into public.support_tickets(user_id,category,priority,subject,description,related_escrow,related_car,related_payment,ticket_number)
  values(p_user_id,nullif(btrim(p_category),''),coalesce(nullif(btrim(p_priority),''),'medium'),btrim(p_subject),btrim(p_description),p_related_escrow,p_related_car,p_related_payment,'KAYAD-'||to_char(clock_timestamp(),'YYYYMMDDHH24MISSMS')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6))) returning * into v;
  return v;
end; 