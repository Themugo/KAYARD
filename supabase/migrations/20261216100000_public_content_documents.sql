-- Public content documents (2026-12-16, Phase B slices 1-2). Typed, draft/published public content: About, How it works, Footer.
-- WHY: the existing Content Studio page model keeps one `content` column plus a status, so editing a published page changes the live
-- site immediately; it cannot separate draft from published. This table keeps both copies and an append-only revision log.
-- Validation of the JSON per `kind` is enforced by the API (backend/services/publicContent.service.js); `kind` is closed here.
-- Forward-only and additive; NOT applied to any hosted database (owner approval required). Rollback: supabase/rollbacks/20261216100000_public_content_documents.down.sql
CREATE TABLE IF NOT EXISTS public.public_content_documents (
  kind text PRIMARY KEY CHECK (kind IN ('about','how_it_works','footer')),
  draft jsonb,
  draft_revision integer NOT NULL DEFAULT 0 CHECK (draft_revision >= 0),
  published jsonb,
  published_revision integer,
  published_at timestamptz,
  published_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  CHECK ((published IS NULL) = (published_revision IS NULL))
);

CREATE TABLE IF NOT EXISTS public.public_content_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL REFERENCES public.public_content_documents(kind),
  revision integer NOT NULL,
  action text NOT NULL CHECK (action IN ('draft','publish','unpublish')),
  content jsonb,
  actor_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_public_content_revisions_kind ON public.public_content_revisions (kind, created_at DESC);

-- history is append-only (same guard the other history tables use)
DROP TRIGGER IF EXISTS trg_public_content_revisions_append_only ON public.public_content_revisions;
CREATE TRIGGER trg_public_content_revisions_append_only BEFORE UPDATE OR DELETE ON public.public_content_revisions
  FOR EACH ROW EXECUTE FUNCTION public.kayad_append_only_guard();

-- Server-only: the API (service_role) is the only reader and writer. Public pages read through the API, never directly.
ALTER TABLE public.public_content_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.public_content_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.public_content_documents, public.public_content_revisions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.public_content_documents TO service_role;
GRANT SELECT, INSERT ON public.public_content_revisions TO service_role;

-- one row per kind so the API can update by key; no content is published by this migration
INSERT INTO public.public_content_documents (kind) VALUES ('about'), ('how_it_works'), ('footer') ON CONFLICT (kind) DO NOTHING;
