-- E1 (dealer staff reliability): truthful invitation delivery state. Additive and repeatable; no data is rewritten.
-- Application code probes for these columns, so the app keeps working if this migration has not been applied (delivery shown as "unknown").
ALTER TABLE public.dealer_teams
  ADD COLUMN IF NOT EXISTS invite_delivery_state  text,
  ADD COLUMN IF NOT EXISTS invite_delivery_reason text,
  ADD COLUMN IF NOT EXISTS invite_last_sent_at    timestamptz,
  ADD COLUMN IF NOT EXISTS invite_cancelled_at    timestamptz,
  ADD COLUMN IF NOT EXISTS invite_cancel_reason   text;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'dealer_teams_invite_delivery_state_check') THEN
    ALTER TABLE public.dealer_teams ADD CONSTRAINT dealer_teams_invite_delivery_state_check
      CHECK (invite_delivery_state IS NULL OR invite_delivery_state IN ('pending','sent','failed'));
  END IF;
END $$;

COMMENT ON COLUMN public.dealer_teams.invite_delivery_state IS 'pending = invitation stored, e-mail not yet attempted; sent = provider accepted the message; failed = provider refused/not configured (resend required). NULL = legacy row, unknown.';
