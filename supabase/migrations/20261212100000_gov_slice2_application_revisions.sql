-- Governance Slice 2 — application revisions, withdrawal, one open application per business. LOCAL ONLY until separately authorised.
-- Additive and re-runnable. Rollback: supabase/rollbacks/20261212100000_gov_slice2_application_revisions.down.sql
-- Design: the product's real dealer application is public.dealer_verifications (one row per dealer, rewritten in place on resubmission, so history
-- was lost). Slice 2 (1) keeps registration_applications in step with it by a one-way PROJECTION trigger (the app code path is unchanged),
-- (2) records every submission as an immutable revision and supersedes the previous one, (3) lets ONLY the owner withdraw, (4) makes the database refuse
-- to approve/reject an application that is not submitted (draft, withdrawn), and (5) guarantees at most one open application per business.
-- The projection deliberately NEVER writes users.status (that stays with the existing flows), so it cannot disturb suspensions.

-- 1. withdrawn state + columns
ALTER TABLE public.registration_applications DROP CONSTRAINT IF EXISTS registration_applications_state_check;
ALTER TABLE public.registration_applications ADD CONSTRAINT registration_applications_state_check
  CHECK (state IN ('draft','pending_review','correction_required','approved','rejected','reset_for_reapplication','withdrawn'));
ALTER TABLE public.registration_applications ADD COLUMN IF NOT EXISTS withdrawn_at timestamptz;
ALTER TABLE public.registration_applications ADD COLUMN IF NOT EXISTS withdraw_reason text;

-- legacy projection: a withdrawn application is "not approved, not decided" exactly like a draft
CREATE OR REPLACE FUNCTION public.gov__derive_legacy_status(p_access text, p_reg text, p_current text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_access = 'suspended' THEN 'suspended'
    WHEN p_reg IN ('draft','pending_review','correction_required','reset_for_reapplication','withdrawn') THEN 'pending'
    WHEN p_reg = 'approved' THEN 'approved'
    WHEN p_reg = 'rejected' THEN 'rejected'
    WHEN p_current = 'suspended' THEN 'approved'
    ELSE COALESCE(p_current, 'approved') END
$$;

-- 2. one open application per BUSINESS (business = the dealers row)
UPDATE public.registration_applications ra SET business_id = d.id
  FROM public.dealers d WHERE ra.kind = 'dealer' AND d."user" = ra.user_id AND ra.business_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS registration_applications_one_open_per_business
  ON public.registration_applications (business_id) WHERE business_id IS NOT NULL AND state IN ('draft','pending_review','correction_required');

CREATE OR REPLACE FUNCTION public.gov__app_set_business() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.business_id IS NULL AND NEW.kind = 'dealer' THEN SELECT id INTO NEW.business_id FROM dealers WHERE "user" = NEW.user_id; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_gov_app_set_business ON public.registration_applications;
CREATE TRIGGER trg_gov_app_set_business BEFORE INSERT ON public.registration_applications FOR EACH ROW EXECUTE FUNCTION public.gov__app_set_business();

-- 3. immutable submission revisions
CREATE TABLE IF NOT EXISTS public.registration_application_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.registration_applications(id) ON DELETE CASCADE,
  revision_no integer NOT NULL CHECK (revision_no >= 1),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  superseded_at timestamptz,
  superseded_by uuid REFERENCES public.registration_application_revisions(id) DEFERRABLE INITIALLY DEFERRED,   -- deferred: the superseding revision is inserted right after the old one is marked
  UNIQUE (application_id, revision_no)
);
ALTER TABLE public.registration_application_revisions DROP CONSTRAINT IF EXISTS registration_application_revisions_superseded_by_fkey;
ALTER TABLE public.registration_application_revisions ADD CONSTRAINT registration_application_revisions_superseded_by_fkey
  FOREIGN KEY (superseded_by) REFERENCES public.registration_application_revisions(id) DEFERRABLE INITIALLY DEFERRED;
CREATE UNIQUE INDEX IF NOT EXISTS registration_application_revisions_one_current ON public.registration_application_revisions (application_id) WHERE superseded_at IS NULL;
ALTER TABLE public.registration_application_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.registration_application_revisions FROM PUBLIC, anon, authenticated;

-- a revision never changes after it is written, except that it may be marked superseded once
CREATE OR REPLACE FUNCTION public.gov__revision_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.superseded_at IS NOT NULL OR NEW.application_id IS DISTINCT FROM OLD.application_id OR NEW.revision_no IS DISTINCT FROM OLD.revision_no
     OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at OR NEW.snapshot IS DISTINCT FROM OLD.snapshot THEN
    RAISE EXCEPTION 'GOV_REVISION_IMMUTABLE: a submitted revision cannot be edited' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_gov_revision_guard ON public.registration_application_revisions;
CREATE TRIGGER trg_gov_revision_guard BEFORE UPDATE ON public.registration_application_revisions FOR EACH ROW EXECUTE FUNCTION public.gov__revision_guard();

-- every entry into pending_review (or a re-submission while pending) writes a new revision and supersedes the previous current one
CREATE OR REPLACE FUNCTION public.gov__app_revision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v_no integer; v_id uuid := gen_random_uuid(); v_snap jsonb;
BEGIN
  IF NEW.state <> 'pending_review' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.state = 'pending_review' AND NEW.submitted_at IS NOT DISTINCT FROM OLD.submitted_at THEN RETURN NEW; END IF;
  SELECT COALESCE(max(revision_no), 0) + 1 INTO v_no FROM registration_application_revisions WHERE application_id = NEW.id;
  SELECT jsonb_build_object(
           'businessName', d.business_name, 'location', d.location, 'bio', d.bio,
           'documents', COALESCE((SELECT v.documents FROM dealer_verifications v WHERE v."user" = NEW.user_id), '{}'::jsonb),
           'attemptNo', NEW.attempt_no)
    INTO v_snap FROM dealers d WHERE d."user" = NEW.user_id;
  UPDATE registration_application_revisions SET superseded_at = now(), superseded_by = v_id WHERE application_id = NEW.id AND superseded_at IS NULL;
  INSERT INTO registration_application_revisions(id, application_id, revision_no, submitted_at, snapshot)
  VALUES (v_id, NEW.id, v_no, COALESCE(NEW.submitted_at, now()), COALESCE(v_snap, jsonb_build_object('attemptNo', NEW.attempt_no)));
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_gov_app_revision ON public.registration_applications;
CREATE TRIGGER trg_gov_app_revision AFTER INSERT OR UPDATE OF state, submitted_at ON public.registration_applications FOR EACH ROW EXECUTE FUNCTION public.gov__app_revision();

-- 4. projection: dealer_verifications (the real workflow) -> registration_applications. One way. Never writes users.
CREATE OR REPLACE FUNCTION public.gov__project_dealer_verification() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE r registration_applications%ROWTYPE; v_target text; v_corr uuid := gen_random_uuid(); v_action text; v_actor uuid;
BEGIN
  IF NEW.verification_status = 'suspended' THEN RETURN NEW; END IF;      -- suspension belongs to the access lifecycle, not the application
  PERFORM pg_advisory_xact_lock(hashtext('kayad:registration:' || NEW."user"::text || ':dealer'));
  SELECT * INTO r FROM registration_applications WHERE user_id = NEW."user" AND kind = 'dealer' ORDER BY attempt_no DESC LIMIT 1 FOR UPDATE;
  v_target := CASE
    WHEN NEW.verification_status = 'approved' THEN 'approved'
    WHEN NEW.verification_status = 'rejected' THEN 'rejected'
    WHEN NEW.submitted_at IS NULL THEN CASE WHEN FOUND AND r.state = 'withdrawn' THEN 'withdrawn' ELSE 'draft' END
    WHEN NEW.info_requested_at IS NOT NULL THEN 'correction_required'
    ELSE 'pending_review' END;
  v_actor := COALESCE(CASE WHEN v_target IN ('approved','rejected','correction_required') THEN COALESCE(NEW.reviewed_by, NEW.info_requested_by) END, NEW."user");
  v_action := CASE v_target WHEN 'approved' THEN 'approve' WHEN 'rejected' THEN 'reject' WHEN 'correction_required' THEN 'request_correction'
                            WHEN 'draft' THEN 'start' ELSE CASE WHEN FOUND AND r.state = 'correction_required' THEN 'resubmit' ELSE 'submit' END END;
  IF NOT FOUND THEN
    INSERT INTO registration_applications(user_id, kind, attempt_no, state, submitted_at, correlation_id)
    VALUES (NEW."user", 'dealer', 1, v_target, CASE WHEN v_target <> 'draft' THEN COALESCE(NEW.submitted_at, now()) END, v_corr) RETURNING * INTO r;
    PERFORM gov__record('registration', NEW."user", 'dealer', NULL, v_target, v_action, v_actor, NULL, NULL, NULL, v_corr, false, jsonb_build_object('applicationId', r.id, 'projected', true));
    RETURN NEW;
  END IF;
  IF r.state = v_target THEN
    IF v_target = 'pending_review' AND NEW.submitted_at IS DISTINCT FROM r.submitted_at THEN   -- re-submission while still pending: new revision, same application
      UPDATE registration_applications SET submitted_at = NEW.submitted_at, updated_at = now(), correlation_id = v_corr WHERE id = r.id;
      PERFORM gov__record('registration', NEW."user", 'dealer', 'pending_review', 'pending_review', 'resubmit', v_actor, NULL, NULL, NULL, v_corr, false, jsonb_build_object('applicationId', r.id, 'projected', true));
    END IF;
    RETURN NEW;
  END IF;
  IF r.state = 'approved' AND v_target NOT IN ('rejected') THEN RETURN NEW; END IF;   -- an approved application is never silently reopened
  IF r.state IN ('rejected','withdrawn','reset_for_reapplication') AND v_target IN ('pending_review','correction_required') THEN
    -- the owner applies again: a NEW attempt for the same business; the closed attempt stays untouched as history
    INSERT INTO registration_applications(user_id, business_id, kind, attempt_no, prior_attempt_id, state, submitted_at, correlation_id)
    VALUES (r.user_id, r.business_id, 'dealer', r.attempt_no + 1, r.id, v_target, COALESCE(NEW.submitted_at, now()), v_corr) RETURNING * INTO r;
    PERFORM gov__record('registration', NEW."user", 'dealer', 'closed', v_target, 'submit', v_actor, NULL, NULL, NULL, v_corr, false, jsonb_build_object('applicationId', r.id, 'newAttemptNo', r.attempt_no, 'projected', true));
    RETURN NEW;
  END IF;
  IF r.state IN ('rejected','withdrawn') AND v_target IN ('draft','withdrawn') THEN RETURN NEW; END IF;   -- stays closed
  UPDATE registration_applications SET state = v_target, updated_at = now(), correlation_id = v_corr,
    submitted_at = CASE WHEN v_target IN ('pending_review','correction_required') THEN COALESCE(NEW.submitted_at, submitted_at) ELSE submitted_at END,
    decided_by = CASE WHEN v_target IN ('approved','rejected') THEN NEW.reviewed_by ELSE decided_by END,
    decided_at = CASE WHEN v_target IN ('approved','rejected') THEN COALESCE(NEW.reviewed_at, now()) ELSE decided_at END,
    decision_reason = CASE WHEN v_target = 'rejected' THEN NEW.rejection_reason WHEN v_target = 'approved' THEN NEW.admin_notes ELSE decision_reason END
  WHERE id = r.id;
  PERFORM gov__record('registration', NEW."user", 'dealer', r.state, v_target, v_action, v_actor, NULL, NULL, NULL, v_corr, false, jsonb_build_object('applicationId', r.id, 'projected', true));
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_gov_project_dealer_verification ON public.dealer_verifications;
CREATE TRIGGER trg_gov_project_dealer_verification AFTER INSERT OR UPDATE OF verification_status, submitted_at, info_requested_at ON public.dealer_verifications
  FOR EACH ROW EXECUTE FUNCTION public.gov__project_dealer_verification();

-- 4b. one-time baseline backfill for dealer records that pre-date the projection table. This does not change users, dealers,
-- dealer_verifications or listing rows; it creates an auditable current application snapshot so existing owners do not appear
-- to have no application after the new history/withdrawal UI is enabled. Historical decisions that were never recorded cannot
-- be reconstructed; the baseline is explicitly one revision of the current persisted verification state.
INSERT INTO public.registration_applications (
  user_id, business_id, kind, attempt_no, state, submitted_at, decided_by, decided_at, decision_reason, correlation_id, snapshot
)
SELECT
  v."user", d.id, 'dealer', 1,
  CASE
    WHEN v.verification_status = 'approved' THEN 'approved'
    WHEN v.verification_status = 'rejected' THEN 'rejected'
    WHEN v.submitted_at IS NULL THEN 'draft'
    WHEN v.info_requested_at IS NOT NULL THEN 'correction_required'
    ELSE 'pending_review'
  END,
  v.submitted_at,
  v.reviewed_by,
  v.reviewed_at,
  CASE WHEN v.verification_status = 'rejected' THEN v.rejection_reason WHEN v.verification_status = 'approved' THEN v.admin_notes ELSE NULL END,
  gen_random_uuid(),
  jsonb_build_object(
    'businessName', d.business_name,
    'location', d.location,
    'bio', d.bio,
    'documents', COALESCE(v.documents, '{}'::jsonb),
    'verificationStatus', v.verification_status,
    'submittedAt', v.submitted_at,
    'baselineBackfill', true
  )
FROM public.dealer_verifications v
JOIN public.dealers d ON d."user" = v."user"
WHERE v.verification_status <> 'suspended'
  AND NOT EXISTS (SELECT 1 FROM public.registration_applications a WHERE a.user_id = v."user" AND a.kind = 'dealer');

-- Dealer profiles without a verification row are represented as a draft application, not silently omitted from owner history.
INSERT INTO public.registration_applications (user_id, business_id, kind, attempt_no, state, snapshot)
SELECT d."user", d.id, 'dealer', 1, 'draft',
       jsonb_build_object('businessName', d.business_name, 'location', d.location, 'bio', d.bio, 'documents', '{}'::jsonb, 'baselineBackfill', true)
FROM public.dealers d
JOIN public.users u ON u.id = d."user" AND u.role = 'dealer'
WHERE NOT EXISTS (SELECT 1 FROM public.dealer_verifications v WHERE v."user" = d."user")
  AND NOT EXISTS (SELECT 1 FROM public.registration_applications a WHERE a.user_id = d."user" AND a.kind = 'dealer');

-- The submission trigger creates revision 1 for pending_review rows. Backfill a baseline revision for older approved,
-- rejected and correction_required applications as well, without duplicating any trigger-created revision.
INSERT INTO public.registration_application_revisions (application_id, revision_no, submitted_at, snapshot)
SELECT a.id, 1, a.submitted_at,
       COALESCE(a.snapshot, '{}'::jsonb) || jsonb_build_object('baselineBackfill', true)
FROM public.registration_applications a
WHERE a.kind = 'dealer' AND a.submitted_at IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.registration_application_revisions r WHERE r.application_id = a.id)
ON CONFLICT (application_id, revision_no) DO NOTHING;

-- 5. a draft or withdrawn application can never be decided, whatever code path asks (closes the approve-vs-withdraw race at the data layer)
CREATE OR REPLACE FUNCTION public.gov__guard_decision_needs_submission() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  -- DEALER INDEPENDENCE (2026-12-15): this guard protects the INITIAL onboarding decision only. Reinstating a suspended dealer
  -- (OLD = 'suspended') is enforcement housekeeping on a dealer that was already approved; it must never demand a (fresh) submission,
  -- and historical approved dealers may legitimately carry submitted_at IS NULL (they pre-date submission tracking).
  IF NEW.verification_status IN ('approved','rejected') AND OLD.verification_status IS DISTINCT FROM NEW.verification_status
     AND OLD.verification_status IS DISTINCT FROM 'suspended' THEN
    IF NEW.submitted_at IS NULL OR EXISTS (SELECT 1 FROM registration_applications a WHERE a.user_id = NEW."user" AND a.kind = 'dealer' AND a.state = 'withdrawn'
                                              AND a.attempt_no = (SELECT max(attempt_no) FROM registration_applications WHERE user_id = NEW."user" AND kind = 'dealer')) THEN
      RAISE EXCEPTION 'APPLICATION_NOT_SUBMITTED: the application is a draft or was withdrawn by its owner and cannot be decided' USING ERRCODE = '55000';
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_gov_guard_decision ON public.dealer_verifications;
CREATE TRIGGER trg_gov_guard_decision BEFORE UPDATE OF verification_status ON public.dealer_verifications FOR EACH ROW EXECUTE FUNCTION public.gov__guard_decision_needs_submission();

-- 6. owner-only withdrawal (the route passes the signed-in owner's id; there is no admin variant by design)
CREATE OR REPLACE FUNCTION public.gov_owner_withdraw_application(p_owner uuid, p_reason text DEFAULT NULL, p_correlation uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE u users%ROWTYPE; v dealer_verifications%ROWTYPE; r registration_applications%ROWTYPE; v_corr uuid := COALESCE(p_correlation, gen_random_uuid()); v_ev uuid; v_from text;
BEGIN
  IF p_owner IS NULL THEN RAISE EXCEPTION 'GOV_ACTOR_AND_TARGET_REQUIRED' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('kayad:registration:' || p_owner::text || ':dealer'));
  SELECT * INTO u FROM users WHERE id = p_owner FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'GOV_TARGET_NOT_FOUND' USING ERRCODE = '02000'; END IF;
  IF u.access_state <> 'active' THEN RAISE EXCEPTION 'GOV_ACCOUNT_RESTRICTED: a % account cannot change its application', u.access_state USING ERRCODE = '42501'; END IF;
  SELECT * INTO v FROM dealer_verifications WHERE "user" = p_owner FOR UPDATE;    -- same row the approval function locks
  SELECT * INTO r FROM registration_applications WHERE user_id = p_owner AND kind = 'dealer' ORDER BY attempt_no DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'GOV_NO_APPLICATION: there is no dealer application to withdraw' USING ERRCODE = '02000'; END IF;
  v_from := r.state;
  IF v_from = 'withdrawn' THEN RETURN jsonb_build_object('changed', false, 'state', v_from, 'applicationId', r.id, 'correlationId', v_corr); END IF;
  IF v_from NOT IN ('draft','pending_review','correction_required') THEN
    RAISE EXCEPTION 'GOV_INVALID_TRANSITION: an application that is % cannot be withdrawn', v_from USING ERRCODE = '55000';
  END IF;
  UPDATE registration_applications SET state = 'withdrawn', withdrawn_at = now(), withdraw_reason = NULLIF(btrim(COALESCE(p_reason, '')), ''), updated_at = now(), correlation_id = v_corr WHERE id = r.id;
  IF v.id IS NOT NULL THEN   -- back to not-submitted: the profile and documents stay with the owner, the reviewer queue no longer sees it as actionable
    UPDATE dealer_verifications SET submitted_at = NULL, info_requested_at = NULL, info_requested_by = NULL, info_request_message = NULL, updated_at = now() WHERE id = v.id;
  END IF;
  v_ev := gov__record('registration', p_owner, 'dealer', v_from, 'withdrawn', 'withdraw', p_owner, NULLIF(btrim(COALESCE(p_reason, '')), ''), NULL, NULL, v_corr, false,
                      jsonb_build_object('applicationId', r.id, 'attemptNo', r.attempt_no));
  RETURN jsonb_build_object('changed', true, 'from', v_from, 'to', 'withdrawn', 'applicationId', r.id, 'eventId', v_ev, 'correlationId', v_corr);
END $$;
REVOKE ALL ON FUNCTION public.gov__derive_legacy_status(text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gov__app_set_business() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gov__revision_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gov__app_revision() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gov__project_dealer_verification() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gov__guard_decision_needs_submission() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.gov_owner_withdraw_application(uuid, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gov__derive_legacy_status(text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.gov__app_set_business() TO service_role;
GRANT EXECUTE ON FUNCTION public.gov__revision_guard() TO service_role;
GRANT EXECUTE ON FUNCTION public.gov__app_revision() TO service_role;
GRANT EXECUTE ON FUNCTION public.gov__project_dealer_verification() TO service_role;
GRANT EXECUTE ON FUNCTION public.gov__guard_decision_needs_submission() TO service_role;
GRANT EXECUTE ON FUNCTION public.gov_owner_withdraw_application(uuid, text, uuid) TO service_role;
NOTIFY pgrst, 'reload schema';
