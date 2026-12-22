-- Provider payout destination and insurance evidence. The owner API (PUT /api/inspection/provider/:id) already accepted these fields but the
-- columns never existed (every save containing them returned 500), so a business could not tell the platform where to pay settlements.
-- Additive and idempotent. These columns are PRIVATE: they are never part of the public discovery projection.
ALTER TABLE public.inspection_providers
  ADD COLUMN IF NOT EXISTS bank_name text,
  ADD COLUMN IF NOT EXISTS bank_account_name text,
  ADD COLUMN IF NOT EXISTS bank_account_number text,
  ADD COLUMN IF NOT EXISTS mpesa_paybill text,
  ADD COLUMN IF NOT EXISTS mpesa_account text,
  ADD COLUMN IF NOT EXISTS insurance_policy text,
  ADD COLUMN IF NOT EXISTS insurance_expires_at date;
