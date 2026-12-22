-- Capture of hosted-only inspection objects so a database rebuilt from migrations matches hosted.
-- Found by the provider end-to-end journey (70): kayad_process_inspection_payment_atomic reads inspection_providers.settlement_mode and
-- the dispute RPCs are called by the API, but neither existed in any migration. IDEMPOTENT: on hosted every guard is a no-op.
-- Dated BEFORE 20261220120000 so the identifier rename migration renames these like every other function.
ALTER TABLE public.inspection_providers ADD COLUMN IF NOT EXISTS settlement_mode text NOT NULL DEFAULT 'platform_collect';
DO $c$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.inspection_providers'::regclass AND pg_get_constraintdef(oid) ILIKE '%settlement_mode%') THEN
    ALTER TABLE public.inspection_providers ADD CONSTRAINT inspection_providers_settlement_mode_check CHECK (settlement_mode IN ('platform_collect','direct_provider'));
  END IF;
END $c$;

-- inspection_provider_scorecards: written by the review and dispute-resolution functions, absent from every migration.
CREATE TABLE IF NOT EXISTS public.inspection_provider_scorecards (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  provider_id uuid NOT NULL UNIQUE REFERENCES public.inspection_providers(id) ON DELETE CASCADE,
  completed_inspections integer NOT NULL DEFAULT 0,
  completed_reviews integer NOT NULL DEFAULT 0,
  average_customer_rating numeric NOT NULL DEFAULT 0,
  on_time_rate numeric NOT NULL DEFAULT 0,
  report_quality_score numeric NOT NULL DEFAULT 0,
  dispute_rate numeric NOT NULL DEFAULT 0,
  cancellation_rate numeric NOT NULL DEFAULT 0,
  approval_rating numeric NOT NULL DEFAULT 0,
  last_calculated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.inspection_provider_scorecards ENABLE ROW LEVEL SECURITY;

DO $m$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace s ON s.oid=p.pronamespace WHERE s.nspname='public' AND p.proname IN ('kayad_open_inspection_dispute_atomic','kayard_open_inspection_dispute_atomic')) THEN
    EXECUTE $q$CREATE OR REPLACE FUNCTION public.kayad_open_inspection_dispute_atomic(p_booking_id uuid, p_actor_id uuid, p_type text, p_description text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
declare b public.inspection_bookings%rowtype; d uuid; p public.inspection_providers%rowtype;
begin
 if nullif(trim(coalesce(p_description,'')),'') is null then raise exception 'Description required'; end if;
 select * into b from public.inspection_bookings where id=p_booking_id for update;
 if not found then raise exception 'Booking not found'; end if;
 if p_actor_id<>b.customer_id and not exists(select 1 from public.inspection_providers where id=b.provider_id and user_id=p_actor_id) then
   raise exception 'Actor is not a participant in this inspection'; end if;
 if exists(select 1 from public.inspection_disputes where booking_id=b.id and status in ('open','investigating','pending_review','appealed')) then
   raise exception 'An active inspection dispute already exists'; end if;
 select id into d from public.inspection_disputes where booking_id=b.id order by created_at desc limit 1;
 if d is not null then
   update public.inspection_disputes set raised_by=p_actor_id,dispute_type=p_type,description=p_description,status='open',updated_at=now(),resolved_by=null,resolved_at=null,resolution=null where id=d;
 else
   insert into public.inspection_disputes(booking_id,raised_by,against_provider_id,dispute_type,description,status,created_at,updated_at)
   values(b.id,p_actor_id,b.provider_id,p_type,p_description,'open',now(),now()) returning id into d;
 end if;
 return d;
end; $fn$$q$;
    EXECUTE 'REVOKE ALL ON FUNCTION public.kayad_open_inspection_dispute_atomic(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated';
  END IF;
END $m$;

DO $m$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace s ON s.oid=p.pronamespace WHERE s.nspname='public' AND p.proname IN ('kayad_add_inspection_dispute_evidence_atomic','kayard_add_inspection_dispute_evidence_atomic')) THEN
    EXECUTE $q$CREATE OR REPLACE FUNCTION public.kayad_add_inspection_dispute_evidence_atomic(p_dispute_id uuid, p_actor_id uuid, p_type text, p_evidence jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
declare d public.inspection_disputes%rowtype; b public.inspection_bookings%rowtype; eid uuid;
begin
 select * into d from public.inspection_disputes where id=p_dispute_id for update;
 if not found or d.status not in ('open','investigating','pending_review','appealed') then raise exception 'Dispute is not accepting evidence'; end if;
 select * into b from public.inspection_bookings where id=d.booking_id;
 if p_actor_id<>b.customer_id and not exists(select 1 from public.inspection_providers where id=b.provider_id and user_id=p_actor_id) then raise exception 'Actor is not a participant'; end if;
 insert into public.inspection_dispute_evidence(dispute_id,submitted_by,evidence_type,evidence) values(d.id,p_actor_id,p_type,p_evidence) returning id into eid;
 update public.inspection_disputes set status=case when status='open' then 'investigating' else status end,updated_at=now() where id=d.id;
 return eid;
end; $fn$$q$;
    EXECUTE 'REVOKE ALL ON FUNCTION public.kayad_add_inspection_dispute_evidence_atomic(uuid, uuid, text, jsonb) FROM PUBLIC, anon, authenticated';
  END IF;
END $m$;
