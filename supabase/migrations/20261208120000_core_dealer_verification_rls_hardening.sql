-- CORE PLATFORM (Stage E, revised): close a self-approval path found by the independent RLS audit.
--
-- FINDING: policies dealer_verification_owner_insert / dealer_verification_owner_update let an `authenticated` database role write its OWN
-- dealer_verifications row with no column restriction. Measured on the disposable stack: as a pending dealer,
--   UPDATE dealer_verifications SET verification_status = 'approved' WHERE "user" = <self>   -> 1 row updated.
-- That would let a dealer approve themselves around the admin onboarding decision if they ever held a Supabase `authenticated` token.
-- The platform backend always writes this table with the service role, and no frontend code uses a Supabase client, so the owner write
-- policies are unnecessary. Reading one's own row (dealer_verification_owner_read) is kept.
--
-- ROLLBACK (only if a client-side writer is ever introduced, which this audit advises against):
--   CREATE POLICY dealer_verification_owner_insert ON public.dealer_verifications FOR INSERT TO authenticated WITH CHECK (auth.uid() = "user");
--   CREATE POLICY dealer_verification_owner_update ON public.dealer_verifications FOR UPDATE TO authenticated USING (auth.uid() = "user") WITH CHECK (auth.uid() = "user");
-- Idempotent. Not applied to hosted Supabase.
DROP POLICY IF EXISTS dealer_verification_owner_insert ON public.dealer_verifications;
DROP POLICY IF EXISTS dealer_verification_owner_update ON public.dealer_verifications;
REVOKE INSERT, UPDATE, DELETE ON public.dealer_verifications FROM anon, authenticated;
