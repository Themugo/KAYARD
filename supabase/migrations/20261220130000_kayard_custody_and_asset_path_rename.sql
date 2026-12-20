-- KAYARD stored-value rename, part 2 (runs AFTER 20261220120000_kayard_identifier_rename and after every other migration):
--  1) auction_security_holds.custody value 'kayad' -> 'kayard' (column default, CHECK constraint, existing rows, function bodies)
--  2) saved page content that still points at /hero/kayad-* and /branding/kayad-* image files -> kayard-* (platform_config only)
-- Idempotent. Drops no table or column; the CHECK constraint is replaced under the same name in the same transaction.
-- The backend writes and reads 'kayard' from this release on, so apply this BEFORE deploying it.
BEGIN;

DO $mig$
DECLARE
  r record; v_def text; v_def2 text; v_con text; c record; v_n int;
BEGIN
  IF to_regclass('public.auction_security_holds') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema='public' AND table_name='auction_security_holds' AND column_name='custody') THEN
    LOCK TABLE public.auction_security_holds IN ACCESS EXCLUSIVE MODE;
    FOR c IN SELECT conname FROM pg_constraint
             WHERE conrelid = 'public.auction_security_holds'::regclass AND contype = 'c'
               AND pg_get_constraintdef(oid) ILIKE '%custody%' AND pg_get_constraintdef(oid) NOT ILIKE '%custody_status%'
    LOOP
      EXECUTE format('ALTER TABLE public.auction_security_holds DROP CONSTRAINT %I', c.conname);
    END LOOP;
    UPDATE public.auction_security_holds SET custody = 'kayard' WHERE custody = 'kayad';
    GET DIAGNOSTICS v_n = ROW_COUNT;
    ALTER TABLE public.auction_security_holds ALTER COLUMN custody SET DEFAULT 'kayard';
    ALTER TABLE public.auction_security_holds
      ADD CONSTRAINT auction_security_holds_custody_check CHECK (custody IN ('kayard','dealer'));
    RAISE NOTICE 'custody rows migrated: %', v_n;
  END IF;

  -- function bodies: COALESCE(x.custody,'kayad') defaults
  FOR r IN SELECT p.oid FROM pg_proc p JOIN pg_namespace s ON s.oid = p.pronamespace
           WHERE s.nspname = 'public' AND p.prokind = 'f'
  LOOP
    v_def := pg_get_functiondef(r.oid);
    v_def2 := regexp_replace(v_def, '(custody\s*,\s*)''kayad''', '\1''kayard''', 'g');
    IF v_def2 IS DISTINCT FROM v_def THEN EXECUTE v_def2; END IF;
  END LOOP;
END
$mig$;

-- saved content paths (text and jsonb columns of platform_config only; audit/history tables are never touched)
DO $paths$
DECLARE c record;
BEGIN
  FOR c IN SELECT column_name, data_type FROM information_schema.columns
           WHERE table_schema = 'public' AND table_name = 'platform_config' AND data_type IN ('text','jsonb')
  LOOP
    IF c.data_type = 'jsonb' THEN
      EXECUTE format($q$UPDATE public.platform_config SET %1$I = replace(replace(%1$I::text, '/hero/kayad-', '/hero/kayard-'), '/branding/kayad-', '/branding/kayard-')::jsonb
                        WHERE %1$I::text LIKE '%%/hero/kayad-%%' OR %1$I::text LIKE '%%/branding/kayad-%%'$q$, c.column_name);
    ELSE
      EXECUTE format($q$UPDATE public.platform_config SET %1$I = replace(replace(%1$I, '/hero/kayad-', '/hero/kayard-'), '/branding/kayad-', '/branding/kayard-')
                        WHERE %1$I LIKE '%%/hero/kayad-%%' OR %1$I LIKE '%%/branding/kayad-%%'$q$, c.column_name);
    END IF;
  END LOOP;
END
$paths$;

COMMIT;
