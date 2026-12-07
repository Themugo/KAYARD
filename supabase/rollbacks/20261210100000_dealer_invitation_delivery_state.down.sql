ALTER TABLE public.dealer_teams DROP CONSTRAINT IF EXISTS dealer_teams_invite_delivery_state_check;
ALTER TABLE public.dealer_teams
  DROP COLUMN IF EXISTS invite_delivery_state, DROP COLUMN IF EXISTS invite_delivery_reason,
  DROP COLUMN IF EXISTS invite_last_sent_at, DROP COLUMN IF EXISTS invite_cancelled_at, DROP COLUMN IF EXISTS invite_cancel_reason;
