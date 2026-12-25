begin;
-- Phase 3A: extend the canonical lead, not the customer identity or transaction system.
alter table public.leads
  add column if not exists assigned_membership_id uuid references public.dealer_teams(id) on delete set null,
  add column if not exists follow_up_at timestamptz,
  add column if not exists closure_reason text,
  add column if not exists lead_revision bigint not null default 0;
-- The existing timestamp trigger can use transaction time. A monotonic revision changes
-- for every writer (including chat/escrow) even inside a single transaction.
create or replace function public.kayard_bump_lead_revision() returns trigger
language plpgsql security invoker set search_path=public as $$
begin new.lead_revision := old.lead_revision+1; return new; end $$;
drop trigger if exists kayard_bump_lead_revision on public.leads;
create trigger kayard_bump_lead_revision before update on public.leads
for each row execute function public.kayard_bump_lead_revision();
revoke all on function public.kayard_bump_lead_revision() from public,anon,authenticated;
create index if not exists idx_leads_dealer_created_id on public.leads(dealer, created_at desc, id);
create index if not exists idx_leads_dealer_follow_up on public.leads(dealer, follow_up_at) where follow_up_at is not null;

-- One snapshot for dealer-wide counts and filtered pages. No fixed 500-row cap.
-- Contact projection is limited to the same fields as the existing dealer leads endpoint.
create or replace function public.kayard_dealer_leads_page(
  p_dealer uuid, p_stage text, p_source text, p_search text, p_from date, p_to date,
  p_follow_up text, p_sort text, p_page integer, p_limit integer
) returns jsonb language sql stable security invoker set search_path = public as $$
with scoped as (
  select l.*, u.name as buyer_name, u.email as buyer_email,
         c.title as vehicle_title, c.price as vehicle_price,
         to_jsonb(c)->>'payment_reference' as vehicle_reference,
         exists(select 1 from escrows e where e.seller=l.dealer and e.buyer=l.buyer and e.car=l.vehicle and e.status='released') as sale_verified,
         case when m.id is not null and m.status='active' and m.permissions->'canChatBuyers'='true'::jsonb
              then coalesce(s.name, 'Team member') end as assignee_name
  from leads l
  left join users u on u.id=l.buyer
  left join cars c on c.id=l.vehicle
  left join dealer_teams m on m.id=l.assigned_membership_id and m.dealer=l.dealer
  left join users s on s.id=m.member
  where l.dealer=p_dealer
), filtered as (
  select * from scoped l
  where (p_stage is null or l.stage=p_stage)
    and (p_source is null or l.source=p_source)
    and (p_search is null or strpos(lower(concat_ws(' ',l.buyer_name,l.buyer_email,l.vehicle_title,l.vehicle_reference,l.vehicle::text)),lower(p_search))>0)
    and (p_from is null or l.created_at >= (p_from::timestamp at time zone 'Africa/Nairobi'))
    and (p_to is null or l.created_at < ((p_to+1)::timestamp at time zone 'Africa/Nairobi'))
    and (p_follow_up is null
      or (p_follow_up='none' and l.follow_up_at is null)
      or (p_follow_up='due' and l.follow_up_at <= now() and l.stage not in ('sold','lost'))
      or (p_follow_up='upcoming' and l.follow_up_at > now() and l.stage not in ('sold','lost')))
), page_rows as (
  select *, row_number() over(order by
    case when p_sort='oldest' then created_at end asc nulls last,
    case when p_sort='activity' then last_activity_at end desc nulls last,
    created_at desc nulls last,id) as position
  from filtered
  order by position
  limit least(greatest(p_limit,1),100) offset (greatest(p_page,1)::bigint-1)*least(greatest(p_limit,1),100)
), counts as (
  select jsonb_build_object('total',count(*),'completed',(select count(*) from escrows e where e.seller=p_dealer and e.status='released' and exists(select 1 from scoped l where l.buyer=e.buyer and l.vehicle=e.car)),'open',count(*) filter(where stage not in ('sold','lost')),
    'new',count(*) filter(where stage='new'),'contacted',count(*) filter(where stage='contacted'),
    'negotiating',count(*) filter(where stage='negotiating'),'test_drive',count(*) filter(where stage='test_drive'),
    'inspectionBooked',count(*) filter(where stage='inspectionBooked'),'reserved',count(*) filter(where stage='reserved'),
    'escrow_started',count(*) filter(where stage='escrow_started'),'sold',count(*) filter(where stage='sold'),
    'lost',count(*) filter(where stage='lost')) as stats from scoped
)
select jsonb_build_object(
 'items',coalesce((select jsonb_agg(jsonb_build_object(
   'id',id,'stage',stage,'source',source,'created_at',created_at,'updated_at',updated_at,'lead_revision',lead_revision,
   'last_activity_at',last_activity_at,'sale_verified',sale_verified,'follow_up_at',follow_up_at,'closure_reason',closure_reason,
   'assigned_membership_id',assigned_membership_id,'assignee_name',assignee_name,
   'buyer',jsonb_build_object('id',buyer,'name',buyer_name,'email',buyer_email),
   'vehicle',jsonb_build_object('id',vehicle,'title',vehicle_title,'price',vehicle_price,'reference',vehicle_reference)
 ) order by position) from page_rows),'[]'::jsonb),
 'stats',(select stats from counts),
 'sources',coalesce((select jsonb_agg(source order by source) from (select distinct source from scoped where source is not null) q),'[]'::jsonb),
 'assignees',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'name',coalesce(u.name,'Team member')) order by u.name,m.id)
   from dealer_teams m join users u on u.id=m.member where m.dealer=p_dealer and m.status='active' and m.permissions->'canChatBuyers'='true'::jsonb),'[]'::jsonb),
 'pagination',jsonb_build_object('page',p_page,'limit',p_limit,'total',(select count(*) from filtered),
   'pages',(select ceil(count(*)::numeric/greatest(p_limit,1))::int from filtered))
);
$$;
revoke all on function public.kayard_dealer_leads_page(uuid,text,text,text,date,date,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.kayard_dealer_leads_page(uuid,text,text,text,date,date,text,text,integer,integer) to service_role;

-- CRM-only edits are serialized against the canonical lead row; the established transition RPC
-- remains responsible for lifecycle events. Neither entry point changes cars, payments or escrow.
create or replace function public.kayard_dealer_lead_edit(
 p_dealer uuid,p_lead uuid,p_actor uuid,p_expected_revision bigint,p_patch jsonb
) returns jsonb language plpgsql security invoker set search_path=public as $$
declare v leads%rowtype; target text; member_id uuid; due timestamptz;
begin
 select * into v from leads where id=p_lead and dealer=p_dealer for update;
 if not found then raise exception 'LEAD_NOT_FOUND'; end if;
 if p_expected_revision is null or v.lead_revision is distinct from p_expected_revision then raise exception 'LEAD_CONFLICT'; end if;
 if p_patch ? 'stage' then
   target := p_patch->>'stage';
   if target is null or target not in ('new','contacted','negotiating','test_drive','inspectionBooked','lost')
      or v.stage in ('reserved','escrow_started','sold') then raise exception 'LEAD_STAGE_FORBIDDEN'; end if;
   if target='lost' and length(trim(coalesce(p_patch->>'closure_reason',''))) not between 1 and 1000 then raise exception 'LEAD_REASON_REQUIRED'; end if;
   perform public.kayard_transition_lead_atomic(p_lead,target,p_actor);
   if target='lost' then
     update leads set closure_reason=trim(p_patch->>'closure_reason'),follow_up_at=null where id=p_lead;
     insert into lead_activities(lead,type,actor,actor_type,description,metadata)
     values(p_lead,'note',p_actor,'dealer','Opportunity closed',jsonb_build_object('closureReason',trim(p_patch->>'closure_reason')));
   elsif v.stage='lost' and target <> 'lost' then
     update leads set closure_reason=null where id=p_lead;
   end if;
 end if;
 if p_patch ? 'assigned_membership_id' then
   member_id := (p_patch->>'assigned_membership_id')::uuid;
   if member_id is not null then
     perform 1 from dealer_teams where id=member_id and dealer=p_dealer and member is not null and status='active'
       and permissions->'canChatBuyers'='true'::jsonb for share;
     if not found then raise exception 'LEAD_ASSIGNEE_INVALID'; end if;
   end if;
   update leads set assigned_membership_id=member_id where id=p_lead;
   insert into lead_activities(lead,type,actor,actor_type,description,metadata)
     values(p_lead,'assignment_changed',p_actor,'dealer','Lead assignment updated',jsonb_build_object('membershipId',member_id));
 end if;
 if p_patch ? 'follow_up_at' then
   due := (p_patch->>'follow_up_at')::timestamptz;
   if coalesce(target,v.stage) in ('sold','lost') and due is not null then raise exception 'LEAD_CLOSED'; end if;
   update leads set follow_up_at=due where id=p_lead;
   insert into lead_activities(lead,type,actor,actor_type,description,metadata)
     values(p_lead,'follow_up_changed',p_actor,'dealer',case when due is null then 'Follow-up cleared' else 'Follow-up scheduled' end,jsonb_build_object('dueAt',due));
 end if;
 update leads set last_activity_at=clock_timestamp(),updated_at=clock_timestamp() where id=p_lead returning * into v;
 return to_jsonb(v);
end $$;
revoke all on function public.kayard_dealer_lead_edit(uuid,uuid,uuid,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.kayard_dealer_lead_edit(uuid,uuid,uuid,bigint,jsonb) to service_role;

commit;
