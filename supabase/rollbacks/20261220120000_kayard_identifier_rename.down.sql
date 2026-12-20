-- Rollback for 20261220120000_kayard_identifier_rename. Reverses exactly what the log recorded.
-- Does not drop the log table or touch data text (template wording stays on the new brand).
BEGIN;
DO $rb$
DECLARE r record; v_def text; v_def2 text; n text; v_names text[];
BEGIN
  FOR r IN SELECT * FROM public.kayard_identifier_rename_log WHERE kind='trigger' ORDER BY id DESC LOOP
    EXECUTE format('ALTER TRIGGER %I ON public.%I RENAME TO %I', r.new_name, r.table_name, r.old_name);
  END LOOP;
  FOR r IN SELECT * FROM public.kayard_identifier_rename_log WHERE kind='function' ORDER BY id DESC LOOP
    EXECUTE format('ALTER FUNCTION public.%I(%s) RENAME TO %I', r.new_name, r.identity_args, r.old_name);
  END LOOP;
  SELECT array_agg(DISTINCT new_name ORDER BY new_name) INTO v_names FROM public.kayard_identifier_rename_log WHERE kind='function';
  FOR r IN SELECT p.oid FROM pg_proc p JOIN pg_namespace s ON s.oid=p.pronamespace WHERE s.nspname='public' AND p.prokind='f' LOOP
    v_def := pg_get_functiondef(r.oid); v_def2 := v_def;
    IF v_names IS NOT NULL THEN
      FOREACH n IN ARRAY v_names LOOP
        IF position(n IN v_def2) > 0 THEN
          v_def2 := regexp_replace(v_def2, '\m' || n || '\M', 'kayad' || substr(n, 7), 'g');
        END IF;
      END LOOP;
    END IF;
    v_def2 := regexp_replace(v_def2, '\mkayard\.(psap_fn|sold_correction|allow_data_loss)\M', 'kayad.\1', 'g');
    v_def2 := replace(v_def2, 'trg_kayard_sync_cms_page_name', 'trg_kayad_sync_cms_page_name');
    IF v_def2 IS DISTINCT FROM v_def THEN EXECUTE v_def2; END IF;
  END LOOP;
  DELETE FROM public.kayard_identifier_rename_log;
END
$rb$;
COMMIT;
