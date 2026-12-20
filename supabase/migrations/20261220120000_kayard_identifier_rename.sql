-- KAYARD identifier rename (kayad_* -> kayard_*).
-- Forward-only, idempotent, never drops anything. Renames public functions and triggers named
-- kayad*, rewrites function bodies that reference the renamed identifiers or the three kayad.* GUCs
-- by re-issuing the hosted definition (so hosted logic is preserved), and fixes customer-facing
-- brand text in communication_templates / system_settings.
-- Records every rename in public.kayard_identifier_rename_log so the rollback is exact.
-- DEPLOY ORDER: apply this BEFORE deploying a backend that calls kayard_* RPC names.
BEGIN;

CREATE TABLE IF NOT EXISTS public.kayard_identifier_rename_log (
  id bigserial PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('function','trigger')),
  old_name text NOT NULL,
  new_name text NOT NULL,
  identity_args text,
  table_name text,
  renamed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.kayard_identifier_rename_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.kayard_identifier_rename_log FROM PUBLIC, anon, authenticated;

DO $mig$
DECLARE
  r record;
  v_new text;
  v_def text;
  v_def2 text;
  v_names text[];
  n text;
  v_count int := 0;
BEGIN
  -- 1) functions: rename by oid (handles overloads)
  FOR r IN
    SELECT p.oid, p.proname, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
    WHERE s.nspname = 'public' AND p.prokind = 'f' AND p.proname LIKE 'kayad%'
    ORDER BY p.proname
  LOOP
    v_new := 'kayard' || substr(r.proname, 6);
    IF EXISTS (SELECT 1 FROM pg_proc p2 JOIN pg_namespace s2 ON s2.oid = p2.pronamespace
               WHERE s2.nspname = 'public' AND p2.proname = v_new
                 AND pg_get_function_identity_arguments(p2.oid) = r.args) THEN
      RAISE EXCEPTION 'KAYARD rename collision: public.%(%) already exists', v_new, r.args;
    END IF;
    EXECUTE format('ALTER FUNCTION public.%I(%s) RENAME TO %I', r.proname, r.args, v_new);
    INSERT INTO public.kayard_identifier_rename_log(kind, old_name, new_name, identity_args)
    VALUES ('function', r.proname, v_new, r.args);
    v_count := v_count + 1;
  END LOOP;

  -- 2) triggers on public tables
  FOR r IN
    SELECT t.tgname, c.relname
    FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace s ON s.oid = c.relnamespace
    WHERE NOT t.tgisinternal AND s.nspname = 'public' AND t.tgname LIKE '%kayad%'
  LOOP
    v_new := replace(r.tgname, 'kayad', 'kayard');
    EXECUTE format('ALTER TRIGGER %I ON public.%I RENAME TO %I', r.tgname, r.relname, v_new);
    INSERT INTO public.kayard_identifier_rename_log(kind, old_name, new_name, table_name)
    VALUES ('trigger', r.tgname, v_new, r.relname);
  END LOOP;

  -- 3) rewrite bodies that reference renamed names or the kayad.* GUCs
  SELECT array_agg(DISTINCT old_name ORDER BY old_name) INTO v_names
  FROM public.kayard_identifier_rename_log WHERE kind = 'function';

  FOR r IN
    SELECT p.oid, p.proname FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
    WHERE s.nspname = 'public' AND p.prokind = 'f'
  LOOP
    v_def := pg_get_functiondef(r.oid);
    v_def2 := v_def;
    IF v_names IS NOT NULL THEN
      FOREACH n IN ARRAY v_names LOOP
        IF position(n IN v_def2) > 0 THEN
          v_def2 := regexp_replace(v_def2, '\m' || n || '\M', 'kayard' || substr(n, 6), 'g');
        END IF;
      END LOOP;
    END IF;
    v_def2 := regexp_replace(v_def2, '\mkayad\.(psap_fn|sold_correction|allow_data_loss)\M', 'kayard.\1', 'g');
    v_def2 := replace(v_def2, 'trg_kayad_sync_cms_page_name', 'trg_kayard_sync_cms_page_name');
    IF v_def2 IS DISTINCT FROM v_def THEN
      EXECUTE v_def2;
    END IF;
  END LOOP;
  RAISE NOTICE 'KAYARD identifier rename: % functions renamed', v_count;
END
$mig$;

-- 4) customer-facing brand text (exact, idempotent; hosted history/audit rows are left alone)
UPDATE public.communication_templates
SET subject_template = regexp_replace(replace(subject_template, 'KAYAD.KE', 'KAYARD.KE'), '\mKAYAD\M(?![.@-])', 'KAYARD.KE', 'g'),
    body_template    = regexp_replace(replace(body_template,    'KAYAD.KE', 'KAYARD.KE'), '\mKAYAD\M(?![.@-])', 'KAYARD.KE', 'g'),
    updated_at = now()
WHERE subject_template ~ '\mKAYAD\M' OR body_template ~ '\mKAYAD\M';

UPDATE public.system_settings
SET value = to_jsonb('KAYARD'::text), updated_at = now()
WHERE value = to_jsonb('KAYAD'::text);

UPDATE public.system_settings
SET description = regexp_replace(description, '\mKAYAD\M(?![.@-])', 'KAYARD', 'g'), updated_at = now()
WHERE description ~ '\mKAYAD\M';

COMMIT;
