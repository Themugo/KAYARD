-- Extend existing draft/published registry. Assets must remain private before publication:
-- system_settings permits public reads, so a dedicated server-only asset table is necessary.
ALTER TABLE public.public_content_documents DROP CONSTRAINT public_content_documents_kind_check;
ALTER TABLE public.public_content_documents ADD CONSTRAINT public_content_documents_kind_check
  CHECK (kind IN ('about','how_it_works','footer','partners'));
INSERT INTO public.public_content_documents(kind) VALUES ('partners') ON CONFLICT DO NOTHING;
CREATE TABLE public.public_partner_logo_assets (
  file text PRIMARY KEY CHECK (file ~ '^[a-f0-9]{64}\.(png|jpg|webp)$'),
  mime text NOT NULL CHECK (mime IN ('image/png','image/jpeg','image/webp')),
  b64 text NOT NULL CHECK (length(b64) BETWEEN 1 AND 1398104),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.public_partner_logo_assets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.public_partner_logo_assets FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.public_partner_logo_assets TO service_role;
