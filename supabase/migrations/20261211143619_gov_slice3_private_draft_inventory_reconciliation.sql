-- Reconciled production application of the 20261213100000 governance candidate.
-- See 20261213100000_gov_slice3_private_draft_inventory.sql for the canonical reviewed source.
-- The live migration ledger records this application as version 20261211143619.
-- Governance Slice 3 (2026-12-13) — PRIVATE DRAFT INVENTORY for dealers who are not (yet) approved to publish.
-- Gate 1 decision: unapproved dealers may create/edit PRIVATE draft inventory; approval must NOT auto-publish drafts; publishing is a separate capability.
-- This migration is the database backstop (the backend also checks): whatever code path writes to cars, these rules hold.
--   R1  A dealer-owned car may ENTER a public status (available/reserved/sold) from a non-public state (or on insert) only if the owner may publish
--       (gov__dealer_may_publish: role dealer, access_state active, users.status approved). available->sold etc. are untouched.
--   R2  A dealer-owned car may leave 'draft' for a public status ONLY inside gov_publish_listing (session flag gov.publish). Approval, admin bulk updates,
--       status routes, imports... can never publish a draft, even for an approved owner.
--   R3  A dealer-owned draft cannot be promoted/featured or carry a live/scheduled auction.
-- It RUNS NOTHING on existing rows. Non-dealer owners (personal sellers, staff) are not affected.
-- Rollback: supabase/rollbacks/20261213100000_gov_slice3_private_draft_inventory.down.sql
-- PRECONDITION: E1 governance (users.access_state) applied; cars_status_check already allows 'draft'.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='users' AND column_name='access_state') THEN
    RAISE EXCEPTION 'PRECONDITION_FAILED: governance E1 (users.access_state) must be applied first';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='cars_status_check' AND pg_get_constraintdef(oid) LIKE '%draft%') THEN
    RAISE EXCEPTION 'PRECONDITION_FAILED: cars_status_check must allow draft';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.gov__dealer_may_publish(p_user uuid) RETURNS boolean LANGUAGE sql STABLE SET search_path = public, pg_temp AS $$
  -- One approval authority across the API, webhook and database: the KAYARD account must be approved and active, the dealer profile
  -- must exist and not be suspended, and an existing verification record must be approved. A legacy account without a verification
  -- row is accepted only when its dealer profile is explicitly approved; users.status=approved alone is never sufficient.
  SELECT EXISTS (
    SELECT 1
    FROM users u
    JOIN dealers d ON d."user" = u.id
    LEFT JOIN dealer_verifications v ON v."user" = u.id
    WHERE u.id = p_user
      AND u.role = 'dealer'
      AND u.access_state = 'active'
      AND u.status = 'approved'
      AND COALESCE(u.is_banned, false) = false
      AND u.deactivated_at IS NULL
      AND u.deleted_at IS NULL
      AND COALESCE(d.is_suspended, false) = false
      AND (
        v.verification_status = 'approved'
        OR (v."user" IS NULL AND COALESCE(d.approved, false) = true)
      )
  )
$$;

CREATE OR REPLACE FUNCTION public.gov__cars_publish_guard() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
DECLARE v_role text; v_entering_public boolean;
BEGIN
  SELECT role INTO v_role FROM users WHERE id = NEW.dealer_id;
  IF v_role IS DISTINCT FROM 'dealer' THEN RETURN NEW; END IF;

  v_entering_public := NEW.status IN ('available','reserved','sold')
                       AND (TG_OP = 'INSERT' OR OLD.status IS NULL OR OLD.status NOT IN ('available','reserved','sold'));
  IF v_entering_public THEN
    IF NOT gov__dealer_may_publish(NEW.dealer_id) THEN
      RAISE EXCEPTION 'GOV_DEALER_NOT_APPROVED_FOR_PUBLISHING: this dealership may keep private drafts but cannot publish listings' USING ERRCODE = '42501';
    END IF;
    IF TG_OP = 'UPDATE' AND OLD.status = 'draft' AND COALESCE(current_setting('gov.publish', true), '') <> 'on' THEN
      RAISE EXCEPTION 'GOV_PUBLISH_REQUIRES_EXPLICIT_ACTION: a draft is published only by its owner through the publish action' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.status = 'draft' AND (COALESCE(NEW.is_promoted, false) OR COALESCE(NEW.auction_status, 'none') NOT IN ('none','draft')) THEN
    RAISE EXCEPTION 'GOV_DRAFT_CANNOT_BE_PROMOTED_OR_AUCTIONED: a private draft cannot be featured or put to auction' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS trg_gov_cars_publish_guard ON public.cars;
CREATE TRIGGER trg_gov_cars_publish_guard BEFORE INSERT OR UPDATE OF status, is_promoted, auction_status ON public.cars
  FOR EACH ROW EXECUTE FUNCTION public.gov__cars_publish_guard();

-- The ONLY way a dealer draft becomes public: explicit, owner-initiated, one transaction, audited, idempotent.
CREATE OR REPLACE FUNCTION public.gov_publish_listing(p_owner uuid, p_car uuid, p_correlation uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE c cars%ROWTYPE; o users%ROWTYPE; v_corr uuid := COALESCE(p_correlation, gen_random_uuid()); v_missing text[] := '{}';
BEGIN
  IF p_owner IS NULL OR p_car IS NULL THEN RAISE EXCEPTION 'GOV_OWNER_AND_LISTING_REQUIRED' USING ERRCODE = '22023'; END IF;
  SELECT * INTO c FROM cars WHERE id = p_car FOR UPDATE;
  IF NOT FOUND OR c.deleted_at IS NOT NULL THEN RAISE EXCEPTION 'GOV_LISTING_NOT_FOUND' USING ERRCODE = '02000'; END IF;
  IF c.dealer_id IS DISTINCT FROM p_owner THEN RAISE EXCEPTION 'GOV_NOT_LISTING_OWNER: only the owner may publish a listing' USING ERRCODE = '42501'; END IF;
  SELECT * INTO o FROM users WHERE id = p_owner FOR SHARE;
  IF NOT FOUND OR o.role <> 'dealer' THEN RAISE EXCEPTION 'GOV_NOT_A_DEALER_LISTING' USING ERRCODE = '42501'; END IF;
  IF c.status IN ('available','reserved') THEN
    RETURN jsonb_build_object('changed', false, 'status', c.status, 'listingId', c.id, 'correlationId', v_corr);
  END IF;
  IF c.status <> 'draft' THEN RAISE EXCEPTION 'GOV_INVALID_TRANSITION: only a draft can be published (current status: %)', c.status USING ERRCODE = '55000'; END IF;
  IF NOT gov__dealer_may_publish(p_owner) THEN
    RAISE EXCEPTION 'GOV_DEALER_NOT_APPROVED_FOR_PUBLISHING: this dealership is not approved to publish listings' USING ERRCODE = '42501';
  END IF;
  IF c.title IS NULL OR btrim(c.title) = '' THEN v_missing := array_append(v_missing, 'title'); END IF;
  IF c.brand IS NULL OR btrim(c.brand) = '' THEN v_missing := array_append(v_missing, 'brand'); END IF;
  IF c.model IS NULL OR btrim(c.model) = '' THEN v_missing := array_append(v_missing, 'model'); END IF;
  IF c.price IS NULL OR c.price <= 0 THEN v_missing := array_append(v_missing, 'price'); END IF;
  IF c.year IS NULL THEN v_missing := array_append(v_missing, 'year'); END IF;
  IF c.images IS NULL OR jsonb_typeof(c.images) <> 'array' OR jsonb_array_length(c.images) < 1 THEN v_missing := array_append(v_missing, 'images'); END IF;
  IF array_length(v_missing, 1) IS NOT NULL THEN
    RAISE EXCEPTION 'GOV_LISTING_INCOMPLETE: missing %', array_to_string(v_missing, ', ') USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('gov.publish', 'on', true);
  UPDATE cars SET status = 'available', is_verified_dealer = true, updated_at = now() WHERE id = c.id;
  PERFORM set_config('gov.publish', 'off', true);   -- scoped to this single write, never the rest of the transaction

  INSERT INTO audit_logs(actor_id, action, entity_type, entity_id, details, actor_role, actor_name, created_at)
  VALUES (o.id, 'listing_published', 'car', c.id, jsonb_build_object('from', 'draft', 'to', 'available', 'correlationId', v_corr), o.role, o.name, now());
  RETURN jsonb_build_object('changed', true, 'from', 'draft', 'status', 'available', 'listingId', c.id, 'correlationId', v_corr);
END $$;
REVOKE ALL ON FUNCTION public.gov_publish_listing(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gov__dealer_may_publish(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gov__cars_publish_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gov_publish_listing(uuid, uuid, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.gov__dealer_may_publish(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.gov__cars_publish_guard() TO service_role;
NOTIFY pgrst, 'reload schema';
