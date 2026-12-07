-- Rollback of Slice 2. REFUSES if any revision rows or withdrawn applications exist (they are evidence): export them first, then decide deliberately.
-- Leaves registration_applications.business_id values in place (harmless, populated from dealers.id). Does not touch users, dealers or dealer_verifications data.
DO $$ BEGIN
  IF to_regclass('public.registration_application_revisions') IS NOT NULL AND (SELECT count(*) FROM public.registration_application_revisions) > 0 THEN
    RAISE EXCEPTION 'ROLLBACK_REFUSED: registration_application_revisions has rows; export before dropping';
  END IF;
  IF (SELECT count(*) FROM public.registration_applications WHERE state = 'withdrawn') > 0 THEN
    RAISE EXCEPTION 'ROLLBACK_REFUSED: withdrawn applications exist; the previous state check does not allow them';
  END IF;
END $$;
DROP TRIGGER IF EXISTS trg_gov_guard_decision ON public.dealer_verifications;
DROP TRIGGER IF EXISTS trg_gov_project_dealer_verification ON public.dealer_verifications;
DROP TRIGGER IF EXISTS trg_gov_app_revision ON public.registration_applications;
DROP TRIGGER IF EXISTS trg_gov_app_set_business ON public.registration_applications;
DROP FUNCTION IF EXISTS public.gov_owner_withdraw_application(uuid, text, uuid);
DROP FUNCTION IF EXISTS public.gov__guard_decision_needs_submission();
DROP FUNCTION IF EXISTS public.gov__project_dealer_verification();
DROP FUNCTION IF EXISTS public.gov__app_revision();
DROP FUNCTION IF EXISTS public.gov__app_set_business();
DROP TABLE IF EXISTS public.registration_application_revisions;
DROP FUNCTION IF EXISTS public.gov__revision_guard();
DROP INDEX IF EXISTS public.registration_applications_one_open_per_business;
ALTER TABLE public.registration_applications DROP CONSTRAINT IF EXISTS registration_applications_state_check;
ALTER TABLE public.registration_applications ADD CONSTRAINT registration_applications_state_check
  CHECK (state IN ('draft','pending_review','correction_required','approved','rejected','reset_for_reapplication'));
ALTER TABLE public.registration_applications DROP COLUMN IF EXISTS withdrawn_at;
ALTER TABLE public.registration_applications DROP COLUMN IF EXISTS withdraw_reason;
CREATE OR REPLACE FUNCTION public.gov__derive_legacy_status(p_access text, p_reg text, p_current text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN p_access = 'suspended' THEN 'suspended'
    WHEN p_reg IN ('draft','pending_review','correction_required','reset_for_reapplication') THEN 'pending'
    WHEN p_reg = 'approved' THEN 'approved'
    WHEN p_reg = 'rejected' THEN 'rejected'
    WHEN p_current = 'suspended' THEN 'approved'
    ELSE COALESCE(p_current, 'approved') END
$$;
NOTIFY pgrst, 'reload schema';
