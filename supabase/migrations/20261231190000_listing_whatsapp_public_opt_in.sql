-- Review only. Sellers must explicitly publish their own verified phone per listing.
-- No existing listing automatically publishes a phone as WhatsApp-enabled.
ALTER TABLE public.cars ADD COLUMN IF NOT EXISTS public_whatsapp_number text;
COMMENT ON COLUMN public.cars.public_whatsapp_number IS
  'Owner-authorized public WhatsApp phone. Contact service exposes it only while it matches the current verified account phone.';
