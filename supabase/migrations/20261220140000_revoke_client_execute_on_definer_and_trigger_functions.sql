-- KAYARD fresh-environment privilege parity.
-- Found by the 2026-12-22 hosted rehearsal: hosted exposes NO SECURITY DEFINER function to anon/authenticated, but a database built
-- purely from migrations leaves kayard_create_dealer_listing_atomic(uuid,jsonb,text,text) (and several trigger functions) executable by
-- anon/authenticated, because 20261211143511 revoked only from PUBLIC while Supabase default privileges grant EXECUTE to those roles explicitly.
-- Forward-only and idempotent. Hosted already matches this end state, so applying it there changes nothing.
-- The backend uses the service role for every RPC; nothing here removes a privilege the application relies on.
BEGIN;
DO $sweep$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
      FROM pg_proc p
     WHERE p.pronamespace = 'public'::regnamespace
       AND p.prokind = 'f'
       AND (p.prosecdef OR p.prorettype = 'trigger'::regtype)
       AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')  -- skip extension-owned functions
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
  END LOOP;
END
$sweep$;
COMMIT;
