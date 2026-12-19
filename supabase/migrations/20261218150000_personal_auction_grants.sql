-- Personal-account auction grant (owner decision 2026-12-18). One row per personal account; written only by the application (service_role).
-- NOT applied anywhere: needs the gated deploy. Until it exists, no personal account can auction (the application fails closed).
CREATE TABLE IF NOT EXISTS public.personal_auction_grants (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL UNIQUE REFERENCES public.users(id) ON DELETE CASCADE,
  status      TEXT NOT NULL CHECK (status IN ('granted','revoked')),
  granted_by  UUID REFERENCES public.users(id) ON DELETE SET NULL,
  granted_at  TIMESTAMPTZ,
  revoked_by  UUID REFERENCES public.users(id) ON DELETE SET NULL,
  revoked_at  TIMESTAMPTZ,
  reason      TEXT,
  history     JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.personal_auction_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.personal_auction_grants FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.personal_auction_grants TO service_role;
CREATE INDEX IF NOT EXISTS personal_auction_grants_status_idx ON public.personal_auction_grants (status);
