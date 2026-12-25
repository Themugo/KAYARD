-- Read-only catalog assertions on the disposable migrated database.
DO $$
DECLARE
  rel text;
  role_name text;
  f record;
BEGIN
  FOREACH rel IN ARRAY ARRAY['refresh_tokens','payment_attempts','payment_events','webhook_events'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname=rel AND c.relrowsecurity) THEN
      RAISE EXCEPTION 'Missing RLS: %', rel;
    END IF;
    FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
      IF has_table_privilege(role_name, format('public.%I',rel), 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(role_name, format('public.%I',rel), 'SELECT,INSERT,UPDATE,REFERENCES') THEN
        RAISE EXCEPTION 'Unexpected direct privilege: % on %', role_name, rel;
      END IF;
    END LOOP;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname='kayard_rotate_refresh_token') THEN
    RAISE EXCEPTION 'Canonical refresh rotation RPC missing';
  END IF;
  FOR f IN SELECT p.oid,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname IN ('kayard_rotate_refresh_token','kayad_rotate_refresh_token') LOOP
    IF has_function_privilege('anon',f.oid,'EXECUTE') OR has_function_privilege('authenticated',f.oid,'EXECUTE') OR NOT has_function_privilege('service_role',f.oid,'EXECUTE') THEN
      RAISE EXCEPTION 'Unexpected refresh rotation grants: %', f.proname;
    END IF;
  END LOOP;
END $$;
