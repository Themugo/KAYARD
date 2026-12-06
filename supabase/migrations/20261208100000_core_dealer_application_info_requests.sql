-- CORE PLATFORM (Stage E, revised): "request more information" for dealer applications.
--
-- Dealer verification already has a sound state machine (pending / approved / rejected / suspended). A request for more
-- information is NOT a new decision state: the application is still pending, an administrator has asked the applicant for
-- something, and the application is waiting on the APPLICANT. Modelling it as three nullable columns on the pending row
-- keeps every existing status check, count and policy untouched, and a resubmission simply clears them.
--
-- Additive and idempotent. No existing column, constraint or policy is changed. Not applied to hosted Supabase.
ALTER TABLE public.dealer_verifications
  ADD COLUMN IF NOT EXISTS info_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS info_requested_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS info_request_message text;

-- All three are set together or not at all, and only a pending application can be waiting on the applicant.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dealer_verifications_info_request_consistent') THEN
    ALTER TABLE public.dealer_verifications
      ADD CONSTRAINT dealer_verifications_info_request_consistent CHECK (
        (info_requested_at IS NULL AND info_request_message IS NULL)
        OR (info_requested_at IS NOT NULL AND info_request_message IS NOT NULL AND length(btrim(info_request_message)) >= 10 AND verification_status = 'pending')
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_dealer_verifications_info_requested
  ON public.dealer_verifications (info_requested_at) WHERE info_requested_at IS NOT NULL;
