-- Refuse destructive rollback when any partner content, revisions or uploaded assets exist.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.public_content_documents WHERE kind='partners' AND (draft IS NOT NULL OR published IS NOT NULL))
  OR EXISTS (SELECT 1 FROM public.public_content_revisions WHERE kind='partners')
  OR EXISTS (SELECT 1 FROM public.public_partner_logo_assets) THEN
    RAISE EXCEPTION 'Preserve/export partner records and revisions before rollback';
  END IF;
END $$;
DELETE FROM public.public_content_documents WHERE kind='partners';
ALTER TABLE public.public_content_documents DROP CONSTRAINT public_content_documents_kind_check;
ALTER TABLE public.public_content_documents ADD CONSTRAINT public_content_documents_kind_check CHECK (kind IN ('about','how_it_works','footer'));
DROP TABLE public.public_partner_logo_assets;
