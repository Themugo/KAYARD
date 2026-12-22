-- KAYARD: resolve the Supabase advisor "multiple permissive policies" findings without changing who can do what.
--
-- Postgres ORs every permissive policy that applies to the same table, role and command, so N overlapping permissive policies are exactly
-- equivalent to ONE policy whose expression is the OR of theirs. This migration does only that, in two catalog-driven steps:
--   1. A FOR ALL permissive policy that overlaps another policy of the same roles is split into per-command policies
--      (SELECT/INSERT/UPDATE/DELETE) with the same expressions. A FOR ALL policy that is literally `USING false` (an explicit client deny)
--      becomes RESTRICTIVE per-command deny policies for INSERT/UPDATE/DELETE: identical today, and a later permissive policy cannot open it.
--   2. Permissive policies with the same table, roles and command are merged into the alphabetically first one (altered in place;
--      the others are dropped). USING / WITH CHECK are OR-ed; for UPDATE a missing WITH CHECK falls back to USING, as Postgres does.
-- Groups whose role lists differ are left alone. service_role is unaffected (it bypasses RLS). Idempotent: a second run finds nothing.
BEGIN;

DO $merge$
DECLARE
  r record; g record; p record;
  v_using text; v_check text; v_keep text; v_cmd text; v_roles text;
  n_split int := 0; n_merged int := 0; n_dropped int := 0;
  v_role_list text; v_new text;
BEGIN
  -- ---------- step 1: split overlapping FOR ALL permissive policies ----------
  FOR r IN
    SELECT a.schemaname, a.tablename, a.policyname, a.roles, a.qual, a.with_check
      FROM pg_policies a
     WHERE a.schemaname = 'public' AND a.permissive = 'PERMISSIVE' AND a.cmd = 'ALL'
       AND EXISTS (SELECT 1 FROM pg_policies b
                    WHERE b.schemaname = a.schemaname AND b.tablename = a.tablename AND b.permissive = 'PERMISSIVE'
                      AND b.policyname <> a.policyname AND b.roles = a.roles)
  LOOP
    v_role_list := (SELECT string_agg(CASE WHEN x = 'public' THEN 'public' ELSE quote_ident(x) END, ', ') FROM unnest(r.roles) x);
    v_using := r.qual;
    v_check := coalesce(r.with_check, r.qual);
    IF lower(btrim(v_using)) = 'false' THEN
      -- explicit deny: keep it explicit, as RESTRICTIVE, for the write commands only
      FOREACH v_cmd IN ARRAY ARRAY['INSERT','UPDATE','DELETE'] LOOP
        EXECUTE format('CREATE POLICY %I ON %I.%I AS RESTRICTIVE FOR %s TO %s %s',
          left(r.policyname || '_deny_' || lower(v_cmd), 63), r.schemaname, r.tablename, v_cmd, v_role_list,
          CASE v_cmd WHEN 'INSERT' THEN 'WITH CHECK (false)' ELSE 'USING (false)' END);
      END LOOP;
    ELSE
      EXECUTE format('CREATE POLICY %I ON %I.%I AS PERMISSIVE FOR SELECT TO %s USING (%s)',
        left(r.policyname || '_select', 63), r.schemaname, r.tablename, v_role_list, v_using);
      EXECUTE format('CREATE POLICY %I ON %I.%I AS PERMISSIVE FOR INSERT TO %s WITH CHECK (%s)',
        left(r.policyname || '_insert', 63), r.schemaname, r.tablename, v_role_list, v_check);
      EXECUTE format('CREATE POLICY %I ON %I.%I AS PERMISSIVE FOR UPDATE TO %s USING (%s) WITH CHECK (%s)',
        left(r.policyname || '_update', 63), r.schemaname, r.tablename, v_role_list, v_using, v_check);
      EXECUTE format('CREATE POLICY %I ON %I.%I AS PERMISSIVE FOR DELETE TO %s USING (%s)',
        left(r.policyname || '_delete', 63), r.schemaname, r.tablename, v_role_list, v_using);
    END IF;
    EXECUTE format('DROP POLICY %I ON %I.%I', r.policyname, r.schemaname, r.tablename);
    n_split := n_split + 1;
  END LOOP;

  -- ---------- step 2: merge same table + roles + command ----------
  FOR g IN
    SELECT schemaname, tablename, roles, cmd, array_agg(policyname ORDER BY policyname) AS names
      FROM pg_policies
     WHERE schemaname = 'public' AND permissive = 'PERMISSIVE' AND cmd IN ('SELECT','INSERT','UPDATE','DELETE')
     GROUP BY schemaname, tablename, roles, cmd
    HAVING count(*) > 1
  LOOP
    v_keep := g.names[1];
    v_using := NULL; v_check := NULL;
    FOR p IN SELECT qual, with_check FROM pg_policies
              WHERE schemaname = g.schemaname AND tablename = g.tablename AND policyname = ANY (g.names) ORDER BY policyname
    LOOP
      IF p.qual IS NOT NULL THEN
        v_using := CASE WHEN v_using IS NULL THEN '(' || p.qual || ')' ELSE v_using || ' OR (' || p.qual || ')' END;
      END IF;
      IF g.cmd IN ('INSERT','UPDATE') AND coalesce(p.with_check, p.qual) IS NOT NULL THEN
        v_check := CASE WHEN v_check IS NULL THEN '(' || coalesce(p.with_check, p.qual) || ')'
                        ELSE v_check || ' OR (' || coalesce(p.with_check, p.qual) || ')' END;
      END IF;
    END LOOP;
    EXECUTE format('ALTER POLICY %I ON %I.%I%s%s', v_keep, g.schemaname, g.tablename,
                   CASE WHEN g.cmd IN ('SELECT','UPDATE','DELETE') AND v_using IS NOT NULL THEN ' USING (' || v_using || ')' ELSE '' END,
                   CASE WHEN g.cmd IN ('INSERT','UPDATE') AND v_check IS NOT NULL THEN ' WITH CHECK (' || v_check || ')' ELSE '' END);
    FOR i IN 2 .. array_length(g.names, 1) LOOP
      EXECUTE format('DROP POLICY %I ON %I.%I', g.names[i], g.schemaname, g.tablename);
      n_dropped := n_dropped + 1;
    END LOOP;
    -- neutral name: the kept policy now carries every merged expression, so a name describing only one of them would mislead
    v_new := left(g.tablename, 44) || '_' || lower(g.cmd) || '_merged';
    EXECUTE format('ALTER POLICY %I ON %I.%I RENAME TO %I', v_keep, g.schemaname, g.tablename, v_new);
    EXECUTE format('COMMENT ON POLICY %I ON %I.%I IS %L', v_new, g.schemaname, g.tablename,
                   'Merged (OR) from: ' || array_to_string(g.names, ', '));
    n_merged := n_merged + 1;
  END LOOP;
  RAISE NOTICE 'permissive-policy merge: % ALL policies split, % groups merged, % policies dropped', n_split, n_merged, n_dropped;
END
$merge$;

COMMIT;
