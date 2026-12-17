-- KAYARD Personal Account Identity Consolidation
-- Canonical identities: user (Personal Account), dealer (separate approved business), and existing platform staff roles.
-- Buyer/seller are transaction-party concepts, never account roles. Personal selling remains a capability of `user`.
-- Preserve user UUIDs, ownership, transaction history, audit rows and all buyer_id/seller_id references.

begin;

-- 1. Normalize identity rows in place. UUIDs and every related record remain unchanged.
update public.users
   set role = 'user',
       updated_at = now()
 where role = 'individual_seller';

-- Profiles are an identity projection, not an independent authority. Reconcile all existing profiles to users.role.
-- Existing profiles updated_at trigger invokes a generic trigger function that expects a missing updated_at column.
-- Disable user triggers only for this projection-only role reconciliation, then restore them.
alter table public.profiles disable trigger user;
update public.profiles p
   set role = u.role
  from public.users u
 where p.id = u.id
   and p.role is distinct from u.role;
alter table public.profiles enable trigger user;

-- 2. Retire broker and individual_seller from both canonical role constraints.
alter table public.users drop constraint if exists users_role_check;
alter table public.users add constraint users_role_check check (role = any (array[
  'user'::text, 'dealer'::text, 'ghost_checker'::text, 'moderator'::text,
  'ad_manager'::text, 'marketing'::text, 'escrow_officer'::text,
  'technical_support'::text, 'hr'::text, 'accounts'::text, 'admin'::text, 'superadmin'::text
]));

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role = any (array[
  'user'::text, 'dealer'::text, 'ghost_checker'::text, 'moderator'::text,
  'ad_manager'::text, 'marketing'::text, 'escrow_officer'::text,
  'technical_support'::text, 'hr'::text, 'accounts'::text, 'admin'::text, 'superadmin'::text
]));

-- 3. Rewrite deployed SQL function role gates. Only exact account-role predicates are changed.
--    Transaction actor labels such as 'buyer'/'seller', buyer_id/seller_id columns, and historical audit text remain intact.
do $$
declare
  r record;
  v_definition text;
  v_updated text;
begin
  for r in
    select p.oid, n.nspname, p.proname
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prokind = 'f'
       and (pg_get_functiondef(p.oid) ilike '%individual_seller%' or pg_get_functiondef(p.oid) ilike '%broker%')
  loop
    v_definition := pg_get_functiondef(r.oid);
    v_updated := v_definition;

    -- Personal account membership and owner checks.
    v_updated := replace(v_updated, 'NOT IN (''user'',''individual_seller'')', '<> ''user''');
    v_updated := replace(v_updated, 'NOT IN (''user'', ''individual_seller'')', '<> ''user''');
    v_updated := replace(v_updated, 'IN (''user'',''individual_seller'')', '= ''user''');
    v_updated := replace(v_updated, 'IN (''user'', ''individual_seller'')', '= ''user''');
    v_updated := replace(v_updated, 'u.role=''individual_seller''', 'u.role=''user''');
    v_updated := replace(v_updated, 'u.role = ''individual_seller''', 'u.role = ''user''');
    v_updated := replace(v_updated, 'v_owner_role NOT IN (''user'',''individual_seller'')', 'v_owner_role <> ''user''');
    v_updated := replace(v_updated, 'v_owner_role NOT IN (''user'', ''individual_seller'')', 'v_owner_role <> ''user''');

    -- Self-registration must reject retired account types; personal users are not pending seller applications.
    v_updated := replace(v_updated, 'p_role NOT IN (''user'',''individual_seller'',''dealer'')', 'p_role NOT IN (''user'',''dealer'')');
    v_updated := replace(v_updated, 'p_role NOT IN (''user'', ''individual_seller'', ''dealer'')', 'p_role NOT IN (''user'', ''dealer'')');
    v_updated := replace(v_updated, 'WHEN p_role = ''individual_seller'' AND v_seller_approval_required THEN ''pending''', 'WHEN false THEN ''pending''');
    v_updated := replace(v_updated, 'p_role IN (''dealer'',''individual_seller'')', 'p_role = ''dealer''');
    v_updated := replace(v_updated, 'p_role IN (''dealer'', ''individual_seller'')', 'p_role = ''dealer''');

    -- A dealer is the only commercial account. A broker is not a dealer role.
    v_updated := replace(v_updated, 'IN (''dealer'',''broker'')', '= ''dealer''');
    v_updated := replace(v_updated, 'IN (''dealer'', ''broker'')', '= ''dealer''');
    v_updated := replace(v_updated, '''user'',''individual_seller'',''dealer'',''broker''', '''user'',''dealer''');
    v_updated := replace(v_updated, '''user'', ''individual_seller'', ''dealer'', ''broker''', '''user'', ''dealer''');

    -- A personal account is the target of personal selling/escrow capability controls, not a second role.
    v_updated := replace(v_updated, 'u.role<>''individual_seller''', 'u.role<>''user''');
    v_updated := replace(v_updated, 'u.role <> ''individual_seller''', 'u.role <> ''user''');
    v_updated := replace(v_updated, 'v_user.role<>''individual_seller''', 'v_user.role<>''user''');
    v_updated := replace(v_updated, 'v_user.role <> ''individual_seller''', 'v_user.role <> ''user''');
    v_updated := replace(v_updated, 'v_owner.role IN (''user'', ''individual_seller'')', 'v_owner.role = ''user''');
    v_updated := replace(v_updated, 'v_owner.role IN (''user'',''individual_seller'')', 'v_owner.role = ''user''');
    v_updated := replace(v_updated, 'v_user.role<>''individual_seller''', 'v_user.role<>''user''');
    v_updated := replace(v_updated, 'v_user.role <> ''individual_seller''', 'v_user.role <> ''user''');
    v_updated := replace(v_updated, 'v_owner.role IN (''user'', ''individual_seller'')', 'v_owner.role = ''user''');
    v_updated := replace(v_updated, 'v_owner.role IN (''user'',''individual_seller'')', 'v_owner.role = ''user''');

    if v_updated is distinct from v_definition then
      execute v_updated;
    end if;
  end loop;
end;
$$;

-- The governance kind function must not classify a retired broker identity as a third account type.
create or replace function public.gov__kind_for_role(p_role text)
returns text
language sql
immutable
as $$ select case when p_role = 'dealer' then 'dealer' else 'personal' end $$;

-- 4. RLS policies in the live audit did not reference either retired role. Assert that remains true.
do $$
declare v_count integer;
begin
  select count(*) into v_count
    from pg_policies
   where schemaname = 'public'
     and (coalesce(qual,'') ilike '%individual_seller%' or coalesce(with_check,'') ilike '%individual_seller%'
       or coalesce(qual,'') ilike '%broker%' or coalesce(with_check,'') ilike '%broker%');
  if v_count > 0 then
    raise exception 'Identity consolidation blocked: % RLS policies still contain retired role predicates; reconcile them explicitly before retrying', v_count;
  end if;
end;
$$;

-- 5. Postconditions: no canonical identity rows or constraints retain retired account roles.
do $$
declare v_users bigint; v_profiles bigint; v_bad_constraints bigint;
begin
  select count(*) into v_users from public.users where role in ('individual_seller','broker','buyer');
  select count(*) into v_profiles from public.profiles where role in ('individual_seller','broker','buyer');
  select count(*) into v_bad_constraints from pg_constraint c
   where c.conrelid in ('public.users'::regclass, 'public.profiles'::regclass)
     and c.contype = 'c' and pg_get_constraintdef(c.oid) ilike any(array['%individual_seller%','%broker%']);
  if v_users <> 0 or v_profiles <> 0 or v_bad_constraints <> 0 then
    raise exception 'Identity consolidation postcondition failed (users %, profiles %, constraints %)', v_users, v_profiles, v_bad_constraints;
  end if;
end;
$$;

commit;
