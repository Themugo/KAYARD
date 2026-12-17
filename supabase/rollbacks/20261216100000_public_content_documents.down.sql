-- Rollback for 20261216100000_public_content_documents. Refuses if any draft or published content or any revision exists,
-- so edited public content is never destroyed silently. Export the rows first if you really mean to drop them.
-- Safe to run twice: the checks use dynamic SQL so a missing table is skipped rather than failing at plan time.
-- Note: revisions are append-only (DELETE/UPDATE are blocked by the guard); clearing them is a deliberate operator step (TRUNCATE).
DO $$
DECLARE n bigint;
BEGIN
  IF to_regclass('public.public_content_revisions') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.public_content_revisions' INTO n;
    IF n > 0 THEN RAISE EXCEPTION 'public_content_revisions has rows; export and clear them deliberately before rolling back'; END IF;
  END IF;
  IF to_regclass('public.public_content_documents') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM public.public_content_documents WHERE draft IS NOT NULL OR published IS NOT NULL' INTO n;
    IF n > 0 THEN RAISE EXCEPTION 'public_content_documents holds draft or published content; export it before rolling back'; END IF;
  END IF;
END $$;
DROP TABLE IF EXISTS public.public_content_revisions;
DROP TABLE IF EXISTS public.public_content_documents;
