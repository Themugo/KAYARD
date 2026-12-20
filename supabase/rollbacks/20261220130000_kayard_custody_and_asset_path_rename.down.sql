-- Rollback: restores the custody value 'kayad' (column, default, constraint, rows, function bodies). Saved asset paths are
-- left on the kayard-* names (the old /hero/kayad-* URLs still resolve through the vercel.json rewrites).
BEGIN;
DO $rb$
DECLARE r record; v_def text; v_def2 text; c record;
BEGIN
  IF to_regclass('public.auction_security_holds') IS NOT NULL
     AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='auction_security_holds' AND column_name='custody') THEN
    FOR c IN SELECT conname FROM pg_constraint WHERE conrelid='public.auction_security_holds'::regclass AND contype='c'
             AND pg_get_constraintdef(oid) ILIKE '%custody%' AND pg_get_constraintdef(oid) NOT ILIKE '%custody_status%'
    LOOP EXECUTE format('ALTER TABLE public.auction_security_holds DROP CONSTRAINT %I', c.conname); END LOOP;
    UPDATE public.auction_security_holds SET custody='kayad' WHERE custody='kayard';
    ALTER TABLE public.auction_security_holds ALTER COLUMN custody SET DEFAULT 'kayad';
    ALTER TABLE public.auction_security_holds ADD CONSTRAINT auction_security_holds_custody_check CHECK (custody IN ('kayad','dealer'));
  END IF;
  FOR r IN SELECT p.oid FROM pg_proc p JOIN pg_namespace s ON s.oid=p.pronamespace WHERE s.nspname='public' AND p.prokind='f' LOOP
    v_def := pg_get_functiondef(r.oid);
    v_def2 := regexp_replace(v_def, '(custody\s*,\s*)''kayard''', '\1''kayad''', 'g');
    IF v_def2 IS DISTINCT FROM v_def THEN EXECUTE v_def2; END IF;
  END LOOP;
END
$rb$;
COMMIT;
