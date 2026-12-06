-- Stage E / core security audit: close every direct client write path.
-- FINDING (rlsWriteAudit.sh, 11 of 25 probes exploitable before this migration): Supabase default privileges give anon/authenticated
-- full INSERT/UPDATE/DELETE on every public table, and owner-write RLS policies then allowed any signed-in user, using only the public
-- anon key, to (a) mark their own inspection booking fully_paid / change its price / insert a pre-paid booking, (b) insert or self-approve
-- reviews (moderation bypass), (c) insert a "resolved" dispute, (d) create an ACTIVE staff row for a person who never accepted,
-- (e) self-publish an auction setup and insert an already-approved amendment.
-- ARCHITECTURE FACT: the frontend has no Supabase client and the Express backend uses the service role only (utils/supabase.js,
-- services/storage.service.js). No application path writes through anon/authenticated, so revoking client writes is behaviour-neutral.
-- Reads, RLS policies and service_role are untouched. Policies stay in place as defence in depth (inert without the privilege).
-- ROLLBACK (only if a direct-client write path is ever introduced deliberately; re-grant per table, never blanket):
--   GRANT INSERT, UPDATE, DELETE ON TABLE public.<table> TO authenticated;
--   ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT INSERT, UPDATE, DELETE ON TABLES TO anon, authenticated;
-- Idempotent: REVOKE of an absent privilege is a no-op.
DO $$
DECLARE t record;
BEGIN
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
           WHERE n.nspname = 'public' AND c.relkind IN ('r','p')
  LOOP
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.%I FROM anon, authenticated', t.relname);
    -- column-level grants survive a table-level REVOKE, so remove them too
    EXECUTE format('REVOKE INSERT (%1$s), UPDATE (%1$s) ON TABLE public.%2$I FROM anon, authenticated',
      (SELECT string_agg(quote_ident(a.attname), ', ') FROM pg_attribute a WHERE a.attrelid = ('public.' || quote_ident(t.relname))::regclass AND a.attnum > 0 AND NOT a.attisdropped),
      t.relname);
  END LOOP;
END $$;

-- Future tables must not silently re-open the hole.
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLES FROM anon, authenticated;
