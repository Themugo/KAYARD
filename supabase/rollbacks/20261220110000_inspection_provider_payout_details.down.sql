-- Rollback for 20261220110000_inspection_provider_payout_details. DESTRUCTIVE: drops stored payout/insurance details. Export first.
ALTER TABLE public.inspection_providers DROP COLUMN IF EXISTS bank_name, DROP COLUMN IF EXISTS bank_account_name, DROP COLUMN IF EXISTS bank_account_number,
  DROP COLUMN IF EXISTS mpesa_paybill, DROP COLUMN IF EXISTS mpesa_account, DROP COLUMN IF EXISTS insurance_policy, DROP COLUMN IF EXISTS insurance_expires_at;
