-- CORE PLATFORM (Stage E, revised): auditable, atomic ownership transfer for independent garage/workshop and inspection businesses.
--
-- Scope (see docs/migration/stage-e/STAGE-E-OWNERSHIP-TRANSFER-CERTIFICATION.md): inspection_providers.user_id is the owning personal
-- identity for both business types, so transfer is an ownership change on ONE row guarded by one function. A dealer business is
-- different: cars.dealer_id, dealers."user" and dealer_teams all hang off the business USER account itself, so there is no separate
-- owner column to move. That is recorded as owner decision DEC-B2 and is deliberately NOT faked here.
--
-- Additive and idempotent. Never touches an existing table's columns. Not applied to hosted Supabase.
CREATE TABLE IF NOT EXISTS public.business_ownership_transfers (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_kind text NOT NULL CHECK (business_kind IN ('inspection_company', 'garage_business')),
  business_id   uuid NOT NULL REFERENCES public.inspection_providers(id) ON DELETE RESTRICT,
  from_user     uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  to_user       uuid NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'declined', 'cancelled', 'expired')),
  reason        text,
  initiated_at  timestamptz NOT NULL DEFAULT now(),
  expires_at    timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  responded_at  timestamptz,
  completed_at  timestamptz,
  CONSTRAINT bot_distinct_parties CHECK (from_user <> to_user),
  CONSTRAINT bot_completed_has_time CHECK ((status = 'completed') = (completed_at IS NOT NULL))
);
-- One open transfer per business.
CREATE UNIQUE INDEX IF NOT EXISTS bot_one_pending_per_business ON public.business_ownership_transfers (business_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS bot_to_user ON public.business_ownership_transfers (to_user, status);
CREATE INDEX IF NOT EXISTS bot_from_user ON public.business_ownership_transfers (from_user, status);

-- Append-only history (who did what, when). UPDATE/DELETE are refused by trigger.
CREATE TABLE IF NOT EXISTS public.business_ownership_transfer_events (
  id          bigserial PRIMARY KEY,
  transfer_id uuid NOT NULL REFERENCES public.business_ownership_transfers(id) ON DELETE RESTRICT,
  event       text NOT NULL,
  actor       uuid REFERENCES public.users(id) ON DELETE SET NULL,
  detail      jsonb NOT NULL DEFAULT '{}'::jsonb,
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION public.kayad_bot_events_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'business_ownership_transfer_events is append-only' USING ERRCODE = 'integrity_constraint_violation'; END $$;
DROP TRIGGER IF EXISTS bot_events_no_update ON public.business_ownership_transfer_events;
CREATE TRIGGER bot_events_no_update BEFORE UPDATE OR DELETE ON public.business_ownership_transfer_events FOR EACH ROW EXECUTE FUNCTION public.kayad_bot_events_append_only();

ALTER TABLE public.business_ownership_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_ownership_transfer_events ENABLE ROW LEVEL SECURITY;
-- No client policy at all: only the backend (service role) reads or writes these tables.
REVOKE ALL ON public.business_ownership_transfers, public.business_ownership_transfer_events FROM PUBLIC, anon, authenticated;

-- Initiate: validates everything the API cannot be trusted to validate, under a row lock.
CREATE OR REPLACE FUNCTION public.kayad_ownership_transfer_initiate(p_business uuid, p_from uuid, p_to uuid, p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE prov public.inspection_providers%ROWTYPE; tgt public.users%ROWTYPE; src public.users%ROWTYPE; tid uuid;
BEGIN
  SELECT * INTO prov FROM public.inspection_providers WHERE id = p_business FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'BUSINESS_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF prov.user_id IS DISTINCT FROM p_from THEN RAISE EXCEPTION 'NOT_BUSINESS_OWNER' USING ERRCODE = '42501'; END IF;
  IF prov.business_type NOT IN ('inspection_company', 'garage_business') THEN RAISE EXCEPTION 'UNSUPPORTED_BUSINESS_KIND'; END IF;
  IF coalesce(prov.lifecycle_stage, '') IN ('SUSPENDED', 'INACTIVE') OR coalesce(prov.status, '') IN ('suspended', 'inactive') THEN
    RAISE EXCEPTION 'BUSINESS_RESTRICTED' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO src FROM public.users WHERE id = p_from;
  IF NOT FOUND OR src.status IS DISTINCT FROM 'approved' THEN RAISE EXCEPTION 'OWNER_NOT_ACTIVE' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO tgt FROM public.users WHERE id = p_to;
  IF NOT FOUND THEN RAISE EXCEPTION 'RECIPIENT_NOT_ELIGIBLE' USING ERRCODE = 'P0001'; END IF;
  -- Eligible incoming owner: an active, email-verified PERSONAL identity (never an admin, never another business's login).
  IF tgt.role IS DISTINCT FROM 'user' OR tgt.status IS DISTINCT FROM 'approved' OR tgt.email_verified IS NOT TRUE THEN
    RAISE EXCEPTION 'RECIPIENT_NOT_ELIGIBLE' USING ERRCODE = 'P0001';
  END IF;
  -- Platform rule (migration 20261129140000): a person's businesses share one business model, so the recipient must not already own the other model.
  IF EXISTS (SELECT 1 FROM public.inspection_providers o WHERE o.user_id = p_to AND o.business_type <> prov.business_type) THEN
    RAISE EXCEPTION 'RECIPIENT_NOT_ELIGIBLE' USING ERRCODE = 'P0001';
  END IF;
  -- Expire a stale open request for this business first, so it never blocks a fresh one forever.
  UPDATE public.business_ownership_transfers SET status = 'expired', responded_at = now() WHERE business_id = p_business AND status = 'pending' AND expires_at <= now();
  INSERT INTO public.business_ownership_transfers (business_kind, business_id, from_user, to_user, reason)
    VALUES (prov.business_type, p_business, p_from, p_to, left(p_reason, 500)) RETURNING id INTO tid;
  INSERT INTO public.business_ownership_transfer_events (transfer_id, event, actor, detail) VALUES (tid, 'initiated', p_from, jsonb_build_object('to', p_to));
  RETURN tid;
END $$;

-- Complete: the ONLY place ownership changes. One transaction, row-locked, idempotent-refusing.
CREATE OR REPLACE FUNCTION public.kayad_ownership_transfer_complete(p_transfer uuid, p_actor uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE t public.business_ownership_transfers%ROWTYPE; prov public.inspection_providers%ROWTYPE; tgt public.users%ROWTYPE;
BEGIN
  SELECT * INTO t FROM public.business_ownership_transfers WHERE id = p_transfer FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'TRANSFER_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF t.to_user IS DISTINCT FROM p_actor THEN RAISE EXCEPTION 'NOT_RECIPIENT' USING ERRCODE = '42501'; END IF;
  IF t.status <> 'pending' THEN RAISE EXCEPTION 'TRANSFER_NOT_PENDING' USING ERRCODE = 'P0001'; END IF;
  IF t.expires_at <= now() THEN
    UPDATE public.business_ownership_transfers SET status = 'expired', responded_at = now() WHERE id = t.id;
    INSERT INTO public.business_ownership_transfer_events (transfer_id, event, actor) VALUES (t.id, 'expired', p_actor);
    RAISE EXCEPTION 'TRANSFER_EXPIRED' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO prov FROM public.inspection_providers WHERE id = t.business_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'BUSINESS_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF prov.user_id IS DISTINCT FROM t.from_user THEN RAISE EXCEPTION 'OWNER_CHANGED' USING ERRCODE = 'P0001'; END IF;
  IF coalesce(prov.lifecycle_stage, '') IN ('SUSPENDED', 'INACTIVE') OR coalesce(prov.status, '') IN ('suspended', 'inactive') THEN
    RAISE EXCEPTION 'BUSINESS_RESTRICTED' USING ERRCODE = 'P0001';
  END IF;
  SELECT * INTO tgt FROM public.users WHERE id = t.to_user;
  IF NOT FOUND OR tgt.role IS DISTINCT FROM 'user' OR tgt.status IS DISTINCT FROM 'approved' OR tgt.email_verified IS NOT TRUE THEN
    RAISE EXCEPTION 'RECIPIENT_NOT_ELIGIBLE' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM public.inspection_providers o WHERE o.user_id = t.to_user AND o.business_type <> prov.business_type) THEN
    RAISE EXCEPTION 'RECIPIENT_NOT_ELIGIBLE' USING ERRCODE = 'P0001';
  END IF;
  -- The ownership change (single statement: there is no instant at which the business has no owner).
  UPDATE public.inspection_providers SET user_id = t.to_user, updated_at = now() WHERE id = t.business_id;
  -- The new owner may already be on the staff list; they are the owner now, so that affiliation is superseded (history kept, not deleted).
  UPDATE public.inspection_staff SET affiliation_status = 'ended', is_active = false, affiliation_ended_at = now(), affiliation_ended_by = p_actor, status_reason = 'became business owner', updated_at = now()
    WHERE provider_id = t.business_id AND user_id = t.to_user AND affiliation_status IN ('pending', 'confirmed');
  UPDATE public.business_ownership_transfers SET status = 'completed', responded_at = now(), completed_at = now() WHERE id = t.id;
  INSERT INTO public.business_ownership_transfer_events (transfer_id, event, actor, detail) VALUES (t.id, 'completed', p_actor, jsonb_build_object('from', t.from_user, 'to', t.to_user));
  RETURN t.business_id;
END $$;

-- Decline / cancel (recipient declines, owner cancels).
CREATE OR REPLACE FUNCTION public.kayad_ownership_transfer_close(p_transfer uuid, p_actor uuid, p_as text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE t public.business_ownership_transfers%ROWTYPE;
BEGIN
  SELECT * INTO t FROM public.business_ownership_transfers WHERE id = p_transfer FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'TRANSFER_NOT_FOUND' USING ERRCODE = 'P0002'; END IF;
  IF p_as = 'declined' AND t.to_user IS DISTINCT FROM p_actor THEN RAISE EXCEPTION 'NOT_RECIPIENT' USING ERRCODE = '42501'; END IF;
  IF p_as = 'cancelled' AND t.from_user IS DISTINCT FROM p_actor THEN RAISE EXCEPTION 'NOT_BUSINESS_OWNER' USING ERRCODE = '42501'; END IF;
  IF p_as NOT IN ('declined', 'cancelled') THEN RAISE EXCEPTION 'BAD_CLOSE'; END IF;
  IF t.status <> 'pending' THEN RAISE EXCEPTION 'TRANSFER_NOT_PENDING' USING ERRCODE = 'P0001'; END IF;
  UPDATE public.business_ownership_transfers SET status = p_as, responded_at = now() WHERE id = t.id;
  INSERT INTO public.business_ownership_transfer_events (transfer_id, event, actor) VALUES (t.id, p_as, p_actor);
END $$;

REVOKE ALL ON FUNCTION public.kayad_ownership_transfer_initiate(uuid, uuid, uuid, text), public.kayad_ownership_transfer_complete(uuid, uuid), public.kayad_ownership_transfer_close(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayad_ownership_transfer_initiate(uuid, uuid, uuid, text), public.kayad_ownership_transfer_complete(uuid, uuid), public.kayad_ownership_transfer_close(uuid, uuid, text) TO service_role;
