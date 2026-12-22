-- KAYARD performance/hygiene reconciliation for the Supabase advisor findings
--   auth_rls_initplan   : policies that call auth.uid()/auth.role()/auth.jwt() or current_setting() once per ROW instead of once per query
--   extension_in_public : btree_gist installed in the public schema
-- Both changes are semantically neutral: wrapping a stable call as (select auth.uid()) only lets Postgres evaluate it once.
-- Policies are altered in place (same name, command, roles, permissive/restrictive); no policy is added, merged or removed.
-- Idempotent; hosted already has no unwrapped policy after the first run. "Multiple permissive policies" is NOT touched here:
-- merging policies changes who can see what and needs a per-table review.
BEGIN;

DO $initplan$
DECLARE
  r record;
  v_q text;
  v_w text;
  v_count int := 0;
  v_pat constant text := '\(\s*select\s+(auth\.(?:uid|role|jwt)\(\)|current_setting\([^()]*\))(?:\s+as\s+\w+)?\s*\)';
  v_raw constant text := '(auth\.(?:uid|role|jwt)\(\)|current_setting\([^()]*\))';
BEGIN
  FOR r IN
    SELECT schemaname, tablename, policyname, qual, with_check
      FROM pg_policies
     WHERE schemaname = 'public'
       -- only policies that still contain a bare (unwrapped) call: remove every already-wrapped form, then look for what is left
       AND regexp_replace(coalesce(qual,'') || ' ' || coalesce(with_check,''), v_pat, '', 'gi') ~* v_raw
  LOOP
    -- normalise: unwrap any existing (select <call>) first, then wrap every call exactly once
    v_q := r.qual;
    v_w := r.with_check;
    IF v_q IS NOT NULL THEN
      v_q := regexp_replace(regexp_replace(v_q, v_pat, '\1', 'gi'), v_raw, '(select \1)', 'gi');
    END IF;
    IF v_w IS NOT NULL THEN
      v_w := regexp_replace(regexp_replace(v_w, v_pat, '\1', 'gi'), v_raw, '(select \1)', 'gi');
    END IF;
    EXECUTE format('ALTER POLICY %I ON %I.%I%s%s', r.policyname, r.schemaname, r.tablename,
                   CASE WHEN v_q IS NOT NULL THEN ' USING (' || v_q || ')' ELSE '' END,
                   CASE WHEN v_w IS NOT NULL THEN ' WITH CHECK (' || v_w || ')' ELSE '' END);
    v_count := v_count + 1;
  END LOOP;
  RAISE NOTICE 'rls initplan: % policies rewritten', v_count;
END
$initplan$;

-- btree_gist out of public (only where the Supabase "extensions" schema exists; dependent indexes/constraints reference operator classes by oid, so they keep working)
DO $ext$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'btree_gist' AND n.nspname = 'public')
     AND EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'extensions') THEN
    ALTER EXTENSION btree_gist SET SCHEMA extensions;
  END IF;
END
$ext$;

COMMIT;
