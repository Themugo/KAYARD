-- Local/review only. Extend the existing public-content document registry.
-- RLS, grants, document/revision tables and immutable revision triggers unchanged.
ALTER TABLE public.public_content_documents DROP CONSTRAINT public_content_documents_kind_check;
ALTER TABLE public.public_content_documents ADD CONSTRAINT public_content_documents_kind_check
  CHECK (kind IN ('about','how_it_works','footer','partners','auto_services'));
INSERT INTO public.public_content_documents(kind) VALUES ('auto_services') ON CONFLICT DO NOTHING;
